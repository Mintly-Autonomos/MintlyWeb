import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { OPERATION_ROLE_LABEL, OPERATION_ROLES } from 'mintly-lib';
import type {
  OperationAccessPublic,
  OperationAccessWithPin,
  OperationRole,
  RestaurantOperationView,
} from 'mintly-lib';
import { ContaPedidosService } from '../../services/conta-pedidos.service';
import { ContasService } from '../../services/contas.service';
import { CategoriasService } from '../../services/categorias.service';
import { apiErrorMessage } from '../../shared/api-error-message';
import { fmtDateTime } from '../../shared/format';

/**
 * Minha conta → Restaurante → Aparelhos de pedidos (fase 2, parte 8a). O dono cria um acesso por aparelho (mesa,
 * garçom, cozinha, caixa), vê o PIN só na hora, troca o PIN ou desconecta. E escolhe a conta e a categoria em que
 * os pedidos pagos entram como venda.
 */
@Component({
  selector: 'app-conta-pedidos',
  // Bloco: o host inline ignora o espaçamento entre as caixas de Minha conta (space-y).
  host: { class: 'block' },
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="rounded-2xl border border-border p-4 space-y-4" data-testid="secao-pedidos">
      <div>
        <h4 class="text-[14px] font-bold">Aparelhos de pedidos</h4>
        <p class="text-[13px] text-muted-foreground">
          Tablets e celulares da mesa, do garçom, da cozinha e do caixa. Cada aparelho entra em
          <strong class="font-mono">{{ enderecoEntrada }}</strong> com o código do restaurante e o
          próprio PIN. Ele não vê os relatórios nem as contas: só o cardápio e os pedidos.
        </p>
      </div>

      @if (erro()) {
        <p class="text-[12.5px] text-error" role="alert">{{ erro() }}</p>
      }

      @if (pinNovo(); as n) {
        <div
          class="rounded-xl border border-mint bg-mint-soft/60 p-3 space-y-1"
          role="status"
          data-testid="pin-novo"
        >
          <p class="text-[13px]">
            PIN de <strong>{{ n.access.name }}</strong> ({{ papel(n.access.role) }}):
          </p>
          <p
            class="text-[28px] font-bold font-mono tracking-[0.3em] tabular-nums"
            data-testid="pin-valor"
          >
            {{ n.pin }}
          </p>
          <p class="text-[12.5px] text-muted-foreground">
            Anote agora: o PIN não aparece de novo. Se perder, gere outro.
          </p>
          <button
            type="button"
            (click)="pinNovo.set(null)"
            class="h-9 px-4 rounded-full text-sm font-semibold bg-mint text-primary-foreground cursor-pointer"
            data-testid="pin-ok"
          >
            Já anotei
          </button>
        </div>
      }

      @if (view(); as v) {
        <p class="text-[13px]">
          Código do restaurante:
          <strong class="font-mono" data-testid="pedidos-codigo">{{ v.code }}</strong>
        </p>

        @if (v.accesses.length) {
          <ul class="divide-y divide-border" data-testid="lista-aparelhos">
            @for (a of v.accesses; track a.id) {
              <li class="py-2 flex flex-wrap items-center justify-between gap-2">
                <div class="text-[13px]">
                  <strong>{{ a.name }}</strong>
                  <span class="text-muted-foreground">
                    · {{ papel(a.role) }}
                    @if (a.table) {
                      · mesa {{ a.table }}
                    }
                  </span>
                  <span class="block text-[12px] text-muted-foreground">
                    {{
                      a.lastSeenAt
                        ? 'Usado por último em ' + quando(a.lastSeenAt)
                        : 'Ainda não entrou'
                    }}
                  </span>
                </div>
                @if (confirmando() === a.id) {
                  <div class="flex gap-2">
                    <button
                      type="button"
                      (click)="desconectar(a)"
                      [disabled]="ocupado()"
                      class="h-9 px-4 rounded-full text-sm font-semibold bg-error text-white cursor-pointer disabled:opacity-50"
                      [attr.data-testid]="'confirmar-desconectar-' + a.id"
                    >
                      Confirmar: desconectar
                    </button>
                    <button
                      type="button"
                      (click)="confirmando.set(null)"
                      class="h-9 px-3 rounded-full text-sm text-muted-foreground hover:bg-muted cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                } @else {
                  <div class="flex gap-2">
                    <button
                      type="button"
                      (click)="novoPin(a)"
                      [disabled]="ocupado()"
                      class="h-9 px-4 rounded-full text-sm font-medium border border-border hover:bg-muted cursor-pointer disabled:opacity-50"
                      [attr.data-testid]="'novo-pin-' + a.id"
                    >
                      Novo PIN
                    </button>
                    <button
                      type="button"
                      (click)="confirmando.set(a.id)"
                      class="h-9 px-4 rounded-full text-sm font-medium border border-border hover:bg-muted cursor-pointer"
                      [attr.data-testid]="'desconectar-' + a.id"
                    >
                      Desconectar
                    </button>
                  </div>
                }
              </li>
            }
          </ul>
        } @else {
          <p class="text-[13px] text-muted-foreground" data-testid="sem-aparelhos">
            Nenhum aparelho ainda.
          </p>
        }

        <form
          (ngSubmit)="criar()"
          class="flex flex-wrap items-end gap-2"
          data-testid="form-aparelho"
        >
          <label class="block">
            <span class="block text-[12px] text-muted-foreground mb-1">Aparelho de</span>
            <select
              name="papel"
              [(ngModel)]="novoPapel"
              class="h-10 px-3 rounded-xl border border-border bg-background text-sm"
              data-testid="campo-papel"
            >
              @for (r of papeis; track r) {
                <option [value]="r">{{ papel(r) }}</option>
              }
            </select>
          </label>
          <label class="block flex-1 min-w-44">
            <span class="block text-[12px] text-muted-foreground mb-1">Nome</span>
            <input
              name="nome"
              [(ngModel)]="novoNome"
              maxlength="40"
              placeholder="Ex.: Tablet da mesa 4, Ana, Cozinha"
              class="h-10 w-full px-3 rounded-xl border border-border bg-background text-sm"
              data-testid="campo-nome-aparelho"
            />
          </label>
          @if (novoPapel === 'table') {
            <label class="block w-24">
              <span class="block text-[12px] text-muted-foreground mb-1">Mesa</span>
              <input
                name="mesa"
                [(ngModel)]="novaMesa"
                maxlength="20"
                class="h-10 w-full px-3 rounded-xl border border-border bg-background text-sm"
                data-testid="campo-mesa"
              />
            </label>
          }
          <button
            type="submit"
            [disabled]="ocupado()"
            class="h-10 px-5 rounded-full text-sm font-semibold bg-mint text-primary-foreground hover:brightness-95 cursor-pointer disabled:opacity-50"
            data-testid="criar-aparelho"
          >
            Criar aparelho
          </button>
        </form>

        <div class="rounded-xl bg-muted/50 p-3 space-y-2" data-testid="config-vendas">
          <p class="text-[13px] font-semibold">Vendas dos pedidos</p>
          <p class="text-[12.5px] text-muted-foreground">
            Quando o caixa marca um pedido como pago, ele vira uma venda nas Movimentações, com os
            pratos. Escolha a conta que recebe e a categoria.
            @if (!v.settings) {
              <strong class="text-foreground"
                >Sem isso, o caixa não consegue marcar pedidos como pagos.</strong
              >
            }
          </p>
          <div class="flex flex-wrap items-end gap-2">
            <label class="block">
              <span class="block text-[12px] text-muted-foreground mb-1">Conta</span>
              <select
                name="conta"
                [(ngModel)]="contaId"
                class="h-10 px-3 rounded-xl border border-border bg-background text-sm min-w-40"
                data-testid="campo-conta"
              >
                <option value="">Escolha…</option>
                @for (c of contas(); track c.id) {
                  <option [value]="c.id">{{ c.name }}</option>
                }
              </select>
            </label>
            <label class="block">
              <span class="block text-[12px] text-muted-foreground mb-1">Categoria</span>
              <select
                name="categoria"
                [(ngModel)]="categoriaId"
                class="h-10 px-3 rounded-xl border border-border bg-background text-sm min-w-40"
                data-testid="campo-categoria"
              >
                <option value="">Escolha…</option>
                @for (c of categorias(); track c.id) {
                  <option [value]="c.id">{{ c.name }}</option>
                }
              </select>
            </label>
            <button
              type="button"
              (click)="salvarConfig()"
              [disabled]="ocupado() || !contaId || !categoriaId"
              class="h-10 px-5 rounded-full text-sm font-semibold bg-mint text-primary-foreground hover:brightness-95 cursor-pointer disabled:opacity-50"
              data-testid="salvar-config"
            >
              Salvar
            </button>
          </div>
          @if (configSalva()) {
            <p class="text-[12.5px] text-success" role="status">Salvo.</p>
          }
        </div>
      } @else if (!erro()) {
        <p class="text-[13px] text-muted-foreground">Carregando…</p>
      }
    </section>
  `,
})
export class ContaPedidosComponent implements OnInit {
  private svc = inject(ContaPedidosService);
  private contasSvc = inject(ContasService);
  private categoriasSvc = inject(CategoriasService);

  protected readonly papeis = OPERATION_ROLES;
  protected readonly enderecoEntrada = `${location.host}/pedidos/entrar`;

  protected view = signal<RestaurantOperationView | null>(null);
  protected erro = signal<string | null>(null);
  protected ocupado = signal(false);
  protected confirmando = signal<string | null>(null);
  protected pinNovo = signal<OperationAccessWithPin | null>(null);
  protected configSalva = signal(false);

  protected novoPapel: OperationRole = 'table';
  protected novoNome = '';
  protected novaMesa = '';
  protected contaId = '';
  protected categoriaId = '';

  protected contas = computed(() => this.contasSvc.accounts().filter((a) => a.active));
  protected categorias = computed(() =>
    this.categoriasSvc.categories().filter((c) => c.type === 'income' && c.active && !c.system),
  );

  ngOnInit(): void {
    this.svc.ver().then(
      (v) => this.mostrar(v),
      (err) =>
        this.erro.set(apiErrorMessage(err, 'Não foi possível carregar os aparelhos de pedidos.')),
    );
    if (!this.contasSvc.accounts().length) void this.contasSvc.refresh().catch(() => undefined);
    if (!this.categoriasSvc.categories().length)
      void this.categoriasSvc.refresh().catch(() => undefined);
  }

  private mostrar(v: RestaurantOperationView): void {
    this.view.set(v);
    this.contaId = v.settings?.accountId ?? '';
    this.categoriaId = v.settings?.categoryId ?? '';
  }

  protected papel(r: OperationRole): string {
    return OPERATION_ROLE_LABEL[r];
  }

  protected quando(d: string | Date): string {
    return fmtDateTime(d instanceof Date ? d.toISOString() : String(d));
  }

  private async agir(fn: () => Promise<void>): Promise<boolean> {
    this.erro.set(null);
    this.ocupado.set(true);
    try {
      await fn();
      return true;
    } catch (err) {
      this.erro.set(apiErrorMessage(err, 'Não foi possível concluir. Tente de novo.'));
      return false;
    } finally {
      this.ocupado.set(false);
    }
  }

  async criar(): Promise<void> {
    if (!this.novoNome.trim()) {
      this.erro.set('Dê um nome ao aparelho (ex.: Tablet da mesa 4).');
      return;
    }
    if (this.novoPapel === 'table' && !this.novaMesa.trim()) {
      this.erro.set('Informe a mesa deste aparelho.');
      return;
    }
    const ok = await this.agir(async () => {
      const r = await this.svc.criar({
        role: this.novoPapel,
        name: this.novoNome,
        table: this.novaMesa,
      });
      this.pinNovo.set(r);
      this.mostrar(await this.svc.ver());
    });
    if (ok) {
      this.novoNome = '';
      this.novaMesa = '';
    }
  }

  async novoPin(a: OperationAccessPublic): Promise<void> {
    await this.agir(async () => this.pinNovo.set(await this.svc.novoPin(a.id)));
  }

  async desconectar(a: OperationAccessPublic): Promise<void> {
    await this.agir(async () => this.mostrar(await this.svc.desconectar(a.id)));
    this.confirmando.set(null);
    if (this.pinNovo()?.access.id === a.id) this.pinNovo.set(null);
  }

  async salvarConfig(): Promise<void> {
    this.configSalva.set(false);
    if (
      await this.agir(async () =>
        this.mostrar(await this.svc.salvarConfiguracao(this.contaId, this.categoriaId)),
      )
    ) {
      this.configSalva.set(true);
    }
  }
}
