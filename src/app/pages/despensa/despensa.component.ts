import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatIncrease, formatStockQty, formatUnitCost, pantryCardText } from 'mintly-lib';
import type {
  AiInsightText,
  PantryBuyItem,
  PantryCard,
  PantryExpiryItem,
  PantryPriceItem,
  PantryReport,
  PantryWasteItem,
} from 'mintly-lib';
import { IconComponent } from '../../shared/icon.component';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { ToastService } from '../../shared/toast.service';
import { formatBRL } from '../../shared/format';
import { EstoqueService } from '../../services/estoque.service';
import { AiService } from '../../services/ai.service';
import { textoVencimento } from '../estoque/estoque.component';

/** Mês local `AAAA-MM`, deslocado `n` meses do atual. */
export function mesLocal(n = 0, hoje = new Date()): string {
  const d = new Date(hoje.getFullYear(), hoje.getMonth() + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** "dezembro de 2026". */
export function nomeMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  return `${MESES[m - 1]} de ${a}`;
}

/** Variação entre dois valores, em texto: "+12% sobre novembro", "igual a novembro", "" sem base. */
export function variacao(atual: number, anterior: number, mesAnterior: string): string {
  if (anterior <= 0) return atual > 0 ? `sem compras em ${nomeMes(mesAnterior).split(' ')[0]}` : '';
  const pct = Math.round(((atual - anterior) / anterior) * 100);
  const nome = nomeMes(mesAnterior).split(' ')[0];
  if (pct === 0) return `igual a ${nome}`;
  return `${pct > 0 ? '+' : ''}${pct}% sobre ${nome}`;
}

const CARD_META: Record<PantryCard['kind'], { icon: string; rotulo: string }> = {
  buyThisWeek: { icon: 'shopping_cart', rotulo: 'O que comprar esta semana' },
  useBeforeExpiry: { icon: 'schedule', rotulo: 'O que usar antes de vencer' },
  priceUp: { icon: 'trending_up', rotulo: 'Preço que subiu' },
  wasteMonth: { icon: 'delete_sweep', rotulo: 'Desperdício do mês' },
};

/**
 * Despensa (fase 2, parte 4): o painel do estoque. Indicadores do topo e 4 cards calculados na API; no plano
 * Premium a IA reescreve o texto dos cards (sem ela, fica o texto padrão da lib). Os avisos são sempre de hoje; o
 * mês escolhido vale para compras, CMV e desperdício.
 */
@Component({
  selector: 'app-despensa',
  standalone: true,
  imports: [IconComponent, EmptyStateComponent, RouterLink],
  templateUrl: './despensa.component.html',
})
export class DespensaComponent implements OnInit {
  private svc = inject(EstoqueService);
  private ai = inject(AiService);
  private toast = inject(ToastService);

  protected readonly fmtBRL = formatBRL;
  protected readonly fmtQtd = formatStockQty;
  protected readonly fmtCusto = formatUnitCost;
  protected readonly fmtAumento = formatIncrease;
  protected readonly textoVencimento = textoVencimento;
  protected readonly nomeMes = nomeMes;
  protected readonly META = CARD_META;

  protected readonly mesAtual = mesLocal(0);
  protected readonly meses = [0, -1, -2, -3, -4, -5].map((n) => mesLocal(n));
  protected mes = signal(this.mesAtual);
  protected dados = signal<PantryReport | null>(null);
  protected carregando = signal(true);
  protected textosIa = signal<AiInsightText[]>([]);
  private rodada = 0;

  protected ind = computed(() => this.dados()?.indicators ?? null);
  /** CMV real menos o teórico: o que saiu do estoque fora das vendas. */
  protected foraDasVendas = computed(() => {
    const i = this.ind();
    return i ? Math.max(0, Math.round((i.cmvReal - i.cmvTheoretical) * 100) / 100) : 0;
  });

  ngOnInit(): void {
    void this.carregar();
  }

  protected trocarMes(mes: string): void {
    this.mes.set(mes);
    void this.carregar();
  }

  private async carregar(): Promise<void> {
    const rodada = ++this.rodada;
    this.carregando.set(true);
    this.textosIa.set([]);
    const mes = this.mes() === this.mesAtual ? undefined : this.mes();
    try {
      const d = await this.svc.despensa(mes);
      if (rodada !== this.rodada) return;
      this.dados.set(d);
      if (!d.empty) {
        const textos = await this.ai.textosDespensa(mes, d.cards);
        if (rodada === this.rodada) this.textosIa.set(textos);
      }
    } catch (err) {
      if (rodada === this.rodada)
        this.toast.error(this.svc.errorMessage(err, 'Não foi possível carregar a Despensa.'));
    } finally {
      if (rodada === this.rodada) this.carregando.set(false);
    }
  }

  /** Texto do card: o da IA (mesma posição e tipo) ou o padrão. */
  protected texto(
    card: PantryCard,
    index: number,
  ): { title: string; description: string; ia: boolean } {
    const ia = this.textosIa().find((t) => t.index === index && t.kind === card.kind);
    if (ia) return { title: ia.title, description: ia.description, ia: true };
    return { ...pantryCardText(card, formatStockQty), ia: false };
  }

  /** O card está "tudo certo" (sem itens / sem desperdício)? */
  protected vazio(card: PantryCard): boolean {
    return card.kind === 'wasteMonth' ? card.value <= 0 : card.items.length === 0;
  }

  // Itens de cada card, já tipados para o template.
  protected compras(c: PantryCard): PantryBuyItem[] {
    return c.kind === 'buyThisWeek' ? c.items : [];
  }
  protected vencendo(c: PantryCard): PantryExpiryItem[] {
    return c.kind === 'useBeforeExpiry' ? c.items : [];
  }
  protected precos(c: PantryCard): PantryPriceItem[] {
    return c.kind === 'priceUp' ? c.items : [];
  }
  protected perdas(c: PantryCard): PantryWasteItem[] {
    return c.kind === 'wasteMonth' ? c.items : [];
  }

  protected diasRestantes(d: number | null): string {
    if (d === null) return 'abaixo do mínimo';
    if (d === 0) return 'acaba hoje';
    return `dura ${d} ${d === 1 ? 'dia' : 'dias'}`;
  }

  protected variacaoCompras(): string {
    const i = this.ind();
    if (!i) return '';
    const [a, m] = this.mes().split('-').map(Number);
    const anterior = `${m === 1 ? a - 1 : a}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}`;
    return variacao(i.purchasesMonth, i.purchasesPrevMonth, anterior);
  }
}
