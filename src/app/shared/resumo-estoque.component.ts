import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { PantryIndicators } from 'mintly-lib';
import { IconComponent } from './icon.component';
import { formatBRL } from './format';
import { EstoqueService } from '../services/estoque.service';

/**
 * Visão Geral (fase 2, parte 4): uma faixa pequena com o estoque de hoje (valor parado, vencendo e abaixo do mínimo)
 * e o atalho para a Despensa. Só acrescenta: restaurante sem insumo cadastrado, ou falha ao consultar, não vê nada.
 */
@Component({
  selector: 'app-resumo-estoque',
  standalone: true,
  imports: [IconComponent, RouterLink],
  template: `
    @if (ind(); as i) {
      <section
        class="m3-card p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5"
        data-testid="resumo-estoque-visao"
      >
        <div class="flex items-center gap-3">
          <span class="h-9 w-9 rounded-xl grid place-items-center bg-mint-soft text-ocean">
            <app-icon name="kitchen" [style]="{ fontSize: '20px' }" />
          </span>
          <div class="flex flex-col">
            <span class="text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
              >Estoque hoje</span
            >
            <span class="text-[15px] font-semibold tabular-nums"
              >{{ fmtBRL(i.stockValue) }} parados</span
            >
          </div>
        </div>
        <div class="flex flex-wrap gap-2 text-[12.5px]">
          <span
            [class]="
              'px-2.5 py-1 rounded-full ' +
              (i.expiringValue + i.expiredValue > 0
                ? 'bg-warning/10 text-warning'
                : 'bg-muted text-muted-foreground')
            "
            data-testid="resumo-vencendo"
          >
            {{ fmtBRL(i.expiringValue) }} vencendo
            @if (i.expiredValue > 0) {
              · {{ fmtBRL(i.expiredValue) }} vencidos
            }
          </span>
          <span
            [class]="
              'px-2.5 py-1 rounded-full ' +
              (i.lowStockCount > 0
                ? 'bg-warning/10 text-warning'
                : 'bg-muted text-muted-foreground')
            "
            data-testid="resumo-minimo"
          >
            {{ i.lowStockCount }} {{ i.lowStockCount === 1 ? 'insumo' : 'insumos' }} abaixo do
            mínimo
          </span>
        </div>
        <a
          routerLink="/despensa"
          class="sm:ml-auto inline-flex items-center gap-1 text-sm font-medium text-ocean hover:underline"
          >Abrir Despensa <app-icon name="arrow_forward" [style]="{ fontSize: '16px' }"
        /></a>
      </section>
    }
  `,
})
export class ResumoEstoqueComponent implements OnInit {
  private svc = inject(EstoqueService);
  protected readonly fmtBRL = formatBRL;
  protected ind = signal<PantryIndicators | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      const d = await this.svc.despensa();
      if (!d.empty) this.ind.set(d.indicators);
    } catch {
      /* sem estoque à vista: a Visão Geral segue igual */
    }
  }
}
