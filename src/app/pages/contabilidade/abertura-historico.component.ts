import { Component, input } from '@angular/core';
import type { ActivityStartChange, OpeningValues } from 'mintly-lib';
import { fmtMonthLong, formatBRL } from '../../shared/format';
import { quando } from '../admin/admin-format';

/** "Março/2025", ou "não informado". */
export function textoMesAbertura(mes: string): string {
  return mes ? fmtMonthLong(mes) : 'não informado';
}

/** Resumo de uma versão da abertura: "Março/2025 · 2 meses antes do Mintly (R$ 1.900,00)". */
export function resumoAbertura(v: OpeningValues): string {
  const meses = v.revenueBeforeMintly;
  if (!meses.length) return textoMesAbertura(v.activityStart);
  const total = meses.reduce((s, m) => s + m.amount, 0);
  const qtd = meses.length === 1 ? '1 mês' : `${meses.length} meses`;
  return `${textoMesAbertura(v.activityStart)} · ${qtd} antes do Mintly (${formatBRL(total)})`;
}

/** Quem fez a mudança, em texto. */
export function autorMudanca(c: ActivityStartChange): string {
  if (c.source === 'link') return `Preenchido ao vincular ${c.firmName}`;
  return c.byName ? `${c.byName} (${c.firmName}) corrigiu` : `${c.firmName} corrigiu`;
}

/**
 * Histórico da abertura da empresa: cada mudança com data, quem fez, antes → depois e o motivo. Só leitura; aparece
 * para o dono (Minha conta) e para o escritório (painel).
 */
@Component({
  selector: 'app-abertura-historico',
  standalone: true,
  template: `
    @if (historico().length) {
      <div class="space-y-2" data-testid="abertura-historico">
        <p class="text-[12.5px] font-medium">Histórico de alterações</p>
        <ol class="space-y-2">
          @for (c of historico(); track c.id) {
            <li class="rounded-xl border border-border p-3 text-[12.5px] space-y-0.5">
              <p class="flex flex-wrap justify-between gap-x-3">
                <span class="font-medium">{{ autor(c) }}</span>
                <span class="text-muted-foreground tabular-nums">{{ quando(c.at) }}</span>
              </p>
              <p class="text-muted-foreground">
                <span>{{ resumo(c.before) }}</span>
                <span aria-hidden="true"> → </span><span class="sr-only">para</span>
                <span class="text-foreground">{{ resumo(c.after) }}</span>
              </p>
              @if (c.reason) {
                <p>Motivo: {{ c.reason }}</p>
              }
            </li>
          }
        </ol>
      </div>
    }
  `,
})
export class AberturaHistoricoComponent {
  readonly historico = input.required<ActivityStartChange[]>();
  protected readonly autor = autorMudanca;
  protected readonly resumo = resumoAbertura;
  protected readonly quando = quando;
}
