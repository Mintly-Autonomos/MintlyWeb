import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthCardComponent } from '../../layout/auth-shell.component';
import { IconComponent } from '../../shared/icon.component';
import { ContaPedidosService } from '../../services/conta-pedidos.service';
import { apiErrorMessage } from '../../shared/api-error-message';

export type MercadoPagoRetornoStatus = 'connecting' | 'connected' | 'failed';

/**
 * Volta da autorização do Mercado Pago (parte 8b). O Mercado Pago manda `code` e `state` na URL; esta tela passa os
 * dois para a API (com o JWT do dono), que confere o pedido de conexão e guarda o acesso. Nada fica no navegador.
 */
@Component({
  selector: 'app-mercado-pago-retorno',
  standalone: true,
  imports: [AuthCardComponent, IconComponent],
  template: `
    <app-auth-card [wide]="true" [title]="titulo()" [subtitle]="subtitulo()" [logoTo]="null">
      <div class="flex items-center justify-center mb-4" data-testid="mp-retorno">
        @switch (status()) {
          @case ('connected') {
            <div class="h-16 w-16 rounded-2xl bg-mint-soft grid place-items-center text-success">
              <app-icon name="check_circle" class="flex" [style]="{ fontSize: '34px' }" />
            </div>
          }
          @case ('failed') {
            <div class="h-16 w-16 rounded-2xl bg-error/10 grid place-items-center text-error">
              <app-icon name="error" class="flex" [style]="{ fontSize: '34px' }" />
            </div>
          }
          @default {
            <div class="h-16 w-16 rounded-2xl bg-mint-soft grid place-items-center text-ocean">
              <app-icon name="hourglass_top" class="flex" [style]="{ fontSize: '34px' }" />
            </div>
          }
        }
      </div>
      @if (status() !== 'connecting') {
        <button
          type="button"
          (click)="voltar()"
          class="w-full h-12 rounded-xl bg-mint text-primary-foreground font-semibold text-sm hover:brightness-95 cursor-pointer"
          data-testid="mp-voltar"
        >
          Voltar para o Mintly
        </button>
      }
    </app-auth-card>
  `,
})
export class MercadoPagoRetornoComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private service = inject(ContaPedidosService);

  protected status = signal<MercadoPagoRetornoStatus>('connecting');
  protected titulo = signal('Conectando o Mercado Pago');
  protected subtitulo = signal('Só um instante.');

  async ngOnInit(): Promise<void> {
    const q = this.route.snapshot.queryParamMap;
    const code = q.get('code');
    const state = q.get('state');
    if (!code || !state) {
      this.falhou(
        'A conexão não foi concluída',
        'O Mercado Pago voltou sem autorizar. Tente de novo em Minha conta → Restaurante.',
      );
      return;
    }
    try {
      await this.service.conectarMercadoPago(code, state);
      this.status.set('connected');
      this.titulo.set('Mercado Pago conectado');
      this.subtitulo.set(
        'As mesas já podem pagar os pedidos pelo tablet. O dinheiro cai na conta do restaurante.',
      );
    } catch (err) {
      this.falhou(
        'A conexão não foi concluída',
        apiErrorMessage(err, 'Não foi possível conectar. Tente de novo em Minha conta.'),
      );
    }
  }

  private falhou(titulo: string, texto: string): void {
    this.status.set('failed');
    this.titulo.set(titulo);
    this.subtitulo.set(texto);
  }

  protected voltar(): void {
    this.router.navigateByUrl('/visao-geral');
  }
}
