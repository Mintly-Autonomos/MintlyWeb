import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { AccountingClientRow, AccountingDashboard, AccountingPendingLink } from 'mintly-lib';
import { ACCOUNTING_FIRST_MONTHS } from 'mintly-lib';
import { LogoComponent } from '../../shared/logo.component';
import { ContabilidadeAberturaComponent } from './contabilidade-abertura.component';
import { ContabilidadeService } from '../../services/contabilidade.service';
import { fmtMonthShort } from '../../shared/format';
import { BOTAO, BOTAO_LEVE, BOTAO_PERIGO, CAMPO } from '../admin/admin-ui';
import { dia } from '../admin/admin-format';
import {
  TOM_CLASSE,
  centavos,
  situacaoAssinatura,
  taxaComissao,
  textoAviso,
} from './contabilidade-format';

/**
 * Painel do escritório de contabilidade (fase 2, parte 7): clientes com avisos, pedidos e convites, renda do
 * escritório (comissão só sobre mensalidades pagas). "Entrar" abre o restaurante só para leitura.
 */
@Component({
  selector: 'app-contabilidade-painel',
  standalone: true,
  imports: [FormsModule, LogoComponent, ContabilidadeAberturaComponent],
  template: `
    <div class="min-h-screen bg-background">
      <header class="border-b border-border bg-card">
        <div class="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <div class="flex items-center gap-2 min-w-0">
            <app-logo [to]="null" [size]="28" />
            <span class="text-sm font-semibold truncate">{{
              painel()?.firm?.name ?? contabilidade.contador()?.firm?.name
            }}</span>
          </div>
          <div class="flex items-center gap-3">
            <span class="text-sm text-muted-foreground hidden sm:inline">{{
              contabilidade.contador()?.name
            }}</span>
            <button type="button" [class]="botaoLeve" (click)="contabilidade.logout()">Sair</button>
          </div>
        </div>
      </header>

      <main class="max-w-6xl mx-auto px-4 py-6 space-y-6" data-testid="contabilidade-painel">
        @if (erro()) {
          <div role="alert" class="p-3 rounded-xl border bg-error/10 border-error/20 text-[13px]">
            {{ erro() }}
          </div>
        }

        @if (carregando() && !painel()) {
          <p class="text-sm text-muted-foreground">Carregando o painel…</p>
        }

        @if (painel(); as p) {
          <!-- Renda do escritório -->
          <section class="grid gap-3 sm:grid-cols-3" aria-label="Renda do escritório">
            <div class="m3-card p-4">
              <p class="text-[12px] uppercase tracking-wide text-muted-foreground font-semibold">
                Este mês
              </p>
              <p class="text-2xl font-bold tabular-nums mt-1" data-testid="renda-mes">
                {{ centavos(p.income.thisMonthCents) }}
              </p>
            </div>
            <div class="m3-card p-4">
              <p class="text-[12px] uppercase tracking-wide text-muted-foreground font-semibold">
                Últimos 12 meses
              </p>
              <p class="text-2xl font-bold tabular-nums mt-1">
                {{ centavos(p.income.last12MonthsCents) }}
              </p>
            </div>
            <div class="m3-card p-4">
              <p class="text-[12px] uppercase tracking-wide text-muted-foreground font-semibold">
                Total recebido
              </p>
              <p class="text-2xl font-bold tabular-nums mt-1">
                {{ centavos(p.income.totalCents) }}
              </p>
            </div>
          </section>

          <section class="m3-card p-4 space-y-3" aria-label="Comissão por mês">
            <div class="flex flex-wrap items-baseline justify-between gap-2">
              <h2 class="font-semibold">Comissão por mês</h2>
              <p class="text-[12px] text-muted-foreground">
                15% da mensalidade nos {{ primeirosMeses }} primeiros meses pagos de cada cliente,
                10% depois. Só conta mensalidade paga.
              </p>
            </div>
            <div class="flex items-end gap-1.5 h-28 overflow-x-auto">
              @for (m of p.income.byMonth; track m.month) {
                <div class="flex flex-col items-center gap-1 min-w-9 flex-1 h-full justify-end">
                  <div
                    class="w-full rounded-t-md bg-mint/70"
                    [style.height.%]="altura(m.cents)"
                    [attr.title]="fmtMes(m.month) + ': ' + centavos(m.cents)"
                  ></div>
                  <span class="text-[10px] text-muted-foreground">{{ fmtMes(m.month) }}</span>
                </div>
              }
            </div>
          </section>

          <!-- Convites e pedidos -->
          <section class="m3-card p-4 space-y-3" aria-label="Convites e pedidos">
            <div>
              <h2 class="font-semibold">Pedir acesso a um restaurante</h2>
              <p class="text-[13px] text-muted-foreground mt-0.5">
                Peça o código do restaurante a qualquer pessoa da equipe (fica em Minha conta →
                Contabilidade). O dono precisa aceitar. O código do seu escritório é
                <strong class="text-foreground font-mono">{{ p.firm.code }}</strong
                >: o dono também pode convidar você por ele.
              </p>
            </div>
            <form (ngSubmit)="pedir()" class="flex flex-wrap gap-2">
              <input
                name="codigo"
                [(ngModel)]="codigo"
                placeholder="Ex.: RST-AB23CD"
                aria-label="Código do restaurante"
                [class]="campo + ' max-w-56 uppercase'"
              />
              <button type="submit" [class]="botao" [disabled]="ocupado()">Pedir acesso</button>
            </form>
            @if (aviso()) {
              <p class="text-[13px] text-mint" role="status">{{ aviso() }}</p>
            }

            @if (p.pending.length) {
              <ul class="divide-y divide-border border-t border-border" data-testid="pendentes">
                @for (l of p.pending; track l.linkId) {
                  <li class="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p class="text-sm font-medium">{{ l.restaurant.name }}</p>
                      <p class="text-[12px] text-muted-foreground">
                        {{
                          l.origin === 'ownerInvite'
                            ? 'O dono convidou o escritório'
                            : 'Pedido enviado, aguardando o dono aceitar'
                        }}
                        · {{ dia(l.createdAt) }}
                      </p>
                    </div>
                    <div class="flex gap-2">
                      @if (l.origin === 'ownerInvite') {
                        <button
                          type="button"
                          [class]="botao"
                          [disabled]="ocupado()"
                          (click)="aceitar(l)"
                        >
                          Aceitar
                        </button>
                        <button
                          type="button"
                          [class]="botaoLeve"
                          [disabled]="ocupado()"
                          (click)="recusar(l)"
                        >
                          Recusar
                        </button>
                      } @else {
                        <button
                          type="button"
                          [class]="botaoLeve"
                          [disabled]="ocupado()"
                          (click)="recusar(l)"
                        >
                          Cancelar pedido
                        </button>
                      }
                    </div>
                  </li>
                }
              </ul>
            }
          </section>

          <!-- Clientes -->
          <section class="space-y-3" aria-label="Clientes">
            <h2 class="font-semibold">Clientes ({{ p.clients.length }})</h2>
            @if (!p.clients.length) {
              <p class="text-sm text-muted-foreground">
                Nenhum restaurante ainda. Peça acesso com o código do restaurante ou passe o código
                do escritório para o dono convidar você.
              </p>
            }
            @for (c of p.clients; track c.linkId) {
              <article
                class="m3-card p-4 space-y-3"
                [attr.data-testid]="'cliente-' + c.restaurantId"
              >
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 class="font-semibold">{{ c.restaurantName }}</h3>
                    <p class="text-[12px] text-muted-foreground">
                      Cliente desde {{ dia(c.since) }} · Assinatura:
                      {{ situacaoAssinatura(c.subscription) }}
                      @if (c.lastExportMonth) {
                        · Última planilha: {{ fmtMes(c.lastExportMonth) }}
                      }
                    </p>
                  </div>
                  <div class="flex flex-wrap gap-2">
                    <button
                      type="button"
                      [class]="botao"
                      [disabled]="ocupado() || c.subscription.status !== 'active'"
                      (click)="entrar(c)"
                    >
                      Entrar
                    </button>
                    @if (encerrando() === c.linkId) {
                      <button
                        type="button"
                        [class]="botaoPerigo"
                        [disabled]="ocupado()"
                        (click)="encerrar(c)"
                      >
                        Confirmar: parar de atender
                      </button>
                      <button type="button" [class]="botaoLeve" (click)="encerrando.set(null)">
                        Voltar
                      </button>
                    } @else {
                      <button type="button" [class]="botaoLeve" (click)="encerrando.set(c.linkId)">
                        Parar de atender
                      </button>
                    }
                  </div>
                </div>
                @if (c.warnings.length) {
                  <ul class="flex flex-wrap gap-1.5" aria-label="Avisos">
                    @for (w of c.warnings; track $index) {
                      <li
                        class="text-[12px] px-2 py-1 rounded-lg border"
                        [class]="tomClasse[textoAviso(w).tom]"
                      >
                        {{ textoAviso(w).texto }}
                      </li>
                    }
                  </ul>
                } @else {
                  <p class="text-[12px] text-mint">Tudo em dia.</p>
                }
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <p class="text-[12px] text-muted-foreground">
                    Comissão: {{ taxaComissao(c.commission) }} · Total
                    {{ centavos(c.commission.totalCents) }}
                  </p>
                  <button
                    type="button"
                    [class]="botaoLeve"
                    [attr.aria-expanded]="aberturaAberta() === c.restaurantId"
                    [attr.data-testid]="'abrir-abertura-' + c.restaurantId"
                    (click)="alternarAbertura(c.restaurantId)"
                  >
                    {{
                      aberturaAberta() === c.restaurantId
                        ? 'Fechar abertura'
                        : 'Abertura da empresa'
                    }}
                  </button>
                </div>
                @if (aberturaAberta() === c.restaurantId) {
                  <app-contabilidade-abertura [restaurantId]="c.restaurantId" />
                }
              </article>
            }
          </section>
        }
      </main>
    </div>
  `,
})
export class ContabilidadePainelComponent implements OnInit {
  protected contabilidade = inject(ContabilidadeService);
  protected readonly campo = CAMPO;
  protected readonly botao = BOTAO;
  protected readonly botaoLeve = BOTAO_LEVE;
  protected readonly botaoPerigo = BOTAO_PERIGO;
  protected readonly tomClasse = TOM_CLASSE;
  protected readonly primeirosMeses = ACCOUNTING_FIRST_MONTHS;
  protected readonly centavos = centavos;
  protected readonly textoAviso = textoAviso;
  protected readonly taxaComissao = taxaComissao;
  protected readonly situacaoAssinatura = situacaoAssinatura;
  protected readonly dia = dia;
  protected readonly fmtMes = fmtMonthShort;

