import { Component, OnInit, inject, signal } from '@angular/core';
import type { MercadoPagoConnectionView } from 'mintly-lib';
import { ContaPedidosService } from '../../services/conta-pedidos.service';
import { apiErrorMessage } from '../../shared/api-error-message';
import { fmtDateTime } from '../../shared/format';

/**
 * Minha conta → Restaurante → Mercado Pago (fase 2, parte 8b). O dono conecta a conta do Mercado Pago do restaurante:
 * o dinheiro dos pedidos pagos na mesa cai nela. A assinatura do Mintly não muda. O site só leva o dono até o
 * Mercado Pago; quem guarda o acesso é a API, e ele nunca volta para o navegador.
 */
@Component({
  selector: 'app-conta-mercado-pago',
  // Bloco: o host inline ignora o espaçamento entre as caixas de Minha conta (space-y).
  host: { class: 'block' },
  standalone: true,
  template: `
    <section
      class="rounded-2xl border border-border p-4 space-y-3"
      data-testid="secao-mercado-pago"
    >
      <div>
        <h4 class="text-[14px] font-bold">Pagamento na mesa (Mercado Pago)</h4>
        <p class="text-[13px] text-muted-foreground">
          Com a conta do Mercado Pago do restaurante conectada, a mesa paga o pedido por Pix ou
          cartão no próprio tablet. O dinheiro cai na conta do restaurante, e o pedido vira venda
          quando o Mercado Pago confirma o pagamento.
        </p>
      </div>

      @if (erro()) {
        <p class="text-[12.5px] text-error" role="alert">{{ erro() }}</p>
      }

      @if (estado(); as e) {
        @if (!e.available) {
          <p class="text-[13px] text-muted-foreground" data-testid="mp-indisponivel">
            Ainda não disponível neste ambiente. Enquanto isso, o caixa recebe e marca o pedido como
            pago.
          </p>
        } @else if (e.connected) {
          <p class="text-[13px]" data-testid="mp-conectado">
            Conectado à conta {{ e.mpUserId }}
            @if (e.connectedAt) {
              <span class="text-muted-foreground">desde {{ quando(e.connectedAt) }}</span>
            }
            @if (e.liveMode === false) {
              <span
                class="ml-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold"
                data-testid="mp-teste"
                >conta de teste</span
              >
            }
          </p>
          @if (confirmando()) {
            <div class="flex flex-wrap gap-2">
              <button
                type="button"
                (click)="desconectar()"
                [disabled]="ocupado()"
                class="h-9 px-4 rounded-full text-sm font-semibold bg-error text-white cursor-pointer disabled:opacity-50"
                data-testid="mp-confirmar-desconectar"
              >
                Confirmar: desconectar
              </button>
              <button
                type="button"
                (click)="confirmando.set(false)"
                class="h-9 px-3 rounded-full text-sm text-muted-foreground hover:bg-muted cursor-pointer"
              >
                Cancelar
              </button>
            </div>
            <p class="text-[12.5px] text-muted-foreground">
              Sem a conta, as mesas não conseguem mais pagar pelo tablet. Os pedidos já pagos não
              mudam.
            </p>
          } @else {
            <button
              type="button"
              (click)="confirmando.set(true)"
              class="h-9 px-4 rounded-full text-sm font-medium border border-border hover:bg-muted cursor-pointer"
              data-testid="mp-desconectar"
            >
              Desconectar
            </button>
          }
        } @else {
          <button
            type="button"
            (click)="conectar()"
            [disabled]="ocupado()"
            class="h-10 px-5 rounded-full text-sm font-semibold bg-mint text-primary-foreground hover:brightness-95 cursor-pointer disabled:opacity-50"
            data-testid="mp-conectar"
          >
            {{ ocupado() ? 'Abrindo o Mercado Pago…' : 'Conectar Mercado Pago' }}
          </button>
        }
      }
    </section>
  `,
})
export class ContaMercadoPagoComponent implements OnInit {
  private service = inject(ContaPedidosService);

  protected estado = signal<MercadoPagoConnectionView | null>(null);
  protected erro = signal<string | null>(null);
  protected ocupado = signal(false);
  protected confirmando = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      this.estado.set(await this.service.mercadoPago());
    } catch (err) {
      this.erro.set(apiErrorMessage(err, 'Não foi possível ver a conta do Mercado Pago.'));
    }
  }

  protected quando(d: Date | string): string {
    return fmtDateTime(typeof d === 'string' ? d : d.toISOString());
  }

  /** Leva o dono ao Mercado Pago; ele volta em /mercado-pago/retorno. */
  protected async conectar(): Promise<void> {
    this.erro.set(null);
    this.ocupado.set(true);
    try {
      window.location.assign(await this.service.mercadoPagoUrl());
    } catch (err) {
      this.erro.set(apiErrorMessage(err, 'Não foi possível abrir o Mercado Pago.'));
      this.ocupado.set(false);
    }
  }

  protected async desconectar(): Promise<void> {
    this.erro.set(null);
    this.ocupado.set(true);
    try {
      this.estado.set(await this.service.desconectarMercadoPago());
      this.confirmando.set(false);
    } catch (err) {
      this.erro.set(apiErrorMessage(err, 'Não foi possível desconectar.'));
    } finally {
      this.ocupado.set(false);
    }
  }
}
