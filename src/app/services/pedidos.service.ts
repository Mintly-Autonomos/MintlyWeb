import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type {
  Headers,
  OperationCall,
  OperationMenuItem,
  OperationSession,
  Order,
  OrderItemInput,
  OrderPaymentMethod,
  OrderStatus,
} from 'mintly-lib';
import { environment } from '../../environments/environment';
import { MintlyClientService } from './mintly-client.service';
import { apiErrorInfo } from '../shared/api-error';
import { apiErrorMessage } from '../shared/api-error-message';

/**
 * Sessão de um aparelho de pedidos (fase 2, parte 8a): mesa, garçom, cozinha ou caixa. Separada da sessão do
 * restaurante (outro login, código do restaurante + PIN, outros tokens) e guardada no aparelho (localStorage): o
 * tablet da mesa ou da cozinha fica logado até o dono desconectar.
 */
const KEYS = {
  access: 'mintly-operation-access',
  refresh: 'mintly-operation-refresh',
  session: 'mintly-operation-session',
} as const;

@Injectable({ providedIn: 'root' })
export class PedidosService {
  private router = inject(Router);
  private client = inject(MintlyClientService).client.operationClient;

  private _access = signal<string | null>(this.read(KEYS.access));
  private _refresh = signal<string | null>(this.read(KEYS.refresh));
  private _sessao = signal<OperationSession | null>(this.readSession());
  private refreshInFlight: Promise<boolean> | null = null;

  readonly logado = computed(() => !!this._access());
  readonly sessao = this._sessao.asReadonly();

  private read(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private readSession(): OperationSession | null {
    const raw = this.read(KEYS.session);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as OperationSession;
    } catch {
      return null;
    }
  }

  private save(access: string, refresh: string, sessao?: OperationSession): void {
    this._access.set(access);
    this._refresh.set(refresh);
    try {
      localStorage.setItem(KEYS.access, access);
      localStorage.setItem(KEYS.refresh, refresh);
      if (sessao) localStorage.setItem(KEYS.session, JSON.stringify(sessao));
    } catch {
      /* sem storage: a sessão vale até recarregar */
    }
    if (sessao) this._sessao.set(sessao);
  }

  private clear(): void {
    this._access.set(null);
    this._refresh.set(null);
    this._sessao.set(null);
    try {
      for (const k of Object.values(KEYS)) localStorage.removeItem(k);
    } catch {
      /* nada a limpar */
    }
  }

  private get envHeaders(): Headers {
    return { env: environment.mintlyEnv };
  }

  private get headers(): Headers {
    return { env: environment.mintlyEnv, authorization: `Bearer ${this._access()}` };
  }

  async entrar(codigo: string, pin: string): Promise<void> {
    const r = (
      await this.client.login({ restaurantCode: codigo.trim(), pin: pin.trim() }, this.envHeaders)
    ).payload;
    if (!r) throw new Error('Resposta de login sem payload.');
    this.save(r.accessToken, r.refreshToken, r.access);
  }

  async sair(): Promise<void> {
    const rt = this._refresh();
    this.clear();
    if (rt) await this.client.logout(rt, this.envHeaders).catch(() => undefined);
    this.router.navigate(['/pedidos/entrar']);
  }

  /** Renova o token (uma vez por vez). Recusou: o dono desconectou o aparelho (ou trocou o PIN e a sessão caiu). */
  private refreshTokens(): Promise<boolean> {
    this.refreshInFlight ??= (async () => {
      const rt = this._refresh();
      if (!rt) return false;
      try {
        const r = (await this.client.refresh(rt, this.envHeaders)).payload;
        if (!r) return false;
        this.save(r.accessToken, r.refreshToken);
        return true;
      } catch (err) {
        const status = apiErrorInfo(err).status;
        if (status === 401 || status === 403) return false;
        throw err;
      }
    })().finally(() => (this.refreshInFlight = null));
    return this.refreshInFlight;
  }

  /** Chamada do aparelho; em 401 renova 1x e repete. Sem sessão, volta para a entrada dos aparelhos. */
  private async call<T>(fn: (headers: Headers) => Promise<{ payload?: T }>): Promise<T> {
    try {
      return (await fn(this.headers)).payload as T;
    } catch (err) {
      if (apiErrorInfo(err).status !== 401) throw err;
      if (await this.refreshTokens()) return (await fn(this.headers)).payload as T;
      this.clear();
      this.router.navigate(['/pedidos/entrar']);
      throw err;
    }
  }

  errorMessage(err: unknown, fallback = 'Não foi possível concluir. Tente de novo.'): string {
    return apiErrorMessage(err, fallback);
  }

  /** Atualiza nome, mesa e restaurante (o dono pode ter mudado). */
  async atualizarSessao(): Promise<OperationSession> {
    const s = await this.call((h) => this.client.me(h));
    this._sessao.set(s);
    try {
      localStorage.setItem(KEYS.session, JSON.stringify(s));
    } catch {
      /* sem storage */
    }
    return s;
  }

  cardapio(): Promise<OperationMenuItem[]> {
    return this.call((h) => this.client.menu(h));
  }

  async foto(menuItemId: string): Promise<string | null> {
    return (await this.call((h) => this.client.menuPhoto(menuItemId, h))).photo;
  }

  pedidos(): Promise<Order[]> {
    return this.call((h) => this.client.orders(h));
  }

  criar(itens: OrderItemInput[], mesa?: string, obs?: string): Promise<Order> {
    const table = mesa?.trim();
    const note = obs?.trim();
    return this.call((h) =>
      this.client.create(
        { items: itens, ...(table ? { table } : {}), ...(note ? { note } : {}) },
        h,
      ),
    );
  }

  alterarItens(orderId: string, itens: OrderItemInput[]): Promise<Order> {
    return this.call((h) => this.client.updateItems(orderId, { items: itens }, h));
  }

  mudarStatus(orderId: string, status: OrderStatus): Promise<Order> {
    return this.call((h) => this.client.setStatus(orderId, { status }, h));
  }

  chamar(orderId: string, mensagem: string): Promise<Order> {
    return this.call((h) => this.client.call(orderId, { message: mensagem.trim() }, h));
  }

  pagar(orderId: string, metodo: OrderPaymentMethod): Promise<Order> {
    return this.call((h) => this.client.pay(orderId, { method: metodo }, h));
  }

  /** Parte 8b: link do Mercado Pago do restaurante para este pedido. */
  async checkout(orderId: string): Promise<string> {
    return (await this.call((h) => this.client.checkout(orderId, h))).checkoutUrl;
  }

  chamadas(): Promise<OperationCall[]> {
    return this.call((h) => this.client.calls(h));
  }

  lerChamada(orderId: string, callId: string): Promise<null> {
    return this.call((h) => this.client.readCall(orderId, callId, h));
  }
}