  protected painel = signal<AccountingDashboard | null>(null);
  protected carregando = signal(false);
  protected ocupado = signal(false);
  protected erro = signal<string | null>(null);
  protected aviso = signal<string | null>(null);
  protected encerrando = signal<string | null>(null);
  /** Cliente com a abertura da empresa aberta para correção (um por vez). */
  protected aberturaAberta = signal<string | null>(null);
  protected codigo = '';

  private maiorMes = computed(() =>
    Math.max(0, ...(this.painel()?.income.byMonth ?? []).map((m) => m.cents)),
  );

  ngOnInit(): void {
    void this.carregar();
  }

  protected altura(cents: number): number {
    const max = this.maiorMes();
    return max > 0 ? Math.max(2, (cents / max) * 100) : 2;
  }

  async carregar(): Promise<void> {
    this.carregando.set(true);
    try {
      this.painel.set(await this.contabilidade.painel());
    } catch (err) {
      this.erro.set(this.contabilidade.errorMessage(err, 'Não foi possível carregar o painel.'));
    } finally {
      this.carregando.set(false);
    }
  }

  /** Executa uma ação, mostra o erro (se houver) e recarrega o painel. */
  private async agir(fn: () => Promise<unknown>, ok?: string): Promise<boolean> {
    this.erro.set(null);
    this.aviso.set(null);
    this.ocupado.set(true);
    try {
      await fn();
      if (ok) this.aviso.set(ok);
      await this.carregar();
      return true;
    } catch (err) {
      this.erro.set(this.contabilidade.errorMessage(err));
      return false;
    } finally {
      this.ocupado.set(false);
    }
  }

