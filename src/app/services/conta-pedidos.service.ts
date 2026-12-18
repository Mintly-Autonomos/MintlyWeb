import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import type {
  Headers,
  OperationAccessCreateRequest,
  OperationAccessWithPin,
  RestaurantOperationView,
} from 'mintly-lib';
import { environment } from '../../environments/environment';
import { MintlyClientService } from './mintly-client.service';
import { AuthService } from './auth.service';
import { apiErrorInfo } from '../shared/api-error';

/**
 * Lado do dono dos pedidos (fase 2, parte 8a), em Minha conta → Restaurante: os aparelhos (mesa, garçom, cozinha e
 * caixa), o PIN de cada um e a conta e a categoria das vendas dos pedidos. A API confere que quem pede é o dono.
 */
@Injectable({ providedIn: 'root' })
export class ContaPedidosService {
  private auth = inject(AuthService);
  private router = inject(Router);
  private client = inject(MintlyClientService).client.restaurantOperationClient;

  private get headers(): Headers {
    return { env: environment.mintlyEnv, authorization: `Bearer ${this.auth.getAccessToken()}` };
  }

  private async call<T>(fn: (h: Headers) => Promise<{ payload?: T }>): Promise<T> {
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

  ver(): Promise<RestaurantOperationView> {
    if (environment.useMocks) {
      return Promise.resolve({ code: 'RST-DEMO23', accesses: [], settings: null });
    }
    return this.call((h) => this.client.view(h));
  }

  criar(input: OperationAccessCreateRequest): Promise<OperationAccessWithPin> {
    return this.call((h) =>
      this.client.createAccess(
        {
          role: input.role,
          name: input.name.trim(),
          ...(input.role === 'table' && input.table ? { table: input.table.trim() } : {}),
        },
        h,
      ),
    );
  }

  novoPin(accessId: string): Promise<OperationAccessWithPin> {
    return this.call((h) => this.client.newPin(accessId, h));
  }

  desconectar(accessId: string): Promise<RestaurantOperationView> {
    return this.call((h) => this.client.revokeAccess(accessId, h));
  }

  salvarConfiguracao(accountId: string, categoryId: string): Promise<RestaurantOperationView> {
    return this.call((h) => this.client.saveSettings({ accountId, categoryId }, h));
  }
}
