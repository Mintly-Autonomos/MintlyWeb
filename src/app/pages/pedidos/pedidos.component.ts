import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  OPERATION_ROLE_LABEL,
  ORDER_ITEMS_MAX,
  ORDER_NOTE_MAX,
  ORDER_PAID_LABEL,
  ORDER_PAYMENT_METHODS,
  ORDER_POLL_SECONDS,
  ORDER_STATUS_LABEL,
  canCreateOrder,
  canManageOrders,
  canMarkPaid,
  canStartCheckout,
  nextOrderStatuses,
  orderTotal,
} from 'mintly-lib';
import type {
  OperationCall,
  OperationMenuItem,
  Order,
  OrderPaidMethod,
  OrderPaymentMethod,
  OrderStatus,
} from 'mintly-lib';
import { PedidosService } from '../../services/pedidos.service';
import { LogoComponent } from '../../shared/logo.component';
import { IconComponent } from '../../shared/icon.component';
import { formatBRL } from '../../shared/format';

/** Linha do pedido em montagem (um prato pode aparecer em duas linhas com observações diferentes). */
export interface LinhaPedido {
  menuItemId: string;
  name: string;
  unitPrice: number;
  qty: number;
  note: string;
}

/** Texto do botão que leva o pedido para cada status. */
const ACAO_STATUS: Record<OrderStatus, string> = {
  received: 'Voltar para recebido',
  preparing: 'Começar preparo',
  ready: 'Pronto',
  cancelled: 'Cancelar pedido',
};

const COR_STATUS: Record<OrderStatus, string> = {
  received: 'bg-warning/10 text-warning',
  preparing: 'bg-ocean/10 text-ocean',
  ready: 'bg-success/10 text-success',
  cancelled: 'bg-muted text-muted-foreground',
};

/** Pedido que já saiu de cena: cancelado, ou pago e pronto. */
export function pedidoEncerrado(o: Order): boolean {
  return o.status === 'cancelled' || (!!o.paid && o.status === 'ready');
}

