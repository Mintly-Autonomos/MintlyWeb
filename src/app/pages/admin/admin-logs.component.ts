import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  PLATFORM_LOG_KINDS,
  PLATFORM_LOG_KIND_LABEL,
  PLATFORM_LOG_RETENTION_DAYS,
  PLATFORM_PAGE_SIZE,
} from 'mintly-lib';
import type { PlatformLogEntry, PlatformLogKind, PlatformPage } from 'mintly-lib';
import { PlataformaService } from '../../services/plataforma.service';
import { quando } from './admin-format';
import { BOTAO_LEVE, CAMPO } from './admin-ui';

const TOM: Record<PlatformLogKind, string> = {
  error: 'bg-error/10 text-error',
  loginBlocked: 'bg-warning/10 text-warning',
  paymentDeclined: 'bg-warning/10 text-warning',
  webhook: 'bg-muted text-muted-foreground',
};

/** Logs importantes: erros 5xx, logins bloqueados, pagamentos recusados e webhooks. */
@Component({
  selector: 'app-admin-logs',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold tracking-tight">Logs</h1>
          <p class="text-sm text-muted-foreground mt-1">
            Ficam guardados por {{ retencao }} dias. O mais recente primeiro.
          </p>
        </div>
        <select
          name="tipo"
          [(ngModel)]="tipo"
          (ngModelChange)="carregar(1)"
          [class]="campo + ' sm:w-56'"
        >
          <option value="">Todos</option>
          @for (k of tipos; track k) {
            <option [value]="k">{{ rotulo[k] }}</option>
          }
        </select>
      </div>
      @if (erro()) {
        <div role="alert" class="p-3 rounded-xl border bg-error/10 border-error/20 text-[13px]">
          {{ erro() }}
        </div>
      }
      @if (pagina(); as p) {
        <div class="m3-card divide-y divide-border/60" data-testid="admin-logs">
          @for (l of p.items; track l.id) {
            <div class="p-3 text-sm flex flex-col sm:flex-row gap-1 sm:gap-3">
              <span class="tabular-nums text-muted-foreground shrink-0 sm:w-36">{{
                quando(l.at)
              }}</span>
              <span
                class="self-start text-[11.5px] px-2 py-0.5 rounded-full font-medium shrink-0"
                [class]="tom[l.kind]"
                >{{ rotulo[l.kind] }}</span
              >
              <div class="min-w-0">
                <div>{{ l.message }}</div>
                <div class="text-[12px] text-muted-foreground break-all">
                  @if (l.restaurantId) {
                    <a
                      [routerLink]="['/admin/restaurantes', l.restaurantId]"
                      class="hover:underline"
                      >ver restaurante</a
                    >
                    ·
                  }
                  {{ detalhes(l) }}
                </div>
              </div>
            </div>
          } @empty {
            <p class="p-6 text-center text-sm text-muted-foreground">Nada por aqui.</p>
          }
        </div>
        <div class="flex items-center justify-between text-sm text-muted-foreground">
          <span>{{ p.total }} registro(s)</span>
          <div class="flex gap-2">
            <button
              type="button"
              [class]="botaoLeve"
              [disabled]="p.page <= 1"
              (click)="carregar(p.page - 1)"
            >
              Anterior
            </button>
            <button
              type="button"
              [class]="botaoLeve"
              [disabled]="p.page * p.size >= p.total"
              (click)="carregar(p.page + 1)"
            >
              Próxima
            </button>
          </div>
        </div>
      }
    </div>
  `,
})
export class AdminLogsComponent implements OnInit {
  private plataforma = inject(PlataformaService);
  protected readonly campo = CAMPO;
  protected readonly botaoLeve = BOTAO_LEVE;
  protected readonly tipos = PLATFORM_LOG_KINDS;
  protected readonly rotulo = PLATFORM_LOG_KIND_LABEL;
  protected readonly retencao = PLATFORM_LOG_RETENTION_DAYS;
  protected readonly tamanho = PLATFORM_PAGE_SIZE;
  protected readonly tom = TOM;
  protected readonly quando = quando;
  protected tipo: PlatformLogKind | '' = '';
  protected pagina = signal<PlatformPage<PlatformLogEntry> | null>(null);
  protected erro = signal<string | null>(null);

  ngOnInit(): void {
    void this.carregar(1);
  }

  /** Detalhes em uma linha: "method: GET · route: /stock/items". */
  protected detalhes(l: PlatformLogEntry): string {
    return Object.entries(l.details ?? {})
      .filter(([, v]) => v !== null && v !== undefined && v !== '')
      .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
      .join(' · ');
  }

  async carregar(page: number): Promise<void> {
    this.erro.set(null);
    try {
      this.pagina.set(await this.plataforma.logs({ kind: this.tipo || undefined, page }));
    } catch (err) {
      this.erro.set(this.plataforma.errorMessage(err, 'Não foi possível carregar os logs.'));
    }
  }
}
