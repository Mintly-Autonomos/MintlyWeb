import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { PlatformPerformanceReport } from 'mintly-lib';
import { PlataformaService } from '../../services/plataforma.service';
import { localISODate } from '../../shared/format';
import { CAMPO } from './admin-ui';

/** Tempo médio das chamadas por rota no dia (p50 = metade das chamadas; p95 = as mais lentas). */
@Component({
  selector: 'app-admin-desempenho',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">Tempo das chamadas</h1>
          <p class="text-sm text-muted-foreground mt-1">
            Por rota, no dia. Metade das chamadas leva até o p50; 95% levam até o p95. As mais
            lentas primeiro.
          </p>
        </div>
        <input
          type="date"
          name="dia"
          [(ngModel)]="dia"
          (ngModelChange)="carregar()"
          [max]="hoje"
          [class]="campo + ' sm:w-48'"
        />
      </div>
      @if (erro()) {
        <div role="alert" class="p-3 rounded-xl border bg-error/10 border-error/20 text-[13px]">
          {{ erro() }}
        </div>
      }
      @if (relatorio(); as r) {
        <div class="m3-card overflow-x-auto">
          <table class="w-full text-sm" data-testid="admin-desempenho">
            <thead class="text-left text-[12px] uppercase tracking-wide text-muted-foreground">
              <tr class="border-b border-border">
                <th class="px-4 py-3 font-medium">Rota</th>
                <th class="px-4 py-3 font-medium text-right">Chamadas</th>
                <th class="px-4 py-3 font-medium text-right">p50</th>
                <th class="px-4 py-3 font-medium text-right">p95</th>
                <th class="px-4 py-3 font-medium text-right">Máximo</th>
              </tr>
            </thead>
            <tbody class="tabular-nums">
              @for (row of r.rows; track row.method + row.route) {
                <tr class="border-b border-border/60 last:border-0">
                  <td class="px-4 py-2.5 font-mono text-[12.5px]">
                    <span class="text-muted-foreground">{{ row.method }}</span> {{ row.route }}
                  </td>
                  <td class="px-4 py-2.5 text-right">{{ row.count }}</td>
                  <td class="px-4 py-2.5 text-right">{{ ms(row.p50) }}</td>
                  <td class="px-4 py-2.5 text-right" [class.text-warning]="row.p95 >= 1000">
                    {{ ms(row.p95) }}
                  </td>
                  <td class="px-4 py-2.5 text-right">{{ ms(row.max) }}</td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="5" class="px-4 py-8 text-center text-muted-foreground">
                    Nenhuma chamada registrada nesse dia.
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>
  `,
})
export class AdminDesempenhoComponent implements OnInit {
  private plataforma = inject(PlataformaService);
  protected readonly campo = CAMPO;
  protected readonly hoje = localISODate();
  protected dia = this.hoje;
  protected relatorio = signal<PlatformPerformanceReport | null>(null);
  protected erro = signal<string | null>(null);

  ngOnInit(): void {
    void this.carregar();
  }

  protected ms(v: number): string {
    return v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')} s` : `${Math.round(v)} ms`;
  }

  async carregar(): Promise<void> {
    this.erro.set(null);
    try {
      this.relatorio.set(await this.plataforma.desempenho(this.dia || undefined));
    } catch (err) {
      this.erro.set(this.plataforma.errorMessage(err, 'Não foi possível carregar os tempos.'));
    }
  }
}
