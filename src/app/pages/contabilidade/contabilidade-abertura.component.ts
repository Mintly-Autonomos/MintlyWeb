import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import type { RestaurantOpeningView } from 'mintly-lib';
import { ACCOUNTING_OPENING_REASON_MAX } from 'mintly-lib';
import { ContabilidadeService } from '../../services/contabilidade.service';
import { localISOMonth } from '../../shared/format';
import { formatMoneyInput, moneyToInput } from '../../shared/money-input';
import { BOTAO, BOTAO_LEVE, CAMPO } from '../admin/admin-ui';
import { AberturaHistoricoComponent } from './abertura-historico.component';

const MESES_ANTES_MAX = 12;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Número do campo de dinheiro ("1.234,56" → 1234.56). */
const valorDoCampo = (v: string) => Number(v.replace(/\./g, '').replace(',', '.'));

/**
 * Abertura da empresa de um cliente, no painel do escritório: o escritório vinculado corrige o mês de abertura e o
 * faturamento dos meses antes do Mintly, sempre com um motivo. Cada correção fica no histórico (o dono vê o mesmo).
 */
@Component({
  selector: 'app-contabilidade-abertura',
  standalone: true,
  imports: [AberturaHistoricoComponent],
  template: `
    <div class="rounded-xl border border-border p-3 space-y-3" data-testid="abertura-escritorio">
      <div>
        <p class="text-[13px] font-semibold">Abertura da empresa (Simples Nacional)</p>
        <p class="text-[12px] text-muted-foreground">
          Usada no faturamento dos 12 primeiros meses (Resolução CGSN 140/2018, art. 22). Ao
          vincular, o mês do vínculo vira o mês de abertura; corrija com a data real e o faturamento
          de antes do Mintly. O dono vê o valor e o histórico, mas não edita.
        </p>
      </div>
      @if (carregando()) {
        <p class="text-[12.5px] text-muted-foreground">Carregando…</p>
      } @else if (abertura(); as a) {
        <label class="block max-w-[220px]">
          <span class="text-[12.5px] font-medium">Mês de abertura</span>
          <input
            type="month"
            [max]="mesAtual"
            [value]="inicio()"
            (input)="inicio.set(valor($event))"
            data-testid="abertura-inicio"
            [class]="campo + ' mt-1'"
          />
        </label>
        @if (linhas().length) {
          <ul class="space-y-2">
            @for (l of lista(); track $index; let i = $index) {
              <li class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
                <input
                  type="month"
                  [max]="mesAtual"
                  [value]="l.mes"
                  (input)="setLinha(i, 'mes', valor($event))"
                  [attr.aria-label]="'Mês ' + (i + 1) + ' antes do Mintly'"
                  [attr.data-testid]="'abertura-mes-' + i"
                  [class]="campo + (l.mesOk ? '' : ' border-error')"
                />
                <input
                  type="text"
                  inputmode="numeric"
                  placeholder="0,00"
                  [value]="l.valor"
                  (input)="setLinha(i, 'valor', valor($event))"
                  [attr.aria-label]="'Faturamento de ' + l.mes"
                  [attr.data-testid]="'abertura-valor-' + i"
                  [class]="campo + ' text-right tabular-nums' + (l.valorOk ? '' : ' border-error')"
                />
                <button
                  type="button"
                  [class]="botaoLeve"
                  (click)="remover(i)"
                  [attr.aria-label]="'Remover ' + l.mes"
                >
                  Remover
                </button>
              </li>
            }
          </ul>
        }
        <button
          type="button"
          [class]="botaoLeve"
          [disabled]="linhas().length >= mesesMax"
          (click)="adicionar()"
          data-testid="abertura-adicionar"
        >
          Adicionar mês antes do Mintly
        </button>
        <label class="block">
          <span class="text-[12.5px] font-medium">Motivo da correção</span>
          <textarea
            rows="2"
            [attr.maxlength]="motivoMax"
            [value]="motivo()"
            (input)="motivo.set(valor($event))"
            placeholder="Ex.: data do contrato social; faturamento conforme as notas de 2025."
            data-testid="abertura-motivo"
            class="mt-1 w-full px-3 py-2 rounded-xl border border-border bg-background text-sm outline-none focus:ring-2 focus:ring-mint/40"
          ></textarea>
        </label>
        @if (!valida()) {
          <p class="text-[12.5px] text-error" role="alert">
            Informe o mês de abertura e use meses até o atual, cada um uma vez só, com o faturamento
            em reais.
          </p>
        }
        @if (erro()) {
          <p class="text-[12.5px] text-error" role="alert">{{ erro() }}</p>
        }
        @if (salvo()) {
          <p class="text-[12.5px] text-mint" role="status">Abertura corrigida.</p>
        }
        <button
          type="button"
          [class]="botao"
          [disabled]="!podeSalvar() || salvando()"
          (click)="salvar()"
          data-testid="abertura-salvar"
        >
          Salvar correção
        </button>
        <app-abertura-historico [historico]="a.history" />
      } @else if (erro()) {
        <p class="text-[12.5px] text-error" role="alert">{{ erro() }}</p>
      }
    </div>
  `,
})
export class ContabilidadeAberturaComponent implements OnInit {
  readonly restaurantId = input.required<string>();
  private contabilidade = inject(ContabilidadeService);

