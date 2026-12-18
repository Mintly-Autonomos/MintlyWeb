import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type {
  AccountantPublic,
  AccountingDashboard,
  AccountingOpeningRequest,
  AccountingPendingLink,
  Headers,
  RestaurantOpeningView,
} from 'mintly-lib';
import { environment } from '../../environments/environment';
import { MintlyClientService } from './mintly-client.service';
import { AuthService } from './auth.service';
import { apiErrorInfo } from '../shared/api-error';
import { apiErrorMessage } from '../shared/api-error-message';
import { localISOMonth } from '../shared/format';

/** `AAAA-MM` do mês anterior (o que o escritório fecha e exporta). */
export function mesAnterior(hoje: Date = new Date()): string {
  return localISOMonth(new Date(hoje.getFullYear(), hoje.getMonth() - 1, 15));
}

/**
 * Sessão do painel do escritório de contabilidade (fase 2, parte 7) — separada da sessão do restaurante: outro
 * login, outros tokens (que a API não aceita nas rotas de restaurante, nem o contrário), guardados só nesta aba.
 * "Entrar no restaurante" abre uma sessão do restaurante só de leitura (na `AuthService`), sem perder esta.
 */
const KEYS = {
  access: 'mintly-accounting-access',
  refresh: 'mintly-accounting-refresh',
  user: 'mintly-accounting-user',
} as const;

export interface CadastroEscritorio {
  firmName: string;
  name: string;
  email: string;
  password: string;
  termsAccepted: boolean;
}

@Injectable({ providedIn: 'root' })
export class ContabilidadeService {
  private router = inject(Router);
  private auth = inject(AuthService);
  private client = inject(MintlyClientService).client.accountingClient;

  private _access = signal<string | null>(this.read(KEYS.access));
  private _refresh = signal<string | null>(this.read(KEYS.refresh));
  private _user = signal<AccountantPublic | null>(this.readUser());
  private refreshInFlight: Promise<boolean> | null = null;

  readonly logado = computed(() => !!this._access());
  readonly contador = this._user.asReadonly();

  private read(key: string): string | null {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private readUser(): AccountantPublic | null {
    const raw = this.read(KEYS.user);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as AccountantPublic;
    } catch {
      return null;
    }
  }

  private save(access: string, refresh: string, user?: AccountantPublic): void {
    this._access.set(access);
    this._refresh.set(refresh);
    try {
      sessionStorage.setItem(KEYS.access, access);
      sessionStorage.setItem(KEYS.refresh, refresh);
      if (user) sessionStorage.setItem(KEYS.user, JSON.stringify(user));
    } catch {
      /* sem storage: a sessão vale até recarregar */
    }
    if (user) this._user.set(user);
  }

  private clear(): void {
    this._access.set(null);
    this._refresh.set(null);
    this._user.set(null);
    try {
      for (const k of Object.values(KEYS)) sessionStorage.removeItem(k);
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

  async cadastrar(input: CadastroEscritorio): Promise<void> {
    const res = await this.client.signup(
      {
        ...input,
        firmName: input.firmName.trim(),
        name: input.name.trim(),
        email: input.email.trim(),
      },
      this.envHeaders,
    );
    const r = res.payload;
    if (!r) throw new Error('Resposta do cadastro sem payload.');
    this.save(r.accessToken, r.refreshToken, r.user);
  }

  async login(email: string, password: string): Promise<void> {
    const res = await this.client.login({ email: email.trim(), password }, this.envHeaders);
    const r = res.payload;
    if (!r) throw new Error('Resposta de login sem payload.');
    this.save(r.accessToken, r.refreshToken, r.user);
  }

  async logout(): Promise<void> {
    const rt = this._refresh();
    this.clear();
    if (rt) await this.client.logout(rt, this.envHeaders).catch(() => undefined);
    this.router.navigate(['/contabilidade/entrar']);
  }

  /** Renova o token (uma vez por vez). Recusou: a sessão do painel acabou. */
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

  /** Chamada do painel; em 401 renova 1x e repete. Sem sessão, volta ao login do escritório. */
  private async call<T>(fn: (headers: Headers) => Promise<{ payload?: T }>): Promise<T> {
    try {
      return (await fn(this.headers)).payload as T;
    } catch (err) {
      if (apiErrorInfo(err).status !== 401) throw err;
      if (await this.refreshTokens()) return (await fn(this.headers)).payload as T;
      this.clear();
      this.router.navigate(['/contabilidade/entrar']);
      throw err;
    }
  }

  errorMessage(err: unknown, fallback = 'Não foi possível concluir a operação. Tente novamente.') {
    return apiErrorMessage(err, fallback);
  }

  painel(): Promise<AccountingDashboard> {
    return this.call((h) => this.client.dashboard(h));
  }

  pedirAcesso(codigo: string): Promise<AccountingPendingLink> {
    return this.call((h) => this.client.requestAccess({ restaurantCode: codigo.trim() }, h));
  }

  aceitar(linkId: string): Promise<null> {
    return this.call((h) => this.client.accept(linkId, h));
  }

  recusar(linkId: string): Promise<null> {
    return this.call((h) => this.client.decline(linkId, h));
  }

  encerrar(linkId: string): Promise<null> {
    return this.call((h) => this.client.end(linkId, h));
  }

  /** Abertura da empresa do cliente, com o histórico de mudanças. */
  abertura(restaurantId: string): Promise<RestaurantOpeningView> {
    return this.call((h) => this.client.opening(restaurantId, h));
  }

  /** Corrige a abertura do cliente (com motivo; fica no histórico que o dono vê). */
  salvarAbertura(
    restaurantId: string,
    body: AccountingOpeningRequest,
  ): Promise<RestaurantOpeningView> {
    return this.call((h) => this.client.saveOpening(restaurantId, body, h));
  }

  /** Marca a exportação do mês (some o aviso de "exportação pendente" no painel). */
  marcarExportacao(restaurantId: string, month: string): Promise<null> {
    return this.call((h) => this.client.recordExport(restaurantId, { month }, h));
  }

  /**
   * "Entrar no restaurante": abre a sessão do restaurante só de leitura (a do painel continua guardada) e leva para
   * a Visão geral do cliente.
   */
  async entrarNoRestaurante(restaurantId: string): Promise<void> {
    const r = await this.call((h) => this.client.enter(restaurantId, h));
    const contador = this._user();
    this.auth.entrarComoEscritorio(r, {
      nome: contador?.firm.name ?? 'Escritório de contabilidade',
      email: contador?.email ?? '',
    });
    await this.router.navigate(['/visao-geral']);
  }

  /** Sai do restaurante e volta ao painel (a sessão do painel continua). */
  async voltarAoPainel(): Promise<void> {
    await this.auth.sairDoRestauranteComoEscritorio();
    await this.router.navigate(['/contabilidade']);
  }
}