/** Hora (HH:MM) no fuso do aparelho. */
export function hora(d: string | Date): string {
  const dt = d instanceof Date ? d : new Date(d);
  return dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

/**
 * Aparelhos de pedidos (fase 2, parte 8a). Uma tela para os quatro papéis:
 * - mesa: faz e acompanha os próprios pedidos;
 * - garçom: faz pedidos de qualquer mesa e vê todos os do dia;
 * - cozinha: quadro recebidos → em preparo → prontos, e chama quem fez o pedido;
 * - caixa: tudo isso e marca como pago (vira venda nas Movimentações).
 * Atualiza a cada {@link ORDER_POLL_SECONDS} segundos.
 */
@Component({
  selector: 'app-pedidos',
  standalone: true,
  imports: [FormsModule, NgTemplateOutlet, LogoComponent, IconComponent],
  template: `
    <div class="min-h-screen bg-background">
      <header
        class="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-border bg-card"
      >
        <div class="flex items-center gap-3 min-w-0">
          <app-logo [to]="null" [size]="26" />
          @if (sessao(); as s) {
            <div class="min-w-0" data-testid="cabecalho-aparelho">
              <p class="text-[14px] font-bold truncate">{{ s.restaurant.name }}</p>
              <p class="text-[12px] text-muted-foreground truncate">
                {{ s.name }} · {{ papel() }}
                @if (s.table) {
                  · mesa {{ s.table }}
                }
              </p>
            </div>
          }
        </div>
        <div class="flex items-center gap-2">
          <button
            type="button"
            (click)="sinoAberto.set(!sinoAberto())"
            class="relative h-10 w-10 rounded-full grid place-items-center hover:bg-muted cursor-pointer"
            [attr.aria-label]="'Chamadas: ' + chamadas().length"
            data-testid="sino"
          >
            <app-icon name="notifications" [style]="{ fontSize: '22px' }" />
            @if (chamadas().length) {
              <span
                class="absolute -top-0.5 -right-0.5 min-w-5 h-5 px-1 rounded-full bg-error text-white text-[11px] font-bold grid place-items-center"
                data-testid="sino-contador"
                >{{ chamadas().length }}</span
              >
            }
          </button>
          <button
            type="button"
            (click)="sair()"
            class="h-9 px-3 rounded-full text-sm text-muted-foreground hover:bg-muted cursor-pointer"
            data-testid="sair"
          >
            Sair
          </button>
        </div>
      </header>

      <main class="max-w-6xl mx-auto p-4 space-y-4">
        @if (sinoAberto()) {
          <section
            class="rounded-2xl border border-border bg-card p-3 space-y-2"
            data-testid="painel-chamadas"
          >
            <h2 class="text-[14px] font-bold">Chamadas</h2>
            @for (c of chamadas(); track c.id) {
              <div class="flex items-center justify-between gap-2 rounded-xl bg-muted/50 p-2">
                <p class="text-[13px]">
                  <strong>Pedido {{ c.orderNumber }}</strong>
                  @if (c.table) {
                    · mesa {{ c.table }}
                  }
                  · {{ c.byName }}: {{ c.message }}
                  <span class="text-muted-foreground">({{ hora(c.at) }})</span>
                </p>
                <button
                  type="button"
                  (click)="lerChamada(c)"
                  class="h-8 px-3 rounded-full text-sm font-semibold bg-mint text-primary-foreground cursor-pointer"
                  [attr.data-testid]="'ler-chamada-' + c.id"
                >
                  Ok
                </button>
              </div>
            } @empty {
              <p class="text-[13px] text-muted-foreground">Nenhuma chamada agora.</p>
            }
          </section>
        }

        @if (erro()) {
          <p class="text-[13px] text-error" role="alert" data-testid="erro">{{ erro() }}</p>
        }
        @if (semConexao()) {
          <p class="text-[12.5px] text-warning" role="status" data-testid="sem-conexao">
            Sem resposta do servidor. Tentando de novo…
          </p>
        }

        @if (compondo()) {
          <section
            class="rounded-2xl border border-border bg-card p-4 space-y-4"
            data-testid="montar-pedido"
          >
            <div class="flex items-center justify-between gap-2">
              <h2 class="text-[16px] font-bold">
                {{ editando() ? 'Alterar pedido ' + editando()!.number : 'Novo pedido' }}
              </h2>
              <button
                type="button"
                (click)="fecharComposicao()"
                class="h-9 px-3 rounded-full text-sm text-muted-foreground hover:bg-muted cursor-pointer"
              >
                Voltar
              </button>
            </div>
            <div class="grid gap-4 lg:grid-cols-[1fr_340px]">
              <div class="space-y-4" data-testid="cardapio">
                @for (g of grupos(); track g.categoria) {
                  <div>
                    <h3
                      class="text-[12px] uppercase tracking-wide text-muted-foreground font-semibold mb-2"
                    >
                      {{ g.categoria }}
                    </h3>
                    <ul class="grid gap-2 sm:grid-cols-2">
                      @for (m of g.itens; track m.id) {
                        <li>
                          <button
                            type="button"
                            (click)="adicionar(m)"
                            class="w-full flex items-center gap-3 rounded-xl border border-border p-2 text-left hover:bg-muted cursor-pointer"
                            [attr.data-testid]="'prato-' + m.id"
                          >
                            @if (fotos()[m.id]; as f) {
                              <img
                                [src]="f"
                                alt=""
                                class="h-14 w-14 rounded-lg object-cover shrink-0"
                              />
                            } @else {
                              <span
                                class="h-14 w-14 rounded-lg bg-muted grid place-items-center shrink-0"
                              >
                                <app-icon name="restaurant" [style]="{ fontSize: '20px' }" />
                              </span>
                            }
                            <span class="min-w-0 flex-1">
                              <span class="block text-[14px] font-semibold truncate">{{
                                m.name
                              }}</span>
                              <span class="block text-[13px] text-muted-foreground tabular-nums">{{
                                brl(m.price)
                              }}</span>
                            </span>
                            <app-icon name="add_circle" [style]="{ fontSize: '22px' }" />
                          </button>
                        </li>
                      }
                    </ul>
                  </div>
                } @empty {
                  <p class="text-[13px] text-muted-foreground">O cardápio está vazio.</p>
                }
              </div>

              <aside class="space-y-3 lg:sticky lg:top-20 self-start" data-testid="carrinho">
                @if (podeEscolherMesa()) {
                  <label class="block">
                    <span class="block text-[12px] text-muted-foreground mb-1"
                      >Mesa (vazio = balcão)</span
                    >
                    <input
                      name="mesa"
                      [(ngModel)]="mesa"
                      maxlength="20"
                      [disabled]="!!editando()"
                      class="h-10 w-full px-3 rounded-xl border border-border bg-background text-sm"
                      data-testid="campo-mesa-pedido"
                    />
                  </label>
                }
                <ul class="space-y-2">
                  @for (l of linhas(); track $index; let i = $index) {
                    <li
                      class="rounded-xl bg-muted/50 p-2 space-y-1"
                      [attr.data-testid]="'linha-' + i"
                    >
                      <div class="flex items-center gap-2">
                        <span class="flex-1 text-[13px] font-semibold truncate">{{ l.name }}</span>
                        <button
                          type="button"
                          (click)="mudarQtd(i, -1)"
                          class="h-8 w-8 rounded-full border border-border grid place-items-center cursor-pointer"
                          [attr.aria-label]="'Tirar um ' + l.name"
                          [attr.data-testid]="'menos-' + i"
                        >
                          −
                        </button>
                        <span
                          class="w-6 text-center tabular-nums text-[14px]"
                          [attr.data-testid]="'qtd-' + i"
                          >{{ l.qty }}</span
                        >
                        <button
                          type="button"
                          (click)="mudarQtd(i, 1)"
                          class="h-8 w-8 rounded-full border border-border grid place-items-center cursor-pointer"
                          [attr.aria-label]="'Mais um ' + l.name"
                          [attr.data-testid]="'mais-' + i"
                        >
                          +
                        </button>
                      </div>
                      <input
                        [ngModel]="l.note"
                        (ngModelChange)="mudarNota(i, $event)"
                        [name]="'nota-' + i"
                        [maxlength]="notaMax"
                        placeholder="Observação (ex.: sem cebola)"
                        class="h-9 w-full px-3 rounded-lg border border-border bg-background text-[13px]"
                        [attr.data-testid]="'nota-' + i"
                      />
                    </li>
                  } @empty {
                    <li class="text-[13px] text-muted-foreground">
                      Toque nos pratos para adicionar.
                    </li>
                  }
                </ul>
                @if (!editando()) {
                  <input
                    name="obs"
                    [(ngModel)]="obs"
                    [maxlength]="notaMax"
                    placeholder="Observação do pedido"
                    class="h-9 w-full px-3 rounded-lg border border-border bg-background text-[13px]"
                    data-testid="obs-pedido"
                  />
                }
                <p class="flex justify-between text-[15px] font-bold tabular-nums">
                  <span>Total</span
                  ><span data-testid="total-carrinho">{{ brl(totalCarrinho()) }}</span>
                </p>
                <button
                  type="button"
                  (click)="enviar()"
                  [disabled]="!linhas().length || ocupado()"
                  class="h-11 w-full rounded-full text-[15px] font-semibold bg-mint text-primary-foreground cursor-pointer disabled:opacity-50"
                  data-testid="enviar-pedido"
                >
                  {{ editando() ? 'Salvar alterações' : 'Enviar pedido' }}
                </button>
              </aside>
            </div>
          </section>
        } @else {
          @if (podeCriar()) {
            <button
              type="button"
              (click)="novoPedido()"
              class="h-11 px-5 rounded-full text-[15px] font-semibold bg-mint text-primary-foreground cursor-pointer inline-flex items-center gap-1.5"
              data-testid="novo-pedido"
            >
              <app-icon name="add" [style]="{ fontSize: '20px' }" />Novo pedido
            </button>
          }

          @if (ehCozinha()) {
            <div class="grid gap-3 md:grid-cols-3" data-testid="quadro-cozinha">
              @for (col of colunas(); track col.status) {
                <section
                  class="rounded-2xl bg-muted/40 p-3 space-y-2"
                  [attr.data-testid]="'coluna-' + col.status"
                >
                  <h2 class="text-[13px] font-bold">
                    {{ statusLabel(col.status) }} ({{ col.pedidos.length }})
                  </h2>
                  @for (o of col.pedidos; track o.id) {
                    <ng-container
                      [ngTemplateOutlet]="cartao"
                      [ngTemplateOutletContext]="{ $implicit: o }"
                    />
                  } @empty {
                    <p class="text-[12.5px] text-muted-foreground">Nada aqui.</p>
                  }
                </section>
              }
            </div>
          } @else {
            <section class="space-y-2" data-testid="em-andamento">
              <h2 class="text-[14px] font-bold">Em andamento ({{ abertos().length }})</h2>
              <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                @for (o of abertos(); track o.id) {
                  <ng-container
                    [ngTemplateOutlet]="cartao"
                    [ngTemplateOutletContext]="{ $implicit: o }"
                  />
                } @empty {
                  <p class="text-[13px] text-muted-foreground">Nenhum pedido em andamento.</p>
                }
              </div>
            </section>
            @if (encerrados().length) {
              <details class="space-y-2" data-testid="encerrados">
                <summary class="text-[14px] font-bold cursor-pointer">
                  Encerrados ({{ encerrados().length }})
                </summary>
                <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3 mt-2">
                  @for (o of encerrados(); track o.id) {
                    <ng-container
                      [ngTemplateOutlet]="cartao"
                      [ngTemplateOutletContext]="{ $implicit: o }"
                    />
                  }
                </div>
              </details>
            }
          }
        }
      </main>
    </div>

    <ng-template #cartao let-o>
      <article
        class="rounded-2xl border border-border bg-card p-3 space-y-2"
        [attr.data-testid]="'pedido-' + o.number"
      >
        <div class="flex items-start justify-between gap-2">
          <div>
            <p class="text-[15px] font-bold">
              Pedido {{ o.number }}
              <span class="font-normal text-muted-foreground"
                >· {{ o.table ? 'mesa ' + o.table : 'balcão' }}</span
              >
            </p>
            <p class="text-[12px] text-muted-foreground">
              {{ hora(o.createdAt) }} · {{ o.createdBy.name }}
            </p>
          </div>
          <div class="flex flex-col items-end gap-1">
            <span
              [class]="
                'px-2 py-0.5 rounded-full text-[11.5px] font-semibold ' + corStatus(o.status)
              "
            >
              {{ statusLabel(o.status) }}
            </span>
            @if (o.paid) {
              <span
                class="px-2 py-0.5 rounded-full text-[11.5px] font-semibold bg-success/10 text-success"
              >
                Pago · {{ pagamentoLabel(o.paid.method) }}
              </span>
              @if (o.paid.receipt) {
                <span
                  class="text-[11.5px] text-muted-foreground tabular-nums"
                  [attr.data-testid]="'comprovante-' + o.number"
                  >Comprovante {{ o.paid.receipt }}</span
                >
              }
            }
          </div>
        </div>
        <ul class="text-[13.5px] space-y-0.5">
          @for (i of o.items; track $index) {
            <li>
              <strong class="tabular-nums">{{ i.qty }}×</strong> {{ i.name }}
              @if (i.note) {
                <span class="block text-[12.5px] text-warning pl-6">{{ i.note }}</span>
              }
            </li>
          }
        </ul>
        @if (o.note) {
          <p class="text-[12.5px] rounded-lg bg-muted/60 px-2 py-1">{{ o.note }}</p>
        }
        <p class="text-[13px] font-semibold tabular-nums">{{ brl(o.total) }}</p>

        @if (pagando() === o.id) {
          <div class="flex flex-wrap gap-2" [attr.data-testid]="'formas-' + o.number">
            @for (m of metodos; track m) {
              <button
                type="button"
                (click)="pagar(o, m)"
                [disabled]="ocupado()"
                class="h-9 px-3 rounded-full text-sm font-semibold border border-border hover:bg-muted cursor-pointer disabled:opacity-50"
                [attr.data-testid]="'pagar-' + o.number + '-' + m"
              >
                {{ pagamentoLabel(m) }}
              </button>
            }
            <button
              type="button"
              (click)="pagando.set(null)"
              class="h-9 px-3 rounded-full text-sm text-muted-foreground cursor-pointer"
            >
              Voltar
            </button>
          </div>
        } @else if (chamando() === o.id) {
          <form (ngSubmit)="chamar(o)" class="flex gap-2">
            <input
              name="msg"
              [(ngModel)]="mensagem"
              maxlength="140"
              class="h-9 flex-1 px-3 rounded-lg border border-border bg-background text-[13px]"
              [attr.data-testid]="'mensagem-' + o.number"
            />
            <button
              type="submit"
              [disabled]="ocupado() || !mensagem.trim()"
              class="h-9 px-3 rounded-full text-sm font-semibold bg-mint text-primary-foreground cursor-pointer disabled:opacity-50"
              [attr.data-testid]="'enviar-chamada-' + o.number"
            >
              Chamar
            </button>
            <button
              type="button"
              (click)="chamando.set(null)"
              class="h-9 px-3 rounded-full text-sm text-muted-foreground cursor-pointer"
            >
              Voltar
            </button>
          </form>
        } @else if (cancelando() === o.id) {
          <div class="flex gap-2">
            <button
              type="button"
              (click)="mudarStatus(o, 'cancelled')"
              [disabled]="ocupado()"
              class="h-9 px-3 rounded-full text-sm font-semibold bg-error text-white cursor-pointer disabled:opacity-50"
              [attr.data-testid]="'confirmar-cancelar-' + o.number"
            >
              Confirmar cancelamento
            </button>
            <button
              type="button"
              (click)="cancelando.set(null)"
              class="h-9 px-3 rounded-full text-sm text-muted-foreground cursor-pointer"
            >
              Voltar
            </button>
          </div>
        } @else {
          <div class="flex flex-wrap gap-2">
            @for (s of proximos(o); track s) {
              @if (s === 'cancelled') {
                <button
                  type="button"
                  (click)="cancelando.set(o.id)"
                  class="h-9 px-3 rounded-full text-sm font-medium border border-border hover:bg-muted cursor-pointer"
                  [attr.data-testid]="'cancelar-' + o.number"
                >
                  Cancelar
                </button>
              } @else {
                <button
                  type="button"
                  (click)="mudarStatus(o, s)"
                  [disabled]="ocupado()"
                  [class]="
                    'h-9 px-3 rounded-full text-sm cursor-pointer disabled:opacity-50 ' +
                    (s === 'received'
                      ? 'font-medium border border-border hover:bg-muted'
                      : 'font-semibold bg-mint text-primary-foreground')
                  "
                  [attr.data-testid]="'status-' + o.number + '-' + s"
                >
                  {{ acaoStatus(o, s) }}
                </button>
              }
            }
            @if (podeAlterar(o)) {
              <button
                type="button"
                (click)="alterar(o)"
                class="h-9 px-3 rounded-full text-sm font-medium border border-border hover:bg-muted cursor-pointer"
                [attr.data-testid]="'alterar-' + o.number"
              >
                Alterar
              </button>
            }
            @if (gerencia() && !pedidoEncerrado(o)) {
              <button
                type="button"
                (click)="abrirChamada(o)"
                class="h-9 px-3 rounded-full text-sm font-medium border border-border hover:bg-muted cursor-pointer"
                [attr.data-testid]="'chamar-' + o.number"
              >
                Chamar {{ o.createdBy.name }}
              </button>
            }
            @if (podeLinkMp(o)) {
              <button
                type="button"
                (click)="pagarMercadoPago(o)"
                [disabled]="ocupado()"
                class="h-9 px-3 rounded-full text-sm font-semibold bg-mint text-primary-foreground cursor-pointer disabled:opacity-50"
                [attr.data-testid]="'mercado-pago-' + o.number"
              >
                Pagar com Mercado Pago
              </button>
            }
            @if (podePagar() && !o.paid && o.status !== 'cancelled') {
              <button
                type="button"
                (click)="pagando.set(o.id)"
                class="h-9 px-3 rounded-full text-sm font-semibold bg-ocean text-white cursor-pointer"
                [attr.data-testid]="'receber-' + o.number"
              >
                Receber
              </button>
            }
          </div>
        }
      </article>
    </ng-template>
  `,
})
export class PedidosComponent implements OnInit, OnDestroy {
  private svc = inject(PedidosService);

  protected readonly sessao = this.svc.sessao;
  protected readonly metodos = ORDER_PAYMENT_METHODS;
  protected readonly notaMax = ORDER_NOTE_MAX;
  protected readonly hora = hora;
  protected readonly pedidoEncerrado = pedidoEncerrado;

  protected pedidos = signal<Order[]>([]);
  protected chamadas = signal<OperationCall[]>([]);
  protected cardapio = signal<OperationMenuItem[]>([]);
  protected fotos = signal<Record<string, string>>({});
  protected erro = signal<string | null>(null);
  protected semConexao = signal(false);
  protected ocupado = signal(false);
  protected sinoAberto = signal(false);

  protected compondo = signal(false);
  protected editando = signal<Order | null>(null);
  protected linhas = signal<LinhaPedido[]>([]);
  protected mesa = '';
  protected obs = '';

  protected pagando = signal<string | null>(null);
  protected chamando = signal<string | null>(null);
  protected cancelando = signal<string | null>(null);
  protected mensagem = '';

  private timer: ReturnType<typeof setInterval> | null = null;
  private atualizando = false;

  private role = computed(() => this.sessao()?.role ?? 'table');
  protected papel = computed(() => OPERATION_ROLE_LABEL[this.role()]);
  protected podeCriar = computed(() => canCreateOrder(this.role()));
  protected gerencia = computed(() => canManageOrders(this.role()));
  protected podePagar = computed(() => canMarkPaid(this.role()));
  protected ehCozinha = computed(() => this.role() === 'kitchen');
  protected podeEscolherMesa = computed(() => this.role() !== 'table');

  protected abertos = computed(() => this.pedidos().filter((o) => !pedidoEncerrado(o)));
  protected encerrados = computed(() => this.pedidos().filter(pedidoEncerrado).slice().reverse());
  protected colunas = computed(() =>
    (['received', 'preparing', 'ready'] as const).map((status) => ({
      status,
      pedidos: this.abertos().filter((o) => o.status === status),
    })),
  );

  protected grupos = computed(() => {
    const porCategoria = new Map<string, OperationMenuItem[]>();
    for (const m of this.cardapio()) {
      const c = m.category?.trim() || 'Outros';
      porCategoria.set(c, [...(porCategoria.get(c) ?? []), m]);
    }
    return [...porCategoria].map(([categoria, itens]) => ({ categoria, itens }));
  });
  protected totalCarrinho = computed(() => orderTotal(this.linhas()));

  ngOnInit(): void {
    void this.svc.atualizarSessao().catch(() => undefined);
    void this.atualizar();
    this.timer = setInterval(() => void this.atualizar(), ORDER_POLL_SECONDS * 1000);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Pedidos e chamadas (a cada poucos segundos). Uma falha só avisa e tenta de novo na próxima volta. */
  async atualizar(): Promise<void> {
    if (this.atualizando) return;
    this.atualizando = true;
    try {
      const [pedidos, chamadas] = await Promise.all([this.svc.pedidos(), this.svc.chamadas()]);
      this.pedidos.set(pedidos);
      this.chamadas.set(chamadas);
      this.semConexao.set(false);
    } catch {
      this.semConexao.set(true);
    } finally {
      this.atualizando = false;
    }
  }

  protected brl(v: number): string {
    return formatBRL(v);
  }

  protected statusLabel(s: OrderStatus): string {
    return ORDER_STATUS_LABEL[s];
  }

  protected pagamentoLabel(m: OrderPaidMethod): string {
    return ORDER_PAID_LABEL[m];
  }

  /** Parte 8b: link do Mercado Pago do restaurante. A mesa só no próprio pedido; garçom e caixa, em qualquer um. */
  protected podeLinkMp(o: Order): boolean {
    if (o.paid || o.status === 'cancelled' || !canStartCheckout(this.role())) return false;
    return this.role() !== 'table' || this.meu(o);
  }

  protected corStatus(s: OrderStatus): string {
    return COR_STATUS[s];
  }

  protected acaoStatus(o: Order, s: OrderStatus): string {
    return o.status === 'ready' && s === 'preparing' ? 'Voltar para o preparo' : ACAO_STATUS[s];
  }

  private meu(o: Order): boolean {
    return o.createdBy.accessId === this.sessao()?.id;
  }

  /** Status que este aparelho pode dar ao pedido agora (quem não gerencia só cancela o próprio, se recebido). */
  protected proximos(o: Order): OrderStatus[] {
    if (o.paid) return [];
    const proximos = nextOrderStatuses(o.status);
    if (this.gerencia()) return proximos;
    return this.meu(o) && o.status === 'received' ? proximos.filter((s) => s === 'cancelled') : [];
  }

  protected podeAlterar(o: Order): boolean {
    if (o.paid || o.status === 'cancelled') return false;
    if (this.gerencia()) return true;
    return this.meu(o) && o.status === 'received';
  }

  private async agir(fn: () => Promise<unknown>): Promise<boolean> {
    this.erro.set(null);
    this.ocupado.set(true);
    try {
      await fn();
      await this.atualizar();
      return true;
    } catch (err) {
      this.erro.set(this.svc.errorMessage(err));
      await this.atualizar();
      return false;
    } finally {
      this.ocupado.set(false);
    }
  }

  // ── Montar / alterar pedido ──────────────────────────────────────────

  private async abrirComposicao(): Promise<void> {
    this.erro.set(null);
    this.compondo.set(true);
    try {
      this.cardapio.set(await this.svc.cardapio());
    } catch (err) {
      this.erro.set(this.svc.errorMessage(err, 'Não foi possível carregar o cardápio.'));
      return;
    }
    // Fotos uma por vez (o tablet da mesa pode estar numa rede fraca); ficam guardadas enquanto a tela estiver aberta.
    for (const m of this.cardapio()) {
      if (!m.hasPhoto || this.fotos()[m.id]) continue;
      const foto = await this.svc.foto(m.id).catch(() => null);
      if (foto) this.fotos.update((f) => ({ ...f, [m.id]: foto }));
    }
  }

  novoPedido(): Promise<void> {
    this.editando.set(null);
    this.linhas.set([]);
    this.mesa = '';
    this.obs = '';
    return this.abrirComposicao();
  }

  alterar(o: Order): Promise<void> {
    this.editando.set(o);
    this.linhas.set(
      o.items.map((i) => ({
        menuItemId: i.menuItemId,
        name: i.name,
        unitPrice: i.unitPrice,
        qty: i.qty,
        note: i.note ?? '',
      })),
    );
    this.mesa = o.table ?? '';
    return this.abrirComposicao();
  }

  fecharComposicao(): void {
    this.compondo.set(false);
    this.editando.set(null);
  }

  adicionar(m: OperationMenuItem): void {
    const i = this.linhas().findIndex((l) => l.menuItemId === m.id && !l.note);
    if (i >= 0) return this.mudarQtd(i, 1);
    if (this.linhas().length >= ORDER_ITEMS_MAX) {
      this.erro.set(`Um pedido tem no máximo ${ORDER_ITEMS_MAX} linhas.`);
      return;
    }
    this.linhas.update((l) => [
      ...l,
      { menuItemId: m.id, name: m.name, unitPrice: m.price, qty: 1, note: '' },
    ]);
  }

  mudarQtd(i: number, delta: number): void {
    this.linhas.update((l) =>
      l
        .map((x, k) => (k === i ? { ...x, qty: Math.min(99, x.qty + delta) } : x))
        .filter((x) => x.qty > 0),
    );
  }

  mudarNota(i: number, note: string): void {
    this.linhas.update((l) => l.map((x, k) => (k === i ? { ...x, note } : x)));
  }

  async enviar(): Promise<void> {
    const itens = this.linhas().map((l) => ({
      menuItemId: l.menuItemId,
      qty: l.qty,
      ...(l.note.trim() ? { note: l.note.trim() } : {}),
    }));
    const editando = this.editando();
    const ok = await this.agir(() =>
      editando
        ? this.svc.alterarItens(editando.id, itens)
        : this.svc.criar(itens, this.podeEscolherMesa() ? this.mesa : undefined, this.obs),
    );
    if (ok) this.fecharComposicao();
  }

  // ── Ações no pedido ──────────────────────────────────────────────────

  async mudarStatus(o: Order, s: OrderStatus): Promise<void> {
    await this.agir(() => this.svc.mudarStatus(o.id, s));
    this.cancelando.set(null);
  }

  abrirChamada(o: Order): void {
    this.mensagem = o.status === 'ready' ? 'Pedido pronto' : '';
    this.chamando.set(o.id);
  }

  async chamar(o: Order): Promise<void> {
    if (await this.agir(() => this.svc.chamar(o.id, this.mensagem))) this.chamando.set(null);
  }

  async pagar(o: Order, m: OrderPaymentMethod): Promise<void> {
    if (await this.agir(() => this.svc.pagar(o.id, m))) this.pagando.set(null);
  }

  /**
   * Abre o pagamento do Mercado Pago nesta tela; ao terminar, o Mercado Pago volta para /pedidos. O pedido só vira
   * pago quando o Mercado Pago avisa a API (a consulta a cada 5 s mostra o comprovante).
   */
  async pagarMercadoPago(o: Order): Promise<void> {
    this.erro.set(null);
    this.ocupado.set(true);
    try {
      this.abrirLink(await this.svc.checkout(o.id));
    } catch (err) {
      this.erro.set(this.svc.errorMessage(err));
      this.ocupado.set(false);
    }
  }

  /** Separado para os testes. */
  protected abrirLink(url: string): void {
    window.location.assign(url);
  }

  async lerChamada(c: OperationCall): Promise<void> {
    this.chamadas.update((l) => l.filter((x) => x.id !== c.id));
    await this.svc.lerChamada(c.orderId, c.id).catch(() => undefined);
  }

  sair(): Promise<void> {
    return this.svc.sair();
  }
}
