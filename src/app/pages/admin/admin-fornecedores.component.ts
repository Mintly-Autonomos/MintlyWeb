import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BRAZIL_UFS } from 'mintly-lib';
import type { PartnerSupplierRow } from 'mintly-lib';
import { PlataformaService } from '../../services/plataforma.service';
import { ToastService } from '../../shared/toast.service';
import { BOTAO, BOTAO_LEVE, CAMPO } from './admin-ui';

interface Form {
  name: string;
  uf: string;
  city: string;
  note: string;
}

const vazio = (): Form => ({ name: '', uf: '', city: '', note: '' });

/**
 * Fornecedores parceiros: aparecem com o selo "recomendado pelo Mintly" nas compras inteligentes
 * dos restaurantes da mesma cidade (ou de todo o estado, sem cidade; ou do Brasil todo, sem UF).
 */
@Component({
  selector: 'app-admin-fornecedores',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="space-y-5">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Fornecedores parceiros</h1>
        <p class="text-sm text-muted-foreground mt-1">
          Ganham o selo "recomendado pelo Mintly" nas compras inteligentes. Sem cidade, valem para o
          estado todo; sem UF, para o Brasil todo.
        </p>
      </div>

      <form (ngSubmit)="salvar()" class="m3-card p-4 space-y-3" data-testid="admin-parceiro">
        <h2 class="font-semibold">{{ editando() ? 'Editar fornecedor' : 'Novo fornecedor' }}</h2>
        <div class="grid grid-cols-1 sm:grid-cols-[2fr_100px_1.5fr] gap-3">
          <label class="block space-y-1">
            <span class="text-[13px] font-medium">Nome</span>
            <input name="nome" [(ngModel)]="form.name" maxlength="80" [class]="campo" />
          </label>
          <label class="block space-y-1">
            <span class="text-[13px] font-medium">UF</span>
            <select name="uf" [(ngModel)]="form.uf" [class]="campo">
              <option value="">Brasil</option>
              @for (u of ufs; track u) {
                <option [value]="u">{{ u }}</option>
              }
            </select>
          </label>
          <label class="block space-y-1">
            <span class="text-[13px] font-medium">Cidade</span>
            <input
              name="cidade"
              [(ngModel)]="form.city"
              maxlength="60"
              [disabled]="!form.uf"
              [placeholder]="form.uf ? 'Todas do estado' : 'Escolha a UF'"
              [class]="campo"
            />
          </label>
        </div>
        <label class="block space-y-1">
          <span class="text-[13px] font-medium">Observação (aparece para o restaurante)</span>
          <input name="obs" [(ngModel)]="form.note" maxlength="200" [class]="campo" />
        </label>
        <div class="flex justify-end gap-2">
          @if (editando()) {
            <button type="button" [class]="botaoLeve" (click)="cancelar()">Cancelar</button>
          }
          <button
            type="submit"
            [class]="botao"
            [disabled]="salvando() || form.name.trim().length < 2"
          >
            {{ editando() ? 'Salvar' : 'Cadastrar' }}
          </button>
        </div>
      </form>

      <div class="m3-card divide-y divide-border/60" data-testid="admin-parceiros">
        @for (p of lista(); track p._id) {
          <div class="p-3 flex flex-col sm:flex-row sm:items-center gap-2 justify-between text-sm">
            <div class="min-w-0" [class.opacity-60]="!p.active">
              <div class="font-semibold">
                {{ p.name }}
                @if (!p.active) {
                  <span class="text-[11px] font-medium text-muted-foreground">(desativado)</span>
                }
              </div>
              <div class="text-[12.5px] text-muted-foreground">
                {{ regiao(p) }}
                @if (p.note) {
                  · {{ p.note }}
                }
              </div>
            </div>
            <div class="flex gap-2 shrink-0">
              <button type="button" [class]="botaoLeve" (click)="editar(p)">Editar</button>
              <button
                type="button"
                [class]="botaoLeve"
                [disabled]="salvando()"
                (click)="alternar(p)"
              >
                {{ p.active ? 'Desativar' : 'Reativar' }}
              </button>
            </div>
          </div>
        } @empty {
          <p class="p-6 text-center text-sm text-muted-foreground">
            Nenhum fornecedor parceiro ainda.
          </p>
        }
      </div>
    </div>
  `,
})
export class AdminFornecedoresComponent implements OnInit {
  private plataforma = inject(PlataformaService);
  private toast = inject(ToastService);
  protected readonly campo = CAMPO;
  protected readonly botao = BOTAO;
  protected readonly botaoLeve = BOTAO_LEVE;
  protected readonly ufs = BRAZIL_UFS;
  protected form: Form = vazio();
  protected lista = signal<PartnerSupplierRow[]>([]);
  protected editando = signal<PartnerSupplierRow | null>(null);
  protected salvando = signal(false);

  ngOnInit(): void {
    void this.carregar();
  }

  protected regiao(p: PartnerSupplierRow): string {
    if (!p.uf) return 'Brasil todo';
    return p.city ? `${p.city}/${p.uf}` : `Todo o estado de ${p.uf}`;
  }

  async carregar(): Promise<void> {
    try {
      this.lista.set(await this.plataforma.parceiros());
    } catch (err) {
      this.toast.error(
        this.plataforma.errorMessage(err, 'Não foi possível carregar os fornecedores.'),
      );
    }
  }

  protected editar(p: PartnerSupplierRow): void {
    this.editando.set(p);
    this.form = { name: p.name, uf: p.uf ?? '', city: p.city ?? '', note: p.note ?? '' };
  }

  protected cancelar(): void {
    this.editando.set(null);
    this.form = vazio();
  }

  async salvar(): Promise<void> {
    const f = this.form;
    const atual = this.editando();
    this.salvando.set(true);
    try {
      if (atual) {
        await this.plataforma.editarParceiro(atual._id, {
          name: f.name.trim(),
          uf: f.uf || null,
          city: f.uf && f.city.trim() ? f.city.trim() : null,
          note: f.note.trim() || null,
        });
        this.toast.success('Fornecedor atualizado.');
      } else {
        await this.plataforma.criarParceiro({
          name: f.name.trim(),
          ...(f.uf ? { uf: f.uf } : {}),
          ...(f.uf && f.city.trim() ? { city: f.city.trim() } : {}),
          ...(f.note.trim() ? { note: f.note.trim() } : {}),
        });
        this.toast.success('Fornecedor cadastrado.');
      }
      this.cancelar();
      await this.carregar();
    } catch (err) {
      this.toast.error(this.plataforma.errorMessage(err, 'Não foi possível salvar o fornecedor.'));
    } finally {
      this.salvando.set(false);
    }
  }

  async alternar(p: PartnerSupplierRow): Promise<void> {
    this.salvando.set(true);
    try {
      await this.plataforma.editarParceiro(p._id, { active: !p.active });
      await this.carregar();
    } catch (err) {
      this.toast.error(this.plataforma.errorMessage(err, 'Não foi possível alterar o fornecedor.'));
    } finally {
      this.salvando.set(false);
    }
  }
}
