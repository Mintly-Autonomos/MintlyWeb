import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PLATFORM_BAN_REASON_MAX, PLATFORM_BAN_REASON_MIN } from 'mintly-lib';
import type { PlatformMember, PlatformRestaurantDetail } from 'mintly-lib';
import { PlataformaService } from '../../services/plataforma.service';
import { ModalComponent } from '../../shared/modal.component';
import { ToastService } from '../../shared/toast.service';
import { SITUACAO_TOM, assinaturaTexto, planoLabel, quando } from './admin-format';
import { BOTAO, BOTAO_LEVE, BOTAO_PERIGO } from './admin-ui';

const PERFIL: Record<string, string> = { manager: 'Gerente', operations: 'Operação' };
const STATUS: Record<string, string> = {
  active: 'Ativo',
  invited: 'Convidado',
  inactive: 'Inativo',
  blocked: 'Bloqueado',
};

/** Um restaurante no painel: funcionários, histórico, banir/desbanir e trocar o dono. */
@Component({
  selector: 'app-admin-restaurante',
  standalone: true,
  imports: [FormsModule, RouterLink, ModalComponent],
  template: `
    <div class="space-y-5">
      <a routerLink="/admin/restaurantes" class="text-sm text-muted-foreground hover:underline"
        >← Restaurantes</a
      >
      @if (erro()) {
        <div role="alert" class="p-3 rounded-xl border bg-error/10 border-error/20 text-[13px]">
          {{ erro() }}
        </div>
      }
      @if (detalhe(); as d) {
        <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <h1 class="text-2xl font-bold tracking-tight">{{ d.restaurant.name }}</h1>
            <div class="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>Plano {{ plano(d.restaurant.tier) }}</span>
              <span
                class="text-[12px] px-2 py-0.5 rounded-full font-medium"
                [class]="tom[d.restaurant.subscriptionStatus]"
                >{{ assinatura(d.restaurant) }}</span
              >
              @if (d.restaurant.recurringStatus) {
                <span>Renovação automática: {{ renovacao(d.restaurant.recurringStatus) }}</span>
              }
              @if (d.restaurant.region) {
                <span>{{ d.restaurant.region.city }}/{{ d.restaurant.region.uf }}</span>
              }
            </div>
          </div>
          @if (d.restaurant.ban) {
            <button
              type="button"
              [class]="botaoLeve"
              [disabled]="salvando()"
              (click)="desbanir()"
              data-testid="admin-desbanir"
            >
              Desbanir
            </button>
          } @else {
            <button
              type="button"
              [class]="botaoPerigo"
              (click)="abrirBan()"
              data-testid="admin-banir"
            >
              Banir restaurante
            </button>
          }
        </div>

        @if (d.restaurant.ban; as ban) {
          <div class="p-4 rounded-xl border bg-error/10 border-error/20 text-sm space-y-1">
            <div class="font-semibold">Banido em {{ quando(ban.at) }} por {{ ban.byName }}</div>
            <div>Motivo: {{ ban.reason }}</div>
            <div class="text-[12.5px] text-muted-foreground">
              Ninguém do restaurante consegue entrar. Ao desbanir, o login volta; a renovação
              automática o dono reativa na tela de assinatura.
            </div>
          </div>
        }

        <section class="m3-card overflow-x-auto">
          <h2 class="px-4 pt-4 font-semibold">Pessoas</h2>
          <table class="w-full text-sm mt-2">
            <thead class="text-left text-[12px] uppercase tracking-wide text-muted-foreground">
              <tr class="border-b border-border">
                <th class="px-4 py-2 font-medium">Nome</th>
                <th class="px-4 py-2 font-medium">E-mail</th>
                <th class="px-4 py-2 font-medium">Papel</th>
                <th class="px-4 py-2 font-medium">Situação</th>
                <th class="px-4 py-2 font-medium">Último acesso</th>
                <th class="px-4 py-2"></th>
              </tr>
            </thead>
            <tbody>
              @for (m of d.members; track m.id) {
                <tr class="border-b border-border/60 last:border-0">
                  <td class="px-4 py-2.5 font-medium">{{ m.name || '—' }}</td>
                  <td class="px-4 py-2.5">{{ m.email }}</td>
                  <td class="px-4 py-2.5">{{ papel(m) }}</td>
                  <td class="px-4 py-2.5">{{ status(m.status) }}</td>
                  <td class="px-4 py-2.5 tabular-nums">{{ quando(m.lastAccessAt) }}</td>
                  <td class="px-4 py-2.5 text-right">
                    @if (m.role !== 'owner' && m.status === 'active') {
                      <button
                        type="button"
                        [class]="botaoLeve"
                        (click)="novoDono.set(m)"
                        data-testid="admin-tornar-dono"
                      >
                        Tornar dono
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </section>

        <section class="m3-card p-4">
          <h2 class="font-semibold">Histórico</h2>
          <ol class="mt-3 space-y-3" data-testid="admin-historico">
            @for (h of d.history; track $index) {
              <li class="flex gap-3 text-sm">
                <span class="tabular-nums text-muted-foreground shrink-0 w-36">{{
                  quando(h.at)
                }}</span>
                <span
                  >{{ h.text }}
                  @if (h.actorName) {
                    <span class="text-muted-foreground"> · {{ h.actorName }}</span>
                  }
                </span>
              </li>
            }
          </ol>
        </section>
      } @else if (!erro()) {
        <div class="text-sm text-muted-foreground">Carregando…</div>
      }
    </div>

    @if (banAberto()) {
      <app-modal
        title="Banir restaurante"
        subtitle="Ninguém do restaurante consegue mais entrar, quem está usando sai na hora e a renovação automática é cancelada."
        [dirty]="motivo.trim().length > 0"
        (closed)="banAberto.set(false)"
      >
        <label class="block space-y-1">
          <span class="text-[13px] font-medium">Motivo (fica no histórico)</span>
          <textarea
            name="motivo"
            [(ngModel)]="motivo"
            rows="3"
            [attr.maxlength]="motivoMax"
            class="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
            data-testid="admin-motivo"
          ></textarea>
        </label>
        <div slot="footer" class="flex justify-end gap-2">
          <button type="button" [class]="botaoLeve" (click)="banAberto.set(false)">Cancelar</button>
          <button
            type="button"
            [class]="botaoPerigo"
            [disabled]="salvando() || motivo.trim().length < motivoMin"
            (click)="banir()"
          >
            Banir
          </button>
        </div>
      </app-modal>
    }

    @if (novoDono(); as m) {
      <app-modal title="Trocar o dono" (closed)="novoDono.set(null)">
        <p class="text-sm">
          <strong>{{ m.name }}</strong> ({{ m.email }}) vira dono de
          <strong>{{ detalhe()?.restaurant?.name }}</strong
          >. O dono atual passa a Gerente. Os dois precisam entrar de novo.
        </p>
        <div slot="footer" class="flex justify-end gap-2">
          <button type="button" [class]="botaoLeve" (click)="novoDono.set(null)">Cancelar</button>
          <button type="button" [class]="botao" [disabled]="salvando()" (click)="trocarDono(m)">
            Trocar o dono
          </button>
        </div>
      </app-modal>
    }
  `,
})
export class AdminRestauranteComponent implements OnInit {
  private plataforma = inject(PlataformaService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private readonly id = (): string => this.route.snapshot.paramMap.get('id') ?? '';

  protected readonly botao = BOTAO;
  protected readonly botaoLeve = BOTAO_LEVE;
  protected readonly botaoPerigo = BOTAO_PERIGO;
  protected readonly tom = SITUACAO_TOM;
  protected readonly plano = planoLabel;
  protected readonly assinatura = assinaturaTexto;
  protected readonly quando = quando;
  protected readonly motivoMin = PLATFORM_BAN_REASON_MIN;
  protected readonly motivoMax = PLATFORM_BAN_REASON_MAX;

  protected detalhe = signal<PlatformRestaurantDetail | null>(null);
  protected erro = signal<string | null>(null);
  protected salvando = signal(false);
  protected banAberto = signal(false);
  protected novoDono = signal<PlatformMember | null>(null);
  protected motivo = '';

  ngOnInit(): void {
    void this.carregar();
  }

  protected papel(m: PlatformMember): string {
    return m.role === 'owner' ? 'Dono' : (PERFIL[m.profile ?? 'manager'] ?? 'Funcionário');
  }

  protected status(s: string): string {
    return STATUS[s] ?? s;
  }

  protected renovacao(s: string): string {
    return s === 'authorized' ? 'ligada' : s === 'cancelled' ? 'cancelada' : s;
  }

  async carregar(): Promise<void> {
    try {
      this.detalhe.set(await this.plataforma.restaurante(this.id()));
    } catch (err) {
      this.erro.set(this.plataforma.errorMessage(err, 'Não foi possível abrir o restaurante.'));
    }
  }

  protected abrirBan(): void {
    this.motivo = '';
    this.banAberto.set(true);
  }

  async banir(): Promise<void> {
    this.salvando.set(true);
    try {
      const r = await this.plataforma.banir(this.id(), this.motivo.trim());
      this.banAberto.set(false);
      if (r.renewalCancelled) this.toast.success('Restaurante banido.');
      else
        this.toast.error(
          `Restaurante banido, mas a renovação não foi cancelada no Mercado Pago: ${r.renewalError ?? 'erro desconhecido'}. Cancele por lá.`,
        );
      await this.carregar();
    } catch (err) {
      this.toast.error(this.plataforma.errorMessage(err, 'Não foi possível banir agora.'));
    } finally {
      this.salvando.set(false);
    }
  }

  async desbanir(): Promise<void> {
    this.salvando.set(true);
    try {
      await this.plataforma.desbanir(this.id());
      this.toast.success('Banimento retirado. O restaurante já consegue entrar.');
      await this.carregar();
    } catch (err) {
      this.toast.error(this.plataforma.errorMessage(err, 'Não foi possível desbanir agora.'));
    } finally {
      this.salvando.set(false);
    }
  }

  async trocarDono(m: PlatformMember): Promise<void> {
    this.salvando.set(true);
    try {
      this.detalhe.set(await this.plataforma.trocarDono(this.id(), m.id));
      this.novoDono.set(null);
      this.toast.success(`${m.name} agora é o dono.`);
    } catch (err) {
      this.toast.error(this.plataforma.errorMessage(err, 'Não foi possível trocar o dono.'));
    } finally {
      this.salvando.set(false);
    }
  }
}
