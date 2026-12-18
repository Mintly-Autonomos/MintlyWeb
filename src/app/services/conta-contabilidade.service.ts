import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import type { Headers, RestaurantAccountingView, RestaurantOpeningView } from 'mintly-lib';
import { environment } from '../../environments/environment';
import { MintlyClientService } from './mintly-client.service';
import { AuthService } from './auth.service';
import { apiErrorInfo } from '../shared/api-error';

/**
 * Lado do restaurante do vínculo com o escritório de contabilidade (fase 2, parte 7), em Minha conta. Qualquer pessoa
 * da equipe vê o código do restaurante (para passar ao escritório); só o dono convida, aceita, recusa e encerra.
 */
@Injectable({ providedIn: 'root' })
export class ContaContabilidadeService {
  private auth = inject(AuthService);
  private router = inject(Router);
  private client = inject(MintlyClientService).client.restaurantAccountingClient;

  private get headers(): Headers {
    return { env: environment.mintlyEnv, authorization: `Bearer ${this.auth.getAccessToken()}` };
  }

  private async call<T = RestaurantAccountingView>(
    fn: (h: Headers) => Promise<{ payload?: T }>,
  ): Promise<T> {
    try {
      return (await fn(this.headers)).payload as T;
    } catch (err) {
      if (apiErrorInfo(err).status === 401) {
        if (await this.auth.refresh()) return (await fn(this.headers)).payload as T;
        this.router.navigate(['/auth/sessao-expirada']);
      }
      throw err;
    }
  }

  ver(): Promise<RestaurantAccountingView> {
    if (environment.useMocks) {
      return Promise.resolve({ code: 'RST-DEMO23', active: null, pending: [] });
    }
    return this.call((h) => this.client.view(h));
  }

  /** Abertura da empresa (mantida pelo escritório) e o histórico de mudanças. Só leitura. Só o dono. */
  abertura(): Promise<RestaurantOpeningView> {
    if (environment.useMocks) {
      return Promise.resolve({ activityStart: '', revenueBeforeMintly: [], history: [] });
    }
    return this.call<RestaurantOpeningView>((h) => this.client.opening(h));
  }

  /** Convida um escritório pelo e-mail ou pelo código (ESC-…). */
  convidar(alvo: string): Promise<RestaurantAccountingView> {
    return this.call((h) => this.client.invite({ target: alvo.trim() }, h));
  }

  aceitar(linkId: string): Promise<RestaurantAccountingView> {
    return this.call((h) => this.client.accept(linkId, h));
  }

  recusar(linkId: string): Promise<RestaurantAccountingView> {
    return this.call((h) => this.client.decline(linkId, h));
  }

  encerrar(linkId: string): Promise<RestaurantAccountingView> {
    return this.call((h) => this.client.end(linkId, h));
  }
}
