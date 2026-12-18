import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { RestaurantAccountingView } from 'mintly-lib';
import { ContaContabilidadeService } from '../../services/conta-contabilidade.service';
import { apiErrorMessage } from '../../shared/api-error-message';
import { fmtShortDate } from '../../shared/format';

/**
 * Minha conta → Contabilidade (fase 2, parte 7). Todos veem o código do restaurante (para passar ao escritório);
 * o dono convida o escritório (e-mail ou código), aceita ou recusa pedidos e pode encerrar o acesso.
 */
@Component({
  selector: 'app-conta-contabilidade',
  // Bloco: o host inline ignora o espaçamento entre as caixas de Minha conta (space-y).
  host: { class: 'block' },
  standalone: true,
  imports: [FormsModule],
  template: `
    <section
      class="rounded-2xl border border-border p-4 space-y-3"
      data-testid="secao-contabilidade"
    >
      <div>
        <h4 class="text-[14px] font-bold">Escritório de contabilidade</h4>
        <p class="text-[13px] text-muted-foreground">
          O escritório vê só relatórios, movimentações e a planilha do mês. Não lança, não edita e
          não mexe na equipe.
          @if (!dono()) {
            Para o escritório pedir acesso, passe o código abaixo; o dono do restaurante aceita.
          }
        </p>
      </div>

      @if (erro()) {
        <p class="text-[12.5px] text-error" role="alert">{{ erro() }}</p>
      }

      @if (view(); as v) {
        <p class="text-[13px]">
          Código do restaurante:
          <strong class="font-mono" data-testid="codigo-restaurante">{{ v.code }}</strong>
        </p>

        @if (v.active; as a) {
          <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/50 p-3">
            <p class="text-[13px]" data-testid="escritorio-ativo">
              <strong>{{ a.firm.name }}</strong> atende o restaurante desde {{ dia(a.since) }}.
            </p>
            @if (dono()) {
              @if (confirmandoFim()) {
                <div class="flex gap-2">
                  <button
                    type="button"
                    (click)="encerrar(a.linkId)"
                    [disabled]="ocupado()"
                    class="h-9 px-4 rounded-full text-sm font-semibold bg-error text-white cursor-pointer disabled:opacity-50"
                    data-testid="confirmar-encerrar"
                  >
                    Confirmar: tirar o acesso
                  </button>
                  <button
                    type="button"
                    (click)="confirmandoFim.set(false)"
                    class="h-9 px-3 rounded-full text-sm text-muted-foreground hover:bg-muted cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              } @else {
                <button
                  type="button"
                  (click)="confirmandoFim.set(true)"
                  class="h-9 px-4 rounded-full text-sm font-medium border border-border hover:bg-muted cursor-pointer"
                  data-testid="encerrar-escritorio"
                >
                  Tirar o acesso
                </button>
              }
            }
          </div>
        } @else if (dono()) {
          <form (ngSubmit)="convidar()" class="flex flex-wrap gap-2">
            <input
              name="alvo"
              [(ngModel)]="alvo"
              placeholder="E-mail ou código do escritório (ESC-…)"
              aria-label="E-mail ou código do escritório"
              class="h-10 flex-1 min-w-56 px-3 rounded-xl border border-border bg-background text-sm outline-none focus:ring-2 focus:ring-mint/40"
              data-testid="campo-escritorio"
            />
            <button
              type="submit"
              [disabled]="ocupado()"
              class="h-10 px-5 rounded-full text-sm font-semibold bg-mint text-primary-foreground hover:brightness-95 cursor-pointer disabled:opacity-50"
              data-testid="convidar-escritorio"
            >
              Convidar
            </button>
          </form>
        }

        @if (v.pending.length) {
          <ul class="divide-y divide-border" data-testid="pedidos-escritorio">
            @for (p of v.pending; track p.linkId) {
              <li class="py-2 flex flex-wrap items-center justify-between gap-2">
                <p class="text-[13px]">
                  <strong>{{ p.firm.name }}</strong>
                  <span class="text-muted-foreground"> ({{ p.firm.email }})</span>
                  ·
                  {{
                    p.origin === 'firmRequest'
                      ? 'pediu acesso ao restaurante'
                      : 'convite enviado, aguardando o escritório aceitar'
                  }}
                </p>
                @if (dono()) {
                  <div class="flex gap-2">
                    @if (p.origin === 'firmRequest') {
                      <button
                        type="button"
                        (click)="aceitar(p.linkId)"
                        [disabled]="ocupado()"
                        class="h-9 px-4 rounded-full text-sm font-semibold bg-mint text-primary-foreground cursor-pointer disabled:opacity-50"
                        [attr.data-testid]="'aceitar-' + p.linkId"
                      >
                        Aceitar
                      </button>
                    }
                    <button
                      type="button"
                      (click)="recusar(p.linkId)"
                      [disabled]="ocupado()"
                      class="h-9 px-4 rounded-full text-sm font-medium border border-border hover:bg-muted cursor-pointer disabled:opacity-50"
                      [attr.data-testid]="'recusar-' + p.linkId"
                    >
                      {{ p.origin === 'firmRequest' ? 'Recusar' : 'Cancelar convite' }}
                    </button>
                  </div>
                }
              </li>
            }
          </ul>
        }
      } @else if (!erro()) {
        <p class="text-[13px] text-muted-foreground">Carregando…</p>
      }
    </section>
  `,
})
export class ContaContabilidadeComponent implements OnInit {
  private svc = inject(ContaContabilidadeService);
  readonly dono = input(false);

  protected view = signal<RestaurantAccountingView | null>(null);
  protected erro = signal<string | null>(null);
  protected ocupado = signal(false);
  protected confirmandoFim = signal(false);
  protected alvo = '';

  ngOnInit(): void {
    this.svc.ver().then(
      (v) => this.view.set(v),
      (err) =>
        this.erro.set(
          apiErrorMessage(err, 'Não foi possível carregar o escritório de contabilidade.'),
        ),
    );
  }

  protected dia(d: string | Date): string {
    return fmtShortDate(String(d instanceof Date ? d.toISOString() : d));
  }

  private async agir(fn: () => Promise<RestaurantAccountingView>): Promise<boolean> {
    this.erro.set(null);
    this.ocupado.set(true);
    try {
      this.view.set(await fn());
      return true;
    } catch (err) {
      this.erro.set(apiErrorMessage(err, 'Não foi possível concluir. Tente de novo.'));
      return false;
    } finally {
      this.ocupado.set(false);
    }
  }

  async convidar(): Promise<void> {
    if (this.alvo.trim().length < 3) {
      this.erro.set('Informe o e-mail ou o código do escritório.');
      return;
    }
    if (await this.agir(() => this.svc.convidar(this.alvo))) this.alvo = '';
  }

  aceitar(linkId: string): Promise<boolean> {
    return this.agir(() => this.svc.aceitar(linkId));
  }

  recusar(linkId: string): Promise<boolean> {
    return this.agir(() => this.svc.recusar(linkId));
  }

  async encerrar(linkId: string): Promise<void> {
    await this.agir(() => this.svc.encerrar(linkId));
    this.confirmandoFim.set(false);
  }
}
