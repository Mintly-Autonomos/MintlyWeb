import { Component, OnInit, inject, signal } from '@angular/core';
import type { RestaurantOpeningView } from 'mintly-lib';
import { ContaContabilidadeService } from '../../services/conta-contabilidade.service';
import { apiErrorMessage } from '../../shared/api-error-message';
import { fmtMonthLong, formatBRL } from '../../shared/format';
import { AberturaHistoricoComponent } from '../contabilidade/abertura-historico.component';

/**
 * Minha conta → Restaurante → Abertura da empresa (Simples Nacional), só leitura. Quem mantém é o escritório de
 * contabilidade: ao vincular, o mês do vínculo vira o mês de abertura; depois o escritório corrige, com motivo, e
 * toda mudança aparece no histórico.
 */
@Component({
  selector: 'app-conta-abertura',
  // Bloco: o host inline ignora o espaçamento entre as caixas de Minha conta (space-y).
  host: { class: 'block' },
  standalone: true,
  imports: [AberturaHistoricoComponent],
  template: `
    <section class="rounded-2xl border border-border p-4 space-y-3" data-testid="secao-abertura">
      <div>
        <h4 class="text-[14px] font-bold">Abertura da empresa (Simples Nacional)</h4>
        <p class="text-[13px] text-muted-foreground">
          Nos 12 primeiros meses de atividade, o Simples calcula a alíquota pela média do que a
          empresa faturou até ali (Resolução CGSN 140/2018, art. 22). Quem informa a abertura é o
          escritório de contabilidade: ao vincular, o mês do vínculo vira o mês de abertura, e o
          escritório corrige se precisar. Sem escritório, o Mintly conta a partir da primeira venda
          lançada.
        </p>
      </div>
      @if (erro()) {
        <p class="text-[12.5px] text-error" role="alert">{{ erro() }}</p>
      } @else if (abertura(); as a) {
        <dl class="grid gap-1 text-[13px]">
          <div class="flex flex-wrap gap-x-2">
            <dt class="text-muted-foreground">Mês de abertura:</dt>
            <dd class="font-medium" data-testid="abertura-mes">
              {{ a.activityStart ? mesLongo(a.activityStart) : 'ainda não informado' }}
            </dd>
          </div>
          @if (a.revenueBeforeMintly.length) {
            <div>
              <dt class="text-muted-foreground">Faturamento antes do Mintly:</dt>
              <dd>
                <ul class="mt-1 space-y-0.5" data-testid="abertura-meses">
                  @for (m of a.revenueBeforeMintly; track m.month) {
                    <li class="flex justify-between max-w-[320px] tabular-nums">
                      <span>{{ mesLongo(m.month) }}</span
                      ><span>{{ brl(m.amount) }}</span>
                    </li>
                  }
                </ul>
              </dd>
            </div>
          }
        </dl>
        <app-abertura-historico [historico]="a.history" />
      } @else {
        <p class="text-[13px] text-muted-foreground">Carregando…</p>
      }
    </section>
  `,
})
export class ContaAberturaComponent implements OnInit {
  private svc = inject(ContaContabilidadeService);
  protected abertura = signal<RestaurantOpeningView | null>(null);
  protected erro = signal<string | null>(null);
  protected readonly mesLongo = fmtMonthLong;
  protected readonly brl = formatBRL;

  async ngOnInit(): Promise<void> {
    try {
      this.abertura.set(await this.svc.abertura());
    } catch (err) {
      this.erro.set(apiErrorMessage(err, 'Não foi possível carregar a abertura da empresa.'));
    }
  }
}