  protected readonly campo = CAMPO;
  protected readonly botao = BOTAO;
  protected readonly botaoLeve = BOTAO_LEVE;
  protected readonly mesAtual = localISOMonth();
  protected readonly mesesMax = MESES_ANTES_MAX;
  protected readonly motivoMax = ACCOUNTING_OPENING_REASON_MAX;

  protected abertura = signal<RestaurantOpeningView | null>(null);
  protected carregando = signal(true);
  protected salvando = signal(false);
  protected salvo = signal(false);
  protected erro = signal<string | null>(null);
  protected inicio = signal('');
  protected linhas = signal<{ mes: string; valor: string }[]>([]);
  protected motivo = signal('');

  protected lista = computed(() =>
    this.linhas().map((l) => {
      const num = valorDoCampo(l.valor);
      return {
        ...l,
        num,
        mesOk: MES.test(l.mes) && l.mes <= this.mesAtual,
        valorOk: l.valor.trim() !== '' && Number.isFinite(num) && num >= 0,
      };
    }),
  );
  protected valida = computed(() => {
    const ls = this.lista();
    const inicio = this.inicio();
    return (
      MES.test(inicio) &&
      inicio <= this.mesAtual &&
      ls.every((l) => l.mesOk && l.valorOk) &&
      new Set(ls.map((l) => l.mes)).size === ls.length
    );
  });
  protected mudou = computed(() => {
    const a = this.abertura();
    if (!a) return false;
    const ls = this.lista();
    const salvos = a.revenueBeforeMintly;
    return (
      this.inicio() !== a.activityStart ||
      ls.length !== salvos.length ||
      ls.some((l, i) => l.mes !== salvos[i]?.month || l.num !== salvos[i]?.amount)
    );
  });
  protected podeSalvar = computed(
    () => this.valida() && this.mudou() && this.motivo().trim().length >= 3,
  );

  async ngOnInit(): Promise<void> {
    try {
      this.aplicar(await this.contabilidade.abertura(this.restaurantId()));
    } catch (err) {
      this.erro.set(
        this.contabilidade.errorMessage(err, 'Não foi possível carregar a abertura da empresa.'),
      );
    } finally {
      this.carregando.set(false);
    }
  }

  private aplicar(a: RestaurantOpeningView): void {
    this.abertura.set(a);
    this.inicio.set(a.activityStart);
    this.linhas.set(
      a.revenueBeforeMintly.map((m) => ({ mes: m.month, valor: moneyToInput(m.amount) })),
    );
  }

  protected valor(e: Event): string {
    return (e.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  protected setLinha(i: number, campo: 'mes' | 'valor', v: string): void {
    const valor = campo === 'valor' ? formatMoneyInput(v) : v;
    this.linhas.update((ls) => ls.map((l, k) => (k === i ? { ...l, [campo]: valor } : l)));
    this.salvo.set(false);
  }

  protected adicionar(): void {
    const ls = this.linhas();
    if (ls.length >= MESES_ANTES_MAX) return;
    // Sugere o mês antes do mais antigo da lista (ou o mês passado).
    const base = ls.length ? ls.map((l) => l.mes).sort()[0] : this.mesAtual;
    const [y, m] = base.split('-').map(Number);
    const anterior = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
    this.linhas.update((l) => [...l, { mes: anterior, valor: '' }]);
  }

  protected remover(i: number): void {
    this.linhas.update((ls) => ls.filter((_, k) => k !== i));
  }

  async salvar(): Promise<void> {
    if (!this.podeSalvar()) return;
    this.salvando.set(true);
    this.erro.set(null);
    this.salvo.set(false);
    try {
      const a = await this.contabilidade.salvarAbertura(this.restaurantId(), {
        activityStart: this.inicio(),
        revenueBeforeMintly: this.lista().map((l) => ({
          month: l.mes,
          amount: Math.round(l.num * 100) / 100,
        })),
        reason: this.motivo().trim(),
      });
      this.aplicar(a);
      this.motivo.set('');
      this.salvo.set(true);
    } catch (err) {
      this.erro.set(this.contabilidade.errorMessage(err, 'Não foi possível salvar a correção.'));
    } finally {
      this.salvando.set(false);
    }
  }
}
