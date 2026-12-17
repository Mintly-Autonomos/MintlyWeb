import { Component, Input, computed, signal } from '@angular/core';
import { chartScale, scaleTicks } from './chart-scale';

export interface StackedSeries {
  key: string;
  name: string;
  color: string;
}

/**
 * Colunas empilhadas (uma por categoria do eixo), com o eixo sempre começando no zero. Feito para "quanto cada
 * grupo pesou em cada mês" (Custos, P.9). Leve: HTML e CSS, sem SVG.
 */
@Component({
  selector: 'app-stacked-bars',
  standalone: true,
  template: `
    <div class="h-full flex flex-col">
      <div class="relative flex-1 min-h-0 flex gap-2 pl-11">
        <!-- eixo e grade -->
        @for (t of ticks(); track t) {
          <div class="absolute left-0 right-0 flex items-center gap-2" [style.bottom.%]="pos(t)">
            <span
              class="w-9 text-right text-[11px] text-muted-foreground tabular-nums -translate-y-1/2"
            >
              {{ fmt(t) }}
            </span>
            <span class="flex-1 border-t border-dashed border-border"></span>
          </div>
        }
        @for (row of linhas(); track row.label; let i = $index) {
          <div
            class="relative flex-1 min-w-0 flex flex-col justify-end items-center"
            [style.z-index]="hover() === i ? 20 : 1"
          >
            <span
              class="text-[11px] font-semibold tabular-nums mb-1"
              [attr.data-testid]="'total-' + i"
              >{{ fmt(row.total) }}</span
            >
            <!-- Reunião 07/12: o tooltip do app (o nativo do navegador demorava e não tinha as cores). -->
            <div
              class="w-full max-w-[56px] flex flex-col-reverse rounded-md overflow-hidden cursor-default"
              [style.height.%]="pos(row.total)"
              role="img"
              tabindex="0"
              [attr.aria-label]="row.titulo"
              [attr.data-testid]="'coluna-' + i"
              (mouseenter)="hover.set(i)"
              (mouseleave)="hover.set(null)"
              (focus)="hover.set(i)"
              (blur)="hover.set(null)"
            >
              @for (seg of row.segs; track seg.key) {
                <div [style.height.%]="seg.pct" [style.background]="seg.color"></div>
              }
            </div>
            @if (hover() === i) {
              <div
                class="pointer-events-none absolute mb-6 z-10 m3-card m3-elev rounded-xl px-3 py-2 text-[12px] space-y-1 min-w-[150px] whitespace-nowrap"
                [class]="ladoTooltip(i)"
                [style.bottom.%]="pos(row.total)"
                data-testid="stacked-tooltip"
              >
                <div class="font-semibold">{{ row.label }}</div>
                @for (it of row.itens; track it.key) {
                  <div class="flex items-center gap-2 tabular-nums">
                    <span
                      class="h-2 w-2 rounded-full shrink-0"
                      [style.background]="it.color"
                    ></span>
                    <span class="text-muted-foreground">{{ it.name }}</span>
                    <span class="ml-auto font-semibold whitespace-nowrap">{{ fmtTip(it.v) }}</span>
                  </div>
                }
                <div class="flex gap-2 border-t border-border pt-1 tabular-nums">
                  <span class="text-muted-foreground">Total</span>
                  <span class="ml-auto font-semibold">{{ fmtTip(row.total) }}</span>
                </div>
              </div>
            }
          </div>
        }
      </div>
      <div class="flex gap-2 pl-11 mt-1.5">
        @for (row of linhas(); track row.label; let i = $index) {
          <span class="flex-1 min-w-0 flex flex-col items-center">
            <span class="w-full text-center text-[11.5px] text-muted-foreground truncate">{{
              row.label
            }}</span>
            @if (row.sub) {
              <span
                class="text-[11px] font-semibold tabular-nums"
                [style.color]="row.subColor ?? 'var(--muted-foreground)'"
                [attr.data-testid]="'sub-' + i"
                >{{ row.sub }}</span
              >
            }
          </span>
        }
      </div>
      <ul class="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-[12px]">
        @for (s of series; track s.key) {
          <li class="inline-flex items-center gap-1.5">
            <span class="h-2.5 w-2.5 rounded-sm" [style.background]="s.color"></span>{{ s.name }}
          </li>
        }
      </ul>
    </div>
  `,
})
export class StackedBarsComponent {
  private readonly dados = signal<Record<string, unknown>[]>([]);
  @Input() set data(v: Record<string, unknown>[]) {
    this.dados.set(v ?? []);
  }
  @Input() categoryKey = 'mes';
  @Input() series: StackedSeries[] = [];
  @Input() valueFormatter: (v: number) => string = (v) => String(v);
  /** Valor no tooltip (ex.: R$ inteiro); sem ele, o mesmo do eixo (abreviado, "1,6k"). */
  @Input() tooltipFormatter: ((v: number) => string) | null = null;
  /** Segunda linha embaixo do rótulo (P.2: o índice sazonal do mês). */
  @Input() subKey: string | null = null;
  @Input() subColorFor: ((d: Record<string, unknown>) => string | null) | null = null;

  protected linhas = computed(() =>
    this.dados().map((d) => {
      const vals = this.series.map((s) => ({ ...s, v: Math.max(0, Number(d[s.key]) || 0) }));
      const total = vals.reduce((a, s) => a + s.v, 0);
      const label = String(d[this.categoryKey] ?? '');
      return {
        label,
        total,
        sub: this.subKey ? String(d[this.subKey] ?? '') : '',
        subColor: this.subColorFor ? this.subColorFor(d) : null,
        itens: vals.filter((s) => s.v > 0).reverse(),
        segs: vals
          .filter((s) => s.v > 0)
          .map((s) => ({ key: s.key, color: s.color, pct: (s.v / total) * 100 })),
        titulo: `${label}: ${vals
          .filter((s) => s.v > 0)
          .map((s) => `${s.name} ${this.fmtTip(s.v)}`)
          .join(', ')} (total ${this.fmtTip(total)})`,
      };
    }),
  );

  protected hover = signal<number | null>(null);

  private escala = computed(() => chartScale([0, ...this.linhas().map((l) => l.total)], 'always'));
  protected ticks = computed(() => scaleTicks(this.escala()));

  protected pos(v: number): number {
    const { min, max } = this.escala();
    return max > min ? ((v - min) / (max - min)) * 100 : 0;
  }

  /** Nas primeiras colunas o tooltip abre para a direita; nas últimas, para a esquerda — centrado, ele passava da borda do card. */
  protected ladoTooltip(i: number): string {
    const n = this.linhas().length;
    if (n < 3) return 'left-1/2 -translate-x-1/2';
    if (i < n / 3) return 'left-0';
    if (i >= (2 * n) / 3) return 'right-0';
    return 'left-1/2 -translate-x-1/2';
  }

  protected fmtTip(v: number): string {
    return (this.tooltipFormatter ?? this.valueFormatter)(v);
  }

  protected fmt(v: number): string {
    return this.valueFormatter(v);
  }
}
