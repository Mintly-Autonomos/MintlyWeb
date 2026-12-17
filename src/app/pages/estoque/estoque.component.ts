import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  STOCK_MOVE_KIND_LABEL,
  STOCK_UNIT_LABEL,
  StockMoveKind,
  StockUnit,
  daysUntilExpiry,
  displayUnitOf,
  formatStockQty,
  formatUnitCost,
} from 'mintly-lib';
import type { StockLot, StockMove } from 'mintly-lib';
import { IconComponent } from '../../shared/icon.component';
import { ModalComponent } from '../../shared/modal.component';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { ToastService } from '../../shared/toast.service';
import { formatBRL } from '../../shared/format';
import { normalizeDishName } from '../../shared/dish-match';
import { parseNumberBR } from '../../services/movimentacoes.service';
import { AuthService } from '../../services/auth.service';
import { EstoqueService, Insumo } from '../../services/estoque.service';

const INPUT =
  'h-10 rounded-xl border border-border bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-mint/40 focus:border-mint';

const NOVO_VAZIO = { nome: '', unidade: StockUnit.Gram as StockUnit, grupo: '', minimo: '' };

type TipoAjuste =
  | StockMoveKind.Loss
  | StockMoveKind.Expired
  | StockMoveKind.Consumption
  | StockMoveKind.Count;

