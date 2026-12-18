import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PLATFORM_PAGE_SIZE } from 'mintly-lib';
import type { PlatformPage, PlatformRestaurantFilter, PlatformRestaurantRow } from 'mintly-lib';
import { PlataformaService } from '../../services/plataforma.service';
import { SITUACAO_TOM, assinaturaTexto, dia, planoLabel } from './admin-format';
import { BOTAO_LEVE, CAMPO } from './admin-ui';

type Filtro = NonNullable<PlatformRestaurantFilter['status']> | '';

/** Todos os restaurantes do Mintly: dono, e-mails, plano e situação da assinatura. */
@Component({
  selector: 'app-admin-restaurantes',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="space-y-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Restaurantes</h1>
        <p class="text-sm text-muted-foreground mt-1">
          Busque pelo nome do restaurante ou por qualquer e-mail de quem trabalha nele.
        </p>
      </div>
      <form (ngSubmit)="buscar(1)" class="flex flex-col sm:flex-row gap-2">
        <input
          name="busca"
          [(ngModel)]="busca"
          placeholder="Nome ou e-mail"
          [class]="campo + ' sm:max-w-sm'"
          data-testid="admin-busca"
        />
        <select
          name="filtro"
          [(ngModel)]="filtro"
          (ngModelChange)="buscar(1)"
          [class]="campo + ' sm:w-48'"
        >
          <option value="">Todos</option>
          <option value="active">Assinatura ativa</option>
          <option value="expired">Assinatura vencida</option>
          <option value="none">Nunca assinou</option>
          <option value="banned">Banidos</option>
        </select>
        <button type="submit" [class]="botaoLeve">Buscar</button>
      </form>

      @if (erro()) {
        <div role="alert" class="p-3 rounded-xl border bg-error/10 border-error/20 text-[13px]">
          {{ erro() }}
        </div>
      }

      @if (pagina(); as p) {
        <div class="m3-card overflow-x-auto">
          <table class="w-full text-sm" data-testid="admin-restaurantes">
            <thead class="text-left text-[12px] uppercase tracking-wide text-muted-foreground">
              <tr class="border-b border-border">
                <th class="px-4 py-3 font-medium">Restaurante</th>
                <th class="px-4 py-3 font-medium">Dono</th>
                <th class="px-4 py-3 font-medium">Plano</th>
                <th class="px-4 py-3 font-medium">Assinatura</th>
                <th class="px-4 py-3 font-medium">Cadastro</th>
              </tr>
            </thead>
            <tbody>
              @for (r of p.items; track r.id) {
                <tr class="border-b border-border/60 last:border-0 hover:bg-muted/40">
                  <td class="px-4 py-3">
                    <a
                      [routerLink]="['/admin/restaurantes', r.id]"
                      class="font-semibold hover:underline"
                      >{{ r.name }}</a
                    >
                    @if (r.ban) {
                      <span
                        class="ml-2 text-[11px] px-2 py-0.5 rounded-full bg-error/10 text-error font-semibold"
                        >Banido</span
                      >
                    }
                    @if (r.region) {
                      <div class="text-[12px] text-muted-foreground">
                        {{ r.region.city }}/{{ r.region.uf }}
                      </div>
                    }
                  </td>
                  <td class="px-4 py-3">
                    @if (r.owner) {
                      <div>{{ r.owner.name }}</div>
                      <div class="text-[12px] text-muted-foreground">{{ r.owner.email }}</div>
                    } @else {
                      <span class="text-muted-foreground">Sem dono ativo</span>
                    }
                    @if (r.emails.length > 1) {
                      <div class="text-[12px] text-muted-foreground">
                        +{{ r.emails.length - 1 }} e-mail(s)
                      </div>
                    }
                  </td>
                  <td class="px-4 py-3">{{ plano(r.tier) }}</td>
                  <td class="px-4 py-3">
                    <span
                      class="text-[12px] px-2 py-0.5 rounded-full font-medium"
                      [class]="tom[r.subscriptionStatus]"
                      >{{ assinatura(r) }}</span
                    >
                  </td>
                  <td class="px-4 py-3 tabular-nums">{{ dia(r.createdAt) }}</td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="5" class="px-4 py-8 text-center text-muted-foreground">
                    Nenhum restaurante encontrado.
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <div class="flex items-center justify-between text-sm text-muted-foreground">
          <span>{{ p.total }} restaurante(s)</span>
          <div class="flex gap-2">
            <button
              type="button"
              [class]="botaoLeve"
              [disabled]="p.page <= 1"
              (click)="buscar(p.page - 1)"
            >
              Anterior
            </button>
            <button
              type="button"
              [class]="botaoLeve"
              [disabled]="p.page * tamanho >= p.total"
              (click)="buscar(p.page + 1)"
            >
              Próxima
            </button>
          </div>
        </div>
      } @else if (!erro()) {
        <div class="text-sm text-muted-foreground">Carregando…</div>
      }
    </div>
  `,
})
export class AdminRestaurantesComponent implements OnInit {
  private plataforma = inject(PlataformaService);
  protected readonly campo = CAMPO;
  protected readonly botaoLeve = BOTAO_LEVE;
  protected readonly tamanho = PLATFORM_PAGE_SIZE;
  protected readonly tom = SITUACAO_TOM;
  protected readonly plano = planoLabel;
  protected readonly assinatura = assinaturaTexto;
  protected readonly dia = dia;
  protected busca = '';
  protected filtro: Filtro = '';
  protected pagina = signal<PlatformPage<PlatformRestaurantRow> | null>(null);
  protected erro = signal<string | null>(null);

  ngOnInit(): void {
    void this.buscar(1);
  }

  async buscar(page: number): Promise<void> {
    this.erro.set(null);
    try {
      this.pagina.set(
        await this.plataforma.restaurantes({
          search: this.busca,
          status: this.filtro || undefined,
          page,
        }),
      );
    } catch (err) {
      this.erro.set(
        this.plataforma.errorMessage(err, 'Não foi possível carregar os restaurantes.'),
      );
    }
  }
}
