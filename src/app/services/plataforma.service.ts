import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type {
  Announcement,
  Headers,
  PartnerSupplierRow,
  PlatformBanResult,
  PlatformLogEntry,
  PlatformLogFilter,
  PlatformPage,
  PlatformPerformanceReport,
  PlatformRestaurantDetail,
  PlatformRestaurantFilter,
  PlatformRestaurantRow,
  PlatformUserPublic,
} from 'mintly-lib';
import { environment } from '../../environments/environment';
import { MintlyClientService } from './mintly-client.service';
import { apiErrorInfo } from '../shared/api-error';
import { apiErrorMessage } from '../shared/api-error-message';

/**
 * Sessão do painel do administrador do sistema (fase 2, parte 6) — separada da sessão do restaurante:
 * outro login, outros tokens (que a API não aceita nas rotas de restaurante, nem o contrário) e guardados
 * só nesta aba (sessionStorage): fechou a aba, saiu do painel.
 */
const KEYS = {
  access: 'mintly-platform-access',
  refresh: 'mintly-platform-refresh',
  user: 'mintly-platform-user',
} as const;

export interface CadastroParceiro {
  name: string;
  uf?: string;
  city?: string;
  note?: string;
}

@Injectable({ providedIn: 'root' })
export class PlataformaService {
  private router = inject(Router);
  private client = inject(MintlyClientService).client.platformClient;

  private _access = signal<string | null>(this.read(KEYS.access));
  private _refresh = signal<string | null>(this.read(KEYS.refresh));
  private _user = signal<PlatformUserPublic | null>(this.readUser());
  private refreshInFlight: Promise<boolean> | null = null;

  readonly logado = computed(() => !!this._access());
  readonly admin = this._user.asReadonly();

  private read(key: string): string | null {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private readUser(): PlatformUserPublic | null {
    const raw = this.read(KEYS.user);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as PlatformUserPublic;
    } catch {
      return null;
    }
  }

  private save(access: string, refresh: string, user?: PlatformUserPublic): void {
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
    this.router.navigate(['/admin/login']);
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

  /** Chamada do painel; em 401 renova 1x e repete. Sem sessão, volta ao login do painel. */
  private async call<T>(fn: (headers: Headers) => Promise<{ payload?: T }>): Promise<T> {
    try {
      return (await fn(this.headers)).payload as T;
    } catch (err) {
      if (apiErrorInfo(err).status !== 401) throw err;
      if (await this.refreshTokens()) return (await fn(this.headers)).payload as T;
      this.clear();
      this.router.navigate(['/admin/login']);
      throw err;
    }
  }

  errorMessage(err: unknown, fallback = 'Não foi possível concluir a operação. Tente novamente.') {
    return apiErrorMessage(err, fallback);
  }

  restaurantes(filter: PlatformRestaurantFilter): Promise<PlatformPage<PlatformRestaurantRow>> {
    const params: PlatformRestaurantFilter = {};
    if (filter.search?.trim()) params.search = filter.search.trim();
    if (filter.status) params.status = filter.status;
    if (filter.page && filter.page > 1) params.page = filter.page;
    return this.call((h) => this.client.restaurants(params, h));
  }

  restaurante(id: string): Promise<PlatformRestaurantDetail> {
    return this.call((h) => this.client.restaurant(id, h));
  }

  banir(id: string, reason: string): Promise<PlatformBanResult> {
    return this.call((h) => this.client.ban(id, { reason }, h));
  }

  desbanir(id: string): Promise<PlatformRestaurantRow> {
    return this.call((h) => this.client.unban(id, h));
  }

  trocarDono(id: string, userId: string): Promise<PlatformRestaurantDetail> {
    return this.call((h) => this.client.changeOwner(id, { userId }, h));
  }

  comunicados(): Promise<Announcement[]> {
    return this.call((h) => this.client.announcements(h));
  }

  enviarComunicado(input: {
    title: string;
    body: string;
    email: boolean;
    bell: boolean;
  }): Promise<Announcement> {
    return this.call((h) => this.client.createAnnouncement(input, h));
  }

  logs(filter: PlatformLogFilter): Promise<PlatformPage<PlatformLogEntry>> {
    const params: PlatformLogFilter = {};
    if (filter.kind) params.kind = filter.kind;
    if (filter.page && filter.page > 1) params.page = filter.page;
    return this.call((h) => this.client.logs(params, h));
  }

  desempenho(day?: string): Promise<PlatformPerformanceReport> {
    return this.call((h) => this.client.performance(h, day));
  }

  parceiros(): Promise<PartnerSupplierRow[]> {
    return this.call((h) => this.client.partnerSuppliers(h));
  }

  criarParceiro(input: CadastroParceiro): Promise<PartnerSupplierRow> {
    return this.call((h) => this.client.createPartnerSupplier(input as never, h));
  }

  editarParceiro(
    id: string,
    input: Partial<Record<'uf' | 'city' | 'note', string | null>> & {
      name?: string;
      active?: boolean;
    },
  ): Promise<PartnerSupplierRow> {
    return this.call((h) => this.client.updatePartnerSupplier(id, input as never, h));
  }
}