/** Formata a data (sem hora) de um vencimento: "24/12/2026". */
export function fmtDia(d: string | Date | undefined | null): string {
  if (!d) return '—';
  const x = new Date(d);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(x.getUTCDate())}/${pad(x.getUTCMonth() + 1)}/${x.getUTCFullYear()}`;
}

/** "vence hoje", "vence em 2 dias", "venceu há 1 dia". */
export function textoVencimento(dias: number): string {
  if (dias === 0) return 'vence hoje';
  if (dias === 1) return 'vence amanhã';
  if (dias > 1) return `vence em ${dias} dias`;
  return dias === -1 ? 'venceu ontem' : `venceu há ${-dias} dias`;
}

/**
 * Insumos (fase 2, fatia 1): o que há na despensa, quanto custa (sempre com 2 casas, por kg / L / un), o que está
 * vencendo e o que está acabando. A compra é registrada em tela própria (`/estoque/compra`), que também é aberta
 * pelo botão "Compra de insumo" de Movimentações.
 */
@Component({
  selector: 'app-estoque',
  standalone: true,
  imports: [IconComponent, ModalComponent, EmptyStateComponent, RouterLink],
  templateUrl: './estoque.component.html',
})
export class EstoqueComponent implements OnInit {
  private svc = inject(EstoqueService);
  private toast = inject(ToastService);
  /** Perfil Operação lança compra e ajuste, mas não cadastra insumo (a API recusa). */
  protected podeCadastrar = inject(AuthService).podeMudarCadastros;

  protected readonly inputClass = INPUT;
  protected readonly fmtBRL = formatBRL;
  protected readonly fmtQtd = formatStockQty;
  protected readonly fmtCusto = formatUnitCost;
  protected readonly fmtDia = fmtDia;
  protected readonly textoVencimento = textoVencimento;
  protected readonly UNIDADES = [StockUnit.Gram, StockUnit.Milliliter, StockUnit.Unit];
  protected readonly UNIDADE_LABEL = STOCK_UNIT_LABEL;
  protected readonly KIND_LABEL = STOCK_MOVE_KIND_LABEL;
  protected readonly TIPOS_AJUSTE: TipoAjuste[] = [
    StockMoveKind.Loss,
    StockMoveKind.Expired,
    StockMoveKind.Consumption,
    StockMoveKind.Count,
  ];

  protected loading = this.svc.loading;
  protected carregado = this.svc.carregado;
  protected avisos = this.svc.avisos;

  protected busca = signal('');
  protected mostrarInativos = signal(false);

  protected insumos = computed(() =>
    [...this.svc.insumos()].sort(
      (a, b) => Number(b.ativo) - Number(a.ativo) || a.name.localeCompare(b.name, 'pt-BR'),
    ),
  );
  protected inativos = computed(() => this.insumos().filter((i) => !i.ativo).length);
  protected visiveis = computed(() => {
    const base = this.mostrarInativos() ? this.insumos() : this.insumos().filter((i) => i.ativo);
    const q = normalizeDishName(this.busca());
    if (!q) return base;
    return base.filter(
      (i) => normalizeDishName(i.name).includes(q) || normalizeDishName(i.group ?? '').includes(q),
    );
  });
  /** Valor parado na despensa (a custo). */
  protected valorEmEstoque = computed(() =>
    this.svc
      .insumos()
      .filter((i) => i.ativo)
      .reduce((s, i) => s + (i.qtyOnHand ?? 0) * (i.avgUnitCost ?? 0), 0),
  );
  protected valorVencido = computed(() => this.avisos().expired.reduce((s, a) => s + a.value, 0));
  protected valorVencendo = computed(() => this.avisos().expiring.reduce((s, a) => s + a.value, 0));
  private baixos = computed(() => new Set(this.avisos().lowStock.map((a) => a.stockItemId)));

  ngOnInit(): void {
    this.svc
      .refresh()
      .catch((err) =>
        this.toast.error(this.svc.errorMessage(err, 'Não foi possível carregar o estoque.')),
      );
  }

  abaixoDoMinimo(i: Insumo): boolean {
    return this.baixos().has(i.id);
  }

  /** "kg", "L" ou "un": unidade em que o dono digita quantidades. */
  unidadeLeitura(u: StockUnit | string): string {
    return displayUnitOf(u as StockUnit).unit;
  }

  // ── Novo insumo ──
  protected novoAberto = signal(false);
  protected novo = signal({ ...NOVO_VAZIO });
  protected salvandoNovo = signal(false);

  setNovo<K extends keyof typeof NOVO_VAZIO>(campo: K, valor: (typeof NOVO_VAZIO)[K]): void {
    this.novo.update((f) => ({ ...f, [campo]: valor }));
  }

  abrirNovo(): void {
    this.novo.set({ ...NOVO_VAZIO });
    this.novoAberto.set(true);
  }

  async salvarNovo(): Promise<void> {
    const f = this.novo();
    if (!f.nome.trim()) {
      this.toast.error('Informe o nome do insumo.');
      return;
    }
    const minimo = f.minimo.trim() ? parseNumberBR(f.minimo) : 0;
    if (!(minimo >= 0)) {
      this.toast.error('O estoque mínimo não pode ser negativo.');
      return;
    }
    this.salvandoNovo.set(true);
    try {
      await this.svc.criarInsumo({
        name: f.nome.trim(),
        unit: f.unidade,
        ...(f.grupo.trim() ? { group: f.grupo.trim() } : {}),
        minQty: minimo * displayUnitOf(f.unidade).factor,
      });
      this.novoAberto.set(false);
      this.toast.success(
        `${f.nome.trim()} cadastrado. Registre uma compra para dar entrada no estoque.`,
      );
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err, 'Não foi possível cadastrar o insumo.'));
    } finally {
      this.salvandoNovo.set(false);
    }
  }

  // ── Detalhe do insumo (lotes, histórico, mínimo e ajuste) ──
  protected aberto = signal<Insumo | null>(null);
  protected lotes = signal<StockLot[]>([]);
  protected historico = signal<StockMove[]>([]);
  protected carregandoDetalhe = signal(false);
  protected minimoEdit = signal('');
  protected ajuste = signal<{ tipo: TipoAjuste; qtd: string; lotId: string; obs: string }>({
    tipo: StockMoveKind.Loss,
    qtd: '',
    lotId: '',
    obs: '',
  });
  protected salvandoAjuste = signal(false);

  async abrir(i: Insumo): Promise<void> {
    this.aberto.set(i);
    this.minimoEdit.set(i.minQty ? this.paraLeitura(i.minQty, i.unit) : '');
    this.ajuste.set({ tipo: StockMoveKind.Loss, qtd: '', lotId: '', obs: '' });
    await this.carregarDetalhe(i.id);
  }

  private async carregarDetalhe(id: string): Promise<void> {
    this.carregandoDetalhe.set(true);
    try {
      const [lotes, historico] = await Promise.all([this.svc.lotes(id), this.svc.historico(id)]);
      this.lotes.set(lotes);
      this.historico.set(historico);
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err, 'Não foi possível carregar os lotes.'));
    } finally {
      this.carregandoDetalhe.set(false);
    }
  }

  /** Quantidade-base → texto na unidade de leitura ("1,5" para 1500 g). */
  private paraLeitura(qtdBase: number, u: StockUnit | string): string {
    const { factor } = displayUnitOf(u as StockUnit);
    return String(Math.round((qtdBase / factor) * 1000) / 1000).replace('.', ',');
  }

  diasPara(lote: StockLot): number | null {
    return lote.expiresAt ? daysUntilExpiry(lote.expiresAt) : null;
  }

  tomVencimento(dias: number | null): string {
    if (dias == null) return 'text-muted-foreground';
    if (dias < 0) return 'text-error';
    if (dias <= this.avisos().alertDays) return 'text-warning';
    return 'text-muted-foreground';
  }

  async salvarMinimo(): Promise<void> {
    const i = this.aberto();
    if (!i) return;
    const v = this.minimoEdit().trim() ? parseNumberBR(this.minimoEdit()) : 0;
    if (!(v >= 0)) {
      this.toast.error('O estoque mínimo não pode ser negativo.');
      return;
    }
    try {
      await this.svc.editarInsumo(i.id, { minQty: v * displayUnitOf(i.unit).factor });
      this.aberto.set(this.svc.insumos().find((x) => x.id === i.id) ?? i);
      this.toast.success('Estoque mínimo salvo.');
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err, 'Não foi possível salvar o mínimo.'));
    }
  }

  setAjuste<K extends 'tipo' | 'qtd' | 'lotId' | 'obs'>(campo: K, valor: string): void {
    this.ajuste.update((a) => ({ ...a, [campo]: valor }));
  }

  async salvarAjuste(): Promise<void> {
    const i = this.aberto();
    if (!i) return;
    const a = this.ajuste();
    const descartaLote = a.tipo === StockMoveKind.Expired && !!a.lotId;
    if (!a.qtd.trim() && !descartaLote) {
      this.toast.error(
        a.tipo === StockMoveKind.Count
          ? 'Informe quanto há no estoque agora.'
          : 'Informe quanto saiu.',
      );
      return;
    }
    const qtd = a.qtd.trim() ? parseNumberBR(a.qtd) : 0;
    if (!(qtd >= 0)) {
      this.toast.error('A quantidade não pode ser negativa.');
      return;
    }
    this.salvandoAjuste.set(true);
    try {
      await this.svc.ajustar({
        stockItemId: i.id,
        kind: a.tipo,
        qty: qtd * displayUnitOf(i.unit).factor,
        ...(descartaLote ? { lotId: a.lotId } : {}),
        ...(a.obs.trim() ? { note: a.obs.trim() } : {}),
      });
      this.toast.success('Ajuste lançado.');
      this.ajuste.set({ tipo: a.tipo, qtd: '', lotId: '', obs: '' });
      this.aberto.set(this.svc.insumos().find((x) => x.id === i.id) ?? i);
      await this.carregarDetalhe(i.id);
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err, 'Não foi possível lançar o ajuste.'));
    } finally {
      this.salvandoAjuste.set(false);
    }
  }

  async mudarSituacao(i: Insumo): Promise<void> {
    try {
      await this.svc.mudarSituacao(i.id, !i.ativo);
      this.toast.success(i.ativo ? `${i.name} inativado.` : `${i.name} reativado.`);
      this.aberto.set(null);
    } catch (err) {
      this.toast.error(this.svc.errorMessage(err));
    }
  }
}
