import { Component, OnInit, signal, computed, inject } from '@angular/core';
import { quandoTexto } from '../../shared/quando';
import { Router, RouterLink } from '@angular/router';
import type { AiInsightText, HealthCapReason } from 'mintly-lib';
import { AiService, textoDaIa } from '../../services/ai.service';
import { NotificationsService } from '../../services/notifications.service';
import { DashboardService, OverviewInsight } from '../../services/dashboard.service';
import { IconComponent } from '../../shared/icon.component';
import { ChipComponent } from '../../shared/chip.component';
import { HintComponent } from '../../shared/hint.component';
import { ButtonComponent } from '../../shared/button.component';
import { ModalComponent } from '../../shared/modal.component';
import { StatCardComponent } from '../../shared/stat-card.component';
import { ChartCardComponent } from '../../shared/chart-card.component';
import { InsightCardComponent, InsightSeverity } from '../../shared/insight-card.component';
import { SectionHeaderComponent } from '../../shared/section-header.component';
import { BulletComponent } from '../../shared/bullet.component';
import type { WaterfallRow } from '../../shared/waterfall-chart.component';
import { ProfitBridgeComponent } from '../../shared/profit-bridge.component';
import { AreaChartComponent, AreaSeries } from '../../shared/area-chart.component';
import { ToastService } from '../../shared/toast.service';
import { CMV_HINT, PRIME_COST_HINT, METRIC_HINTS } from '../../shared/metric-hints';
import { SeriePeriodoComponent } from '../../shared/serie-periodo.component';
import { comparisonNote, partialMonthLabel, statDelta } from '../../shared/stat-delta';
import {
  formatBRL,
  fmtMonthLong,
  fmtMonthShort,
  formatCompact,
  localISODate,
} from '../../shared/format';
import { MONTH_OPTS, MonthOpt, defaultMonthOpt, monthStr } from '../../shared/month-select';
import { EstouDevendoComponent } from './estou-devendo.component';
import { ResumoEstoqueComponent } from '../../shared/resumo-estoque.component';
import { BarChartComponent, BarSeries } from '../../shared/bar-chart.component';

const pctFmt = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

const SCORE_META: Record<
  'risk' | 'attention' | 'healthy' | 'noData',
  { color: string; label: string }
> = {
  risk: { color: 'var(--error)', label: 'Em risco' },
  attention: { color: 'var(--warning)', label: 'Atenção' },
  healthy: { color: 'var(--success)', label: 'Saudável' },
  noData: { color: 'var(--muted-foreground)', label: 'Sem dados' },
};

/** Mesmas faixas do score geral (API: abaixo de 40 risco, abaixo de 70 atenção). */
function pillarColor(score: number | null): string {
  if (score === null) return SCORE_META.noData.color;
  if (score < 40) return SCORE_META.risk.color;
  if (score < 70) return SCORE_META.attention.color;
  return SCORE_META.healthy.color;
}

const PILLAR_LABEL: Record<string, string> = {
  netMargin: 'Margem líquida',
  runway: 'Fôlego de caixa',
  primeCost: 'Custo primário',
  revenueTrend: 'Tendência de vendas',
  debts: 'Dívidas e vencidos',
};

/** `mesPassado`: o score é do mês já fechado, e o caixa daquela época não existe (fôlego fica sem nota). */
function pillarDetail(key: string, value: number | null, mesPassado = false): string {
  if (value === null)
    return (key === 'runway' || key === 'debts') && mesPassado
      ? 'só calculado para o mês atual'
      : 'sem dado suficiente';
  switch (key) {
    case 'netMargin':
      return `${pctFmt(value * 100)} de margem`;
    case 'primeCost':
      return `${pctFmt(value * 100)} da receita`;
    case 'runway':
      return `~${Math.round(value)} dias de caixa`;
    case 'revenueTrend':
      return `${value >= 0 ? '+' : ''}${pctFmt(value * 100)} vs. média`;
    case 'debts':
      return value <= 0
        ? 'nada vencido'
        : `vencido = ${pctFmt(value * 100)} da despesa do mês (20% ou mais zera o pilar)`;
    default:
      return '';
  }
}

import { AlertComponent } from '../../shared/alert.component';
import { AuthService } from '../../services/auth.service';