  protected alternarAbertura(restaurantId: string): void {
    this.aberturaAberta.update((atual) => (atual === restaurantId ? null : restaurantId));
  }

  async pedir(): Promise<void> {
    if (this.codigo.trim().length < 3) {
      this.erro.set('Informe o código do restaurante.');
      return;
    }
    const ok = await this.agir(
      () => this.contabilidade.pedirAcesso(this.codigo),
      'Pedido enviado. O restaurante aparece aqui quando o dono aceitar.',
    );
    if (ok) this.codigo = '';
  }

  aceitar(l: AccountingPendingLink): Promise<boolean> {
    return this.agir(
      () => this.contabilidade.aceitar(l.linkId),
      `${l.restaurant.name} agora é cliente.`,
    );
  }

  recusar(l: AccountingPendingLink): Promise<boolean> {
    return this.agir(() => this.contabilidade.recusar(l.linkId));
  }

  async encerrar(c: AccountingClientRow): Promise<void> {
    await this.agir(
      () => this.contabilidade.encerrar(c.linkId),
      `Você parou de atender ${c.restaurantName}.`,
    );
    this.encerrando.set(null);
  }

  async entrar(c: AccountingClientRow): Promise<void> {
    this.erro.set(null);
    this.ocupado.set(true);
    try {
      await this.contabilidade.entrarNoRestaurante(c.restaurantId);
    } catch (err) {
      this.erro.set(
        this.contabilidade.errorMessage(err, 'Não foi possível entrar no restaurante.'),
      );
    } finally {
      this.ocupado.set(false);
    }
  }
}
