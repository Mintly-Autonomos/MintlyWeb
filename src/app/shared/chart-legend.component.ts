import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

/** Item da legenda: barra (quadrado), linha (cheia ou tracejada) ou ponto. */
export interface LegendItem {
  name: string;
  color: string;
  kind?: 'box' | 'line' | 'dashed' | 'dot';
}

/**
 * Legenda simples para os gráficos que não têm a própria (reunião 07/12: "faltam legendas" na Projeção de caixa,
 * em Entradas vs. Saídas e em Salão vs. Delivery).
 */
@Component({
  selector: 'app-chart-legend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="flex flex-wrap gap-x-4 gap-y-1 text-[12px]" data-testid="chart-legend">
      @for (it of items; track it.name) {
        <li class="inline-flex items-center gap-1.5">
          @switch (it.kind ?? 'box') {
            @case ('line') {
              <span class="w-4 h-0 border-t-2" [style.border-color]="it.color"></span>
            }
            @case ('dashed') {
              <span class="w-4 h-0 border-t-2 border-dashed" [style.border-color]="it.color"></span>
            }
            @case ('dot') {
              <span class="h-2 w-2 rounded-full" [style.background]="it.color"></span>
            }
            @default {
              <span class="h-2.5 w-2.5 rounded-sm" [style.background]="it.color"></span>
            }
          }
          {{ it.name }}
        </li>
      }
    </ul>
  `,
})
export class ChartLegendComponent {
  @Input() items: LegendItem[] = [];
}