/**
 * A linha tracejada da projeção precisa de dois pontos (problemas 23/11, item 20). O ponto projetado é do mês ATUAL,
 * o mesmo do último ponto real (parcial): a projeção sai do mês anterior (o último fechado) até o fechamento previsto.
 * Sem mês anterior, ou se a projeção for de um mês ainda sem dado real, liga ao último ponto real. Pura.
 */
export function ligarProjecao<
  T extends {
    receita: number | null;
    despesa: number | null;
    receitaProj: number | null;
    despesaProj: number | null;
  },
>(rows: T[]): T[] {
  const i = rows.findIndex((r) => r.receitaProj !== null);
  if (i < 0) return rows;
  const origem =
    rows[i].receita !== null
      ? rows[i - 1]
      : [...rows.slice(0, i)].reverse().find((r) => r.receita !== null);
  if (origem && origem.receitaProj === null) {
    origem.receitaProj = origem.receita;
    origem.despesaProj = origem.despesa;
  }
  return rows;
}

@Component({
  selector: 'app-visao-geral',
  standalone: true,
  imports: [
    RouterLink,
    ResumoEstoqueComponent,
    AlertComponent,
    SeriePeriodoComponent,
    BarChartComponent,
    EstouDevendoComponent,
    IconComponent,
    ChipComponent,
    HintComponent,
    ButtonComponent,
    ModalComponent,
    StatCardComponent,
    ChartCardComponent,
    InsightCardComponent,
    SectionHeaderComponent,
    BulletComponent,
    ProfitBridgeComponent,
    AreaChartComponent,
  ],
  templateUrl: './visao-geral.component.html',
})
export class VisaoGeralComponent implements OnInit {
  /** Texto do "?" de cada número e gráfico: o que é e como se calcula (P.1). */
  protected readonly h = METRIC_HINTS;
  private svc = inject(DashboardService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private ai = inject(AiService);
  private notifications = inject(NotificationsService);
  private auth = inject(AuthService);
  /** Fase 2, parte 7: o escritório de contabilidade só lê (sem "Lançar venda/despesa" nem o estoque). */
  protected podeEscrever = this.auth.podeEscrever;
  protected ehEscritorio = this.auth.ehEscritorio;
  protected avisoTetoMei = this.notifications.avisoTetoMei;

  protected monthOpts = MONTH_OPTS;
  // Do dia 1 ao 12 abre no mês passado (já fechado); depois, no mês atual.
  protected monthSel = signal<MonthOpt>(defaultMonthOpt());
  protected customMonth = signal(monthStr(-1));
  protected scoreOpen = signal(false);

  protected data = this.svc.data;
  /** Textos que a IA escreveu para os insights desta tela (vazio = texto de sempre). */
  protected textosIa = signal<AiInsightText[]>([]);
  private rodadaIa = 0;
  protected loading = this.svc.loading;
  protected fmtBRL = formatBRL;
  protected pctFmt = pctFmt;
  protected abrev = formatCompact;
  protected fmtMonthLong = fmtMonthLong;
  protected readonly circumference = 2 * Math.PI * 46;
  protected readonly pillarLabel = PILLAR_LABEL;
  protected readonly pillarDetail = pillarDetail;
  protected readonly pillarColor = pillarColor;

  /** P.9: "Dívidas e vencidos" ao lado dos 4 pilares. Não entra na média: conta vencida trava a nota. */
  /** O pilar "Dívidas" veio da API (nova): a linha avulsa abaixo dos pilares deixa de aparecer. */
  protected temPilarDividas = computed(
    () => !!this.data()?.health.pillars.some((p) => p.key === 'debts'),
  );
  protected dividas = computed(() => {
    const cap = this.data()?.health.cap;
    const vencido = !!cap?.reasons.includes('overduePayables');
    return {
      vencido,
      texto: vencido ? 'Conta a pagar vencida: trava a nota' : 'Nada vencido',
      cor: vencido ? 'var(--error)' : 'var(--success)',
    };
  });

  /** P.9: o gráfico principal mostra o resultado de cada mês (verde lucro, vermelho prejuízo). */
  protected graficoPrincipal = signal<'resultado' | 'linhas'>('resultado');
  /** Reunião 07/12: "Como seu lucro se forma" começa recolhido na Visão geral. */
  protected cascataAberta = signal(false);
  /** Reteste 18/11, item 12: o lucro de cada mês do Resultado (já com o imposto), não receita − despesa. */
  protected resultadoMensal = computed(() =>
    (this.data()?.cards.netProfit.history ?? []).map((h) => ({
      mes: fmtMonthShort(h.month),
      resultado: Math.round(h.amount * 100) / 100,
    })),
  );
  protected readonly resultadoSeries: BarSeries[] = [
    { key: 'resultado', name: 'Lucro do mês', color: 'var(--success)' },
  ];
  protected resultadoCor = (d: unknown): string =>
    ((d as { resultado: number }).resultado ?? 0) < 0 ? 'var(--error)' : 'var(--success)';
  protected readonly statDelta = statDelta;
  /** Legenda das variações: "vs. dias 1 a 4 de Outubro/2026" no mês em andamento. */
  protected notaComparacao = computed(() => {
    const d = this.data();
    return d ? comparisonNote(d.comparison, d.referenceMonth) : undefined;
  });
  protected mesParcial = computed(() => partialMonthLabel(this.data()?.comparison));
  protected readonly cmvHint = CMV_HINT;
  protected readonly primeCostHint = PRIME_COST_HINT;
  protected readonly Math = Math;

  protected netProfitSpark = computed(
    () => this.data()?.cards.netProfit.history.map((h) => h.amount) ?? [],
  );
  protected revenueSpark = computed(
    () => this.data()?.cards.revenue.history.map((h) => h.amount) ?? [],
  );
  protected cashSpark = computed(
    () => this.data()?.cards.cashToday.realized.map((r) => r.balance) ?? [],
  );

  protected scoreMeta = computed(() => SCORE_META[this.data()?.health.label ?? 'noData']);

  protected scoreDashoffset = computed(() => {
    const score = this.data()?.health.score ?? 0;
    return this.circumference * (1 - score / 100);
  });

  /**
   * Por que a nota travou (relatório S2.3): prejuízo, conta vencida ou caixa negativo não convivem
   * com "saudável", mesmo com os pilares bons. null = nada trava.
   */
  protected travaSaude = computed(() => {
    const h = this.data()?.health;
    if (!h?.cap) return null;
    const mes = fmtMonthLong(h.basisMonth);
    const motivo: Record<HealthCapReason, string> = {
      negativeCash: 'o caixa de hoje está negativo',
      loss: `${mes} fechou no prejuízo`,
      overduePayables: 'há contas a pagar vencidas',
    };
    const lista = h.cap.reasons.map((r) => motivo[r]);
    const motivos =
      lista.length > 1 ? `${lista.slice(0, -1).join(', ')} e ${lista.at(-1)}` : lista[0];
    return `Nota limitada a ${h.cap.maxScore}: ${motivos}.`;
  });

  /** Mês dos pilares: no mês atual é o último mês fechado (o fôlego é de hoje). */
  protected baseSaude = computed(() => {
    const d = this.data();
    if (!d) return null;
    const mes = fmtMonthLong(d.health.basisMonth);
    return d.health.basisMonth === d.referenceMonth
      ? `Base: ${mes}`
      : `Base: ${mes} (último mês fechado) e o caixa de hoje`;
  });

  protected scoreResumo = computed(() => {
    const health = this.data()?.health;
    if (!health) return '';
    const comDado = health.pillars.filter((p) => p.score !== null);
    if (comDado.length === 0)
      return 'Ainda não há dados suficientes para calcular sua saúde financeira.';
    const ordenados = [...comDado].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    const fortes = ordenados.filter((p) => (p.score ?? 0) >= 75).slice(0, 2);
    const fraco = ordenados[ordenados.length - 1];
    const nome = (key: string) => (PILLAR_LABEL[key] ?? key).toLowerCase();
    // "Dívidas e vencidos" bem = contas em dia (senão a frase fica "vendas e dívidas e vencidos estão bem").
    const forte = (key: string) => (key === 'debts' ? 'contas em dia' : nome(key));
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
    // Reteste 18/11, item 14: com todos os pilares bem, não aponta um "fraco" que tem nota 100.
    if ((fraco.score ?? 0) >= 75) {
      return fortes.length >= 2
        ? `Todos os pontos avaliados estão bem, com destaque para ${forte(fortes[0].key)} e ${forte(fortes[1].key)}.`
        : `${cap(forte(fortes[0].key))} está bem.`;
    }
    const bons =
      fortes.length >= 2
        ? `${cap(forte(fortes[0].key))} e ${forte(fortes[1].key)} estão bem`
        : fortes.length === 1
          ? `${cap(forte(fortes[0].key))} está bem`
          : 'Vários pontos precisam de atenção';
    return `${bons}. Fique de olho em ${nome(fraco.key)}.`;
  });

  protected mainData = computed(() => {
    const d = this.data();
    if (!d) return [];
    const byMonth = new Map<
      string,
      {
        month: string;
        receita: number | null;
        despesa: number | null;
        receitaProj: number | null;
        despesaProj: number | null;
      }
    >();
    for (const p of d.revenueVsExpense) {
      const month = fmtMonthShort(p.month);
      const row = byMonth.get(month) ?? {
        month,
        receita: null,
        despesa: null,
        receitaProj: null,
        despesaProj: null,
      };
      if (p.projected) {
        row.receitaProj = p.revenue;
        row.despesaProj = p.expense;
      } else {
        row.receita = p.revenue;
        row.despesa = p.expense;
      }
      byMonth.set(month, row);
    }
    return ligarProjecao([...byMonth.values()]);
  });

  protected mainSeries: AreaSeries[] = [
    { key: 'receita', name: 'Receita', color: 'var(--ocean)' },
    { key: 'receitaProj', name: 'Receita (projeção)', color: 'var(--ocean)', dashed: true },
    { key: 'despesa', name: 'Custos e despesas', color: 'var(--warning)' },
    {
      key: 'despesaProj',
      name: 'Custos e despesas (projeção)',
      color: 'var(--warning)',
      dashed: true,
    },
  ];

  protected waterfall = computed<WaterfallRow[]>(() => {
    const d = this.data();
    if (!d) return [];
    const w = d.profitWaterfall;
    return [
      { label: 'Vendas', value: w.grossRevenue, kind: 'start' as const },
      { label: 'Impostos sobre venda', value: -w.taxes, kind: 'down' as const },
      { label: 'CMV (insumos)', value: -w.cmv, kind: 'down' as const },
      { label: 'Despesas operacionais', value: -w.operatingExpenses, kind: 'down' as const },
      { label: 'Lucro do mês', value: w.netProfit, kind: 'end' as const },
    ].filter((l) => l.kind === 'start' || l.kind === 'end' || l.value !== 0);
  });

  /** Nenhum lançamento no período (nem série, nem cascata): os gráficos mostram o convite para lançar. */
  protected semMovimento = computed(() => {
    const d = this.data();
    if (!d) return false;
    const w = d.profitWaterfall;
    return (
      d.revenueVsExpense.every((p) => !p.revenue && !p.expense) &&
      !w.grossRevenue &&
      !w.taxes &&
      !w.cmv &&
      !w.operatingExpenses
    );
  });

  ngOnInit(): void {
    this.load();
  }

  /** Atalho do estado vazio: abre Movimentações já com o formulário de nova entrada ou saída. */
  lancar(tipo: 'entrada' | 'saida'): void {
    this.router.navigate(['/movimentacoes'], { queryParams: { nova: tipo } });
  }

  private monthQuery(): string | undefined {
    const sel = this.monthSel();
    if (sel === 'esteMes') return undefined;
    if (sel === 'mesPassado') return monthStr(-1);
    return this.customMonth();
  }

  private load(): void {
    this.textosIa.set([]);
    this.svc
      .refresh(this.monthQuery())
      .then(() => {
        // O sino lembra de "O que fazer primeiro" nas outras telas: só o que pede ação (conquista não conta).
        const pendentes = (this.data()?.insights ?? []).filter((i) => i.severity !== 'positive');
        this.notifications.setRecomendacoes(pendentes.length);
        void this.carregarIa();
      })
      .catch(() => this.toast.error('Não foi possível carregar a visão geral.'));
  }

  /** Pede à IA o texto dos cards. Nunca atrapalha: sem resposta, os cards ficam com o texto de sempre. */
  private async carregarIa(): Promise<void> {
    const d = this.data();
    if (!d || d.insights.length === 0) return;
    const rodada = ++this.rodadaIa;
    const textos = await this.ai.textosInsights('overview', this.monthQuery(), d.insights);
    if (rodada === this.rodadaIa) this.textosIa.set(textos);
  }

  /** O insight da posição index tem texto da IA? */
  insightIa(i: OverviewInsight, index: number): boolean {
    return textoDaIa(this.textosIa(), index, i.kind) !== undefined;
  }

  setMonth(m: MonthOpt): void {
    this.monthSel.set(m);
    this.load();
  }

  setCustomMonth(v: string): void {
    this.customMonth.set(v);
    if (this.monthSel() === 'personalizado') this.load();
  }

  insightSeverity(i: OverviewInsight): InsightSeverity {
    return i.severity === 'positive' ? 'positivo' : i.severity === 'info' ? 'atencao' : 'atencao';
  }

  insightTitle(i: OverviewInsight, index = -1): string {
    const ia = index >= 0 ? textoDaIa(this.textosIa(), index, i.kind) : undefined;
    if (ia) return ia.title;
    switch (i.kind) {
      case 'cashTight':
        return `Caixa apertado a partir de ${quandoTexto(i.date, localISODate()).replace(/^em /, '')}`;
      case 'cmvAboveTarget':
        return `Custo dos ingredientes acima do ideal (${pctFmt(i.pct * 100)})`;
      case 'primeCostAboveTarget':
        return `Custo primário acima do ideal (${pctFmt(i.pct * 100)})`;
      case 'expenseAnomaly':
        return `${i.name} acima do normal`;
      case 'breakEvenReached':
        return `Ponto de equilíbrio atingido no dia ${i.day}`;
      case 'taxRegimeNotConfigured':
        return 'Regime tributário não configurado';
    }
  }

  insightDescription(i: OverviewInsight, index = -1): string {
    const ia = index >= 0 ? textoDaIa(this.textosIa(), index, i.kind) : undefined;
    if (ia) return ia.description;
    switch (i.kind) {
      case 'cashTight':
        return `Contas concentradas devem reduzir seu caixa para cerca de ${this.fmtBRL(i.balance)} ${quandoTexto(i.date, localISODate())}.`;
      case 'cmvAboveTarget':
        return `Acima do teto de ${pctFmt(i.targetMax * 100)} — isso reduziu seu lucro em cerca de ${this.fmtBRL(i.impact)}.`;
      case 'primeCostAboveTarget':
        return `Acima do teto de ${pctFmt(i.targetMax * 100)} da receita.`;
      case 'expenseAnomaly':
        return `${this.fmtBRL(i.excess)} a mais que o normal em ${i.categoryName} (+${pctFmt(i.pctAbove * 100)}).`;
      case 'breakEvenReached':
        return 'Desde então, suas contas fixas do mês já estão cobertas — as próximas vendas são lucro.';
      case 'taxRegimeNotConfigured':
        return 'Sem o regime definido, o imposto do DRE sai zerado.';
    }
  }

  insightAction(i: OverviewInsight): string {
    switch (i.kind) {
      case 'cashTight':
        return 'Ver fluxo de caixa';
      case 'cmvAboveTarget':
      case 'primeCostAboveTarget':
      case 'expenseAnomaly':
        return 'Ver custos';
      case 'breakEvenReached':
        return 'Ver resultado';
      case 'taxRegimeNotConfigured':
        return 'Configurar regime';
    }
  }

  insightGo(i: OverviewInsight): void {
    switch (i.kind) {
      case 'cashTight':
        this.goTo('/fluxo-de-caixa');
        return;
      case 'cmvAboveTarget':
      case 'primeCostAboveTarget':
      case 'expenseAnomaly':
        this.goTo('/custos');
        return;
      case 'breakEvenReached':
      case 'taxRegimeNotConfigured':
        this.goTo('/resultado');
        return;
    }
  }

  goTo(path: string): void {
    this.router.navigate([path]);
  }
}
