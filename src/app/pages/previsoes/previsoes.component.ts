import { Decisao, recomendarContratacao } from '../../services/previsoes-contratacao';
import { Component, OnInit, signal, computed, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  PrevisoesService,
  Horizonte,
  METRICAS,
  ALAVANCAS_ZERO,
  AJUSTES_ZERO,
  Alavancas,
  Cenario,
  LeverKey,
  SimMetric,
  ajustesDe,
  alertaDePreco,
  volumeDoPreco,
  alavancaNoNormal,
  isDefault,
  simular,
  conciliar,
} from '../../services/previsoes.service';
import { CardapioService } from '../../services/cardapio.service';
import {
  ELASTICIDADE_PADRAO,
  elasticidadeDoCardapio,
  elasticidadeMedida,
} from '../../services/cardapio-elasticidade';
import { localISODate } from '../../shared/format';
import { CardapioInterativoComponent } from './cardapio-interativo.component';
import { EmptyStateComponent } from '../../shared/empty-state.component';
import { IconComponent } from '../../shared/icon.component';
import { ChipComponent } from '../../shared/chip.component';
import { HintComponent } from '../../shared/hint.component';
import { ButtonComponent } from '../../shared/button.component';
import { SectionHeaderComponent } from '../../shared/section-header.component';
import { AreaChartComponent, AreaSeries } from '../../shared/area-chart.component';
import { ToastService } from '../../shared/toast.service';
import { formatBRL, formatCompact } from '../../shared/format';

interface InsightUI {
  id: string;
  sev: 'risco' | 'atencao' | 'oportunidade' | 'positivo';
  icon: string;
  titulo: string;
  frase: string;
  acao: string;
  onAction: () => void;
  regra: string;
}

const SEV_META: Record<string, { text: string; bg: string; ring: string; label: string }> = {
  risco: { text: 'text-error', bg: 'bg-error/10', ring: 'border-error/30', label: 'Risco' },
  atencao: {
    text: 'text-warning',
    bg: 'bg-warning/10',
    ring: 'border-warning/30',
    label: 'Atenção',
  },
  oportunidade: {
    text: 'text-ocean',
    bg: 'bg-ocean-soft',
    ring: 'border-ocean/25',
    label: 'Oportunidade',
  },
  positivo: { text: 'text-success', bg: 'bg-mint-soft', ring: 'border-mint/30', label: 'Positivo' },
};

@Component({
  selector: 'app-previsoes',
  standalone: true,
  imports: [
    RouterLink,
    EmptyStateComponent,
    CardapioInterativoComponent,
    IconComponent,
    ChipComponent,
    HintComponent,
    ButtonComponent,
    SectionHeaderComponent,
    AreaChartComponent,
  ],
  templateUrl: './previsoes.component.html',
})
export class PrevisoesComponent implements OnInit {
  private svc = inject(PrevisoesService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private cardapio = inject(CardapioService);

  // ── Meu cardápio: a aba é o CardapioInterativoComponent; aqui só a aba ativa e o prato vindo do sino ──
  protected tab = signal<'simular' | 'cardapio'>('simular');
  protected highlightItem = signal<string | null>(null);
  protected horizonte = signal<Horizonte>(30);
  protected metric = signal<SimMetric>('caixa');
  protected alavancas = signal<Alavancas>(ALAVANCAS_ZERO);
  protected leverAtiva = signal<LeverKey>('volume');

  protected loading = this.svc.loading;
  protected loaded = this.svc.loaded;
  protected fmtBRL = formatBRL;
  protected abrev = formatCompact;
  protected readonly Math = Math;
  protected dados = this.svc.base;
  protected caixaHoje = computed(() => this.dados().caixaHoje);
  protected readonly volumeDoPreco = volumeDoPreco;

  // ── P.4: reforçar ou segurar a equipe ──
  protected equipe = this.svc.equipe;
  protected horasSemana = computed(() =>
    (this.equipe() ?? []).reduce((s, p) => s + p.horasSemana, 0),
  );
  /** Custo de uma hora de reforço (diária de freelancer ÷ 8). Só nesta tela, para simular. */
  protected custoHora = signal(25);
  /**
   * Fração de cada venda extra que sobra depois do custo variável e do imposto sobre a venda (últimos 30 dias). Antes
   * se chamava "margem de contribuição" e não descontava o imposto: 61% contra 34% a 48% no Resultado (problemas
   * 23/11, item 3). No MEI o DAS é fixo e não entra. null = sem custo variável lançado.
   */
  protected margemContrib = computed(() => {
    const b = this.dados();
    // Reteste 02/12, item 1: a mesma proporção do simulador (com as compras pendentes), não só o que foi pago à vista.
    const pct =
      b.custoVarPct ??
      (b.receitaDia > 0 && b.custoVarDia > 0 ? b.custoVarDia / b.receitaDia : null);
    return pct != null && b.receitaDia > 0 ? Math.max(0, 1 - pct - b.aliquota) : null;
  });
  protected contratacao = computed(() => {
    const p = this.dados().previsao;
    if (!p) return null;
    const hoje = this.dados().hoje;
    const [y, m, d] = hoje.split('-').map(Number);
    const fim = new Date(y, m - 1, d + this.horizonte());
    const nMeses = (fim.getFullYear() - y) * 12 + fim.getMonth() - (m - 1) + 1;
    return recomendarContratacao({
      horasSemana: this.horasSemana(),
      historico: this.dados().historicoMensal ?? {},
      previstos: p.meses.slice(0, nMeses),
      margemContrib: this.margemContrib() ?? 1,
      custoHora: this.custoHora(),
    });
  });
  protected readonly DECISAO: Record<
    Decisao,
    { texto: string; tom: 'mint' | 'warning' | 'ocean' | 'neutral' }
  > = {
    reforcar: { texto: 'Reforçar', tom: 'warning' },
    'nao-compensa': { texto: 'Falta gente, mas não compensa', tom: 'neutral' },
    folga: { texto: 'Segurar: sobra hora', tom: 'ocean' },
    ok: { texto: 'Equipe dá conta', tom: 'mint' },
  };
  protected setCustoHora(v: string): void {
    const n = Number(v.replace(',', '.'));
    this.custoHora.set(Number.isFinite(n) && n >= 0 ? n : 0);
  }
  /** "84 h" / "−120 h" */
  protected fmtH(n: number): string {
    return `${n < 0 ? '−' : ''}${Math.abs(Math.round(n))} h`;
  }
  /** "8,2%" (sem sinal). */
  protected pctAbs(n: number): string {
    return `${Math.abs(n).toFixed(1).replace('.', ',')}%`;
  }

  /** P.5: como as vendas futuras foram previstas (o nível depende do histórico), para a tela explicar. */
  protected metodo = computed(() => {
    const p = this.dados().previsao;
    if (!p) return null;
    const fator = (n: number) => `${n.toFixed(2).replace('.', ',')}×`;
    // Meses que o horizonte escolhido toca.
    const hoje = this.dados().hoje;
    const [y, m, d] = hoje.split('-').map(Number);
    const fim = new Date(y, m - 1, d + this.horizonte());
    const nMeses = (fim.getFullYear() - y) * 12 + fim.getMonth() - (m - 1) + 1;
    const meses = p.meses.slice(0, nMeses);
    const fimIso = `${fim.getFullYear()}-${String(fim.getMonth() + 1).padStart(2, '0')}-${String(fim.getDate()).padStart(2, '0')}`;
    const fx = (n: number) => `${n.toFixed(2).replace('.', ',')}×`;
    const feriados = p.feriados
      .filter((f) => f.data <= fimIso)
      .map((f) => ({
        ...f,
        rotulo: `${f.data.slice(8, 10)}/${f.data.slice(5, 7)} ${f.nome}`,
        efeito: f.medido
          ? f.fator < 0.15
            ? 'você costuma fechar ou quase não vender'
            : `vende ${fx(f.fator)} um dia normal`
          : 'sem histórico, conta como dia normal',
      }));
    const erro =
      p.erroMedio !== null
        ? `Testado nos meses já fechados, o método costuma errar ±${Math.round(p.erroMedio * 100)}%; é essa a faixa do gráfico.`
        : null;
    if (p.nivel === 'sazonal')
      return {
        nivel: p.nivel,
        titulo: 'Previsão sazonal',
        curto: 'previsão sazonal das vendas',
        texto: `Cada mês = o mesmo mês do ano anterior × ${fator(p.crescimento ?? 1)}, o crescimento (média dos últimos 6 meses ÷ média dos 6 anteriores). O total do mês se espalha pelos dias conforme o dia da semana que mais vende.`,
        erro,
        meses,
        feriados,
      };
    if (p.nivel === 'media')
      return {
        nivel: p.nivel,
        titulo: 'Média dos últimos 90 dias',
        curto: 'média de vendas dos últimos 90 dias',
        texto: `Com ${p.mesesHistorico} meses de histórico, as vendas seguem a média por dia dos últimos 90 dias, ajustada pelo dia da semana (sábado forte pesa mais, dia fechado pesa zero). Com 12 meses, a previsão passa a usar o mesmo mês do ano anterior.`,
        erro,
        meses,
        feriados,
      };
    return {
      nivel: p.nivel,
      titulo: 'Pouco histórico',
      curto: 'ritmo dos últimos 30 dias',
      texto:
        'Ainda há menos de 3 meses completos de vendas, então a previsão segue o ritmo dos últimos 30 dias, igual em todo dia. Com 3 meses ela passa a considerar o dia da semana; com 12, a sazonalidade do ano.',
      erro,
      meses,
      feriados,
    };
  });
  /** Do saldo do Fluxo de caixa (só o lançado) até o caixa projetado aqui (sem as alavancas do simulador). */
  protected conciliacao = computed(() => {
    const saldos = this.svc.saldoLancado();
    const h = this.horizonte();
    const lancado = saldos?.[h];
    return lancado === undefined ? null : conciliar(this.dados(), h, lancado);
  });
  protected readonly abs = Math.abs;
  protected temDados = computed(() => this.dados().temDados);
  /** Sem venda à vista recente não há ritmo para o simulador escalar. */
  protected semRitmo = computed(
    () => this.dados().receitaDia === 0 && this.dados().custoVarDia === 0,
  );
  protected metricas = METRICAS;
  protected sevMeta = SEV_META;

  protected horizonteOpts: Horizonte[] = [30, 60, 90];
  protected leverOpts: { key: LeverKey; label: string }[] = [
    { key: 'volume', label: 'Vender mais ou menos' },
    { key: 'preco', label: 'Mudar o preço' },
    { key: 'custo', label: 'Custo dos ingredientes' },
    { key: 'cenario', label: 'Mês fraco ou cheio' },
  ];
  protected cenarioOpts: { v: Cenario; label: string; nota: string }[] = [
    { v: 'fraco', label: 'Fraco', nota: 'vende menos' },
    { v: 'normal', label: 'Normal', nota: 'como hoje' },
    { v: 'cheio', label: 'Cheio', nota: 'vende mais' },
  ];

  /**
   * Elasticidade da alavanca de preço (reteste 22/11, T9): a média dos pratos do cardápio pesada pelo faturamento,
   * com a mesma regra do simulador por prato (escolha do prato > medida > perfil da categoria). Sem prato com venda,
   * o "dia a dia" (−1,5).
   */
  protected elasticidadeGeral = computed(() => {
    const pratos = this.cardapio.pratos();
    const hoje = localISODate();
    const vendas = this.cardapio.vendas();
    const medidas: Record<string, ReturnType<typeof elasticidadeMedida>> = {};
    for (const p of pratos) if (p.active) medidas[p.id] = elasticidadeMedida(vendas, p.id, hoje);
    const c = elasticidadeDoCardapio(pratos, medidas, this.cardapio.perfis());
    return c
      ? { ...c, doCardapio: true }
      : { valor: ELASTICIDADE_PADRAO, pratos: 0, doCardapio: false };
  });
  protected fmtE = (e: number) =>
    e
      .toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      .replace('-', '−');
  protected ajustes = computed(() =>
    ajustesDe(this.alavancas(), this.leverAtiva(), this.elasticidadeGeral().valor),
  );
  /**
   * T8: o que +5% em todos os preços faz no lucro previsto, pela MESMA conta do simulador (com a queda de vendas da
   * elasticidade). O alerta só sugere o reajuste quando o lucro sobe.
   */
  protected ganhoReajuste5 = computed(() => {
    const e = this.elasticidadeGeral().valor;
    const com = simular(
      ajustesDe({ ...ALAVANCAS_ZERO, preco: 5 }, 'preco', e),
      this.horizonte(),
      this.dados(),
    );
    return com.resultado.lucro - this.base().resultado.lucro;
  });
  protected sim = computed(() => simular(this.ajustes(), this.horizonte(), this.dados()));
  protected base = computed(() => simular(AJUSTES_ZERO, this.horizonte(), this.dados()));
  protected alterado = computed(() => !isDefault(this.ajustes()));

  // O número grande acompanha o horizonte escolhido (antes ficava sempre em 30 dias).
  protected lucroMes = computed(() => this.sim().resultado.lucro);
  protected lucroMesBase = computed(() => this.base().resultado.lucro);

  /**
   * Base incompleta: o custo variável do ritmo passa da receita (ex.: compras lançadas e vendas ainda não). Aí a
   * projeção engana (vender mais "piora" o lucro) e a tela avisa em vez de dar o veredito.
   */
  protected dadosIncompletos = computed(() => {
    const d = this.dados();
    return (d.custoVarDia > 0 && d.custoVarDia > d.receitaDia) || (d.custoVarPct ?? 0) > 1;
  });

  protected pontos = computed(() =>
    this.metric() === 'caixa' ? this.sim().pontos : this.sim().pontosLucro,
  );

  protected areaSeries = computed<AreaSeries[]>(() => {
    const series: AreaSeries[] = [];
    if (this.alterado())
      series.push({
        key: 'base',
        name: 'Cenário atual',
        color: 'var(--muted-foreground)',
        dashed: false,
      });
    series.push({ key: 'real', name: 'Realizado', color: 'var(--ocean)' });
    series.push({ key: 'previsto', name: 'Previsto', color: 'var(--mint)', dashed: true });
    return series;
  });

  protected statusTom = computed<'bom' | 'apertado' | 'negativo'>(() => {
    const r = this.sim().resultado;
    if (r.lucro < 0 || r.caixaMinimo < 0) return 'negativo';
    if (r.margem < 5 || r.caixaMinimo < 3000) return 'apertado';
    return 'bom';
  });

  protected statusMeta = computed(() => {
    const periodo = this.horizonte() === 30 ? 'Mês' : `Próximos ${this.horizonte()} dias:`;
    const conf = {
      bom: {
        titulo: this.horizonte() === 30 ? 'Mês saudável' : `${periodo} saudáveis`,
        icon: 'check_circle',
        text: 'text-success',
        bg: 'bg-mint-soft',
        border: 'border-mint/30',
        wash: 'bg-mint-soft/40',
      },
      apertado: {
        titulo: this.horizonte() === 30 ? 'Mês apertado' : `${periodo} apertados`,
        icon: 'warning',
        text: 'text-warning',
        bg: 'bg-warning/10',
        border: 'border-warning/30',
        wash: 'bg-warning/5',
      },
      negativo: {
        titulo: this.horizonte() === 30 ? 'Mês no vermelho' : `${periodo} no vermelho`,
        icon: 'error',
        text: 'text-error',
        bg: 'bg-error/10',
        border: 'border-error/30',
        wash: 'bg-error/5',
      },
    };
    return conf[this.statusTom()];
  });

  protected statusTexto = computed(() => {
    const r = this.sim().resultado;
    const negativo = this.statusTom() === 'negativo';
    const apertado = this.statusTom() === 'apertado';
    const valor = formatBRL(Math.abs(Math.round(r.lucro)));
    const lucroTxt = r.lucro < 0 ? `−${valor}` : valor;
    const caixaTxt = negativo
      ? 'dá pra reverter no simulador'
      : apertado
        ? `caixa aperta em ${r.caixaMinimoLabel}`
        : 'caixa tranquilo';
    return { lucroTxt, caixaTxt };
  });

  protected insights = computed<InsightUI[]>(() => {
    const r = this.sim().resultado;
    const caixaBaixo = r.caixaMinimo < 3000;
    const lista: InsightUI[] = [
      {
        id: 'caixa',
        sev: caixaBaixo ? 'risco' : 'positivo',
        icon: caixaBaixo ? 'report' : 'check_circle',
        titulo: caixaBaixo
          ? `Caixa apertado por volta de ${r.caixaMinimoLabel}`
          : 'Caixa segue positivo no período',
        frase: `Saldo mais baixo: ${formatBRL(Math.round(r.caixaMinimo))}.`,
        acao: 'Ver fluxo de caixa',
        onAction: () => this.router.navigate(['/fluxo-de-caixa']),
        regra: 'Regra: saldo projetado mínimo abaixo de R$ 3.000 no horizonte selecionado.',
      },
    ];
    const alertaPreco = alertaDePreco(r, this.ganhoReajuste5());
    if (alertaPreco) {
      // T8: antes o alerta sugeria +5% só pela margem, e o próprio simulador mostrava o lucro caindo com +5%.
      const ganho = this.ganhoReajuste5();
      lista.push(
        alertaPreco === 'reajustar'
          ? {
              id: 'preco',
              sev: 'oportunidade',
              icon: 'lightbulb',
              titulo: 'Um reajuste pequeno no preço ajuda',
              frase: `Com os preços 5% maiores, o lucro previsto sobe ~${formatBRL(Math.round(ganho))}, já contando as vendas que caem.`,
              acao: 'Simular isso',
              onAction: () => this.aplicarSugestao('preco', { preco: 5 }),
              regra:
                'Regra: margem prevista abaixo de 15% da receita e a simulação de +5% nos preços aumenta o lucro.',
            }
          : {
              id: 'preco',
              sev: 'atencao',
              icon: 'lightbulb',
              titulo: 'Margem baixa, mas subir tudo não resolve',
              frase: `Com os preços 5% maiores, as vendas caem e o lucro previsto ${ganho < 0 ? `cai ~${formatBRL(Math.abs(Math.round(ganho)))}` : 'não sobe'}. Reveja os custos ou o preço de pratos específicos.`,
              acao: 'Ver Meu cardápio',
              onAction: () => this.setTab('cardapio'),
              regra:
                'Regra: margem prevista abaixo de 15% da receita; a simulação de +5% nos preços não aumenta o lucro.',
            },
      );
    }
    if (r.receita > 0 && r.custoVariavel / r.receita > 0.4) {
      lista.push({
        id: 'insumos',
        sev: 'atencao',
        icon: 'warning',
        titulo: 'Custos que variam com as vendas pesam na receita',
        frase: 'Veja o mês com esses custos 5% menores.',
        acao: 'Simular isso',
        onAction: () => this.aplicarSugestao('custo', { custo: -5 }),
        regra: 'Regra: custos variáveis acima de 40% da receita prevista.',
      });
    }
    lista.push({
      id: 'volume',
      sev: 'positivo',
      icon: 'trending_up',
      titulo: 'Vender um pouco mais muda o resultado',
      frase: 'Veja o mês com 10% mais vendas.',
      acao: 'Simular isso',
      onAction: () => this.aplicarSugestao('volume', { volume: 10 }),
      regra: 'Regra: simulação de +10% nas vendas sobre o ritmo dos últimos 30 dias.',
    });
    return lista.slice(0, 4);
  });

  ngOnInit(): void {
    this.svc.refresh().catch(() => this.toast.error('Não foi possível carregar as previsões.'));
    this.cardapio.refresh().catch(() => this.toast.error('Não foi possível carregar o cardápio.'));

    // Vindo do sino ("Rever preço"): abre o cardápio já no prato.
    const params = this.route.snapshot.queryParamMap;
    if (params.get('tab') === 'cardapio') this.tab.set('cardapio');
    this.highlightItem.set(params.get('item'));
  }

  setTab(t: 'simular' | 'cardapio'): void {
    this.tab.set(t);
  }

  setHorizonte(h: Horizonte): void {
    this.horizonte.set(h);
  }

  setMetric(m: SimMetric): void {
    this.metric.set(m);
  }

  setLever(k: LeverKey, patch: Partial<Alavancas>): void {
    this.leverAtiva.set(k);
    this.alavancas.update((a) => ({ ...a, ...patch }));
  }

  aplicarSugestao(k: LeverKey, patch: Partial<Alavancas>): void {
    this.setLever(k, patch);
    document
      .getElementById('previsoes-simulador')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  resetAtiva(): void {
    const k = this.leverAtiva();
    this.alavancas.update((a) => ({
      ...a,
      ...(k === 'volume'
        ? { volume: 0 }
        : k === 'preco'
          ? { preco: 0 }
          : k === 'custo'
            ? { custo: 0 }
            : { cenario: 'normal' as Cenario }),
    }));
  }

  leverIsDefault(k: LeverKey): boolean {
    return alavancaNoNormal(this.alavancas(), k);
  }

  /** "+10%" / "−5%" / "igual a hoje" — as três alavancas são percentuais sobre o ritmo atual. */
  pctAlavanca(v: number): string {
    return v === 0 ? 'igual a hoje' : `${v > 0 ? '+' : '−'}${Math.abs(v)}%`;
  }

  kpiInfo(
    value: number,
    before: number,
    positivoQuandoSobe = true,
  ): { diff: number; subiu: boolean; bom: boolean } {
    const diff = value - before;
    const subiu = diff >= 0;
    return { diff, subiu, bom: positivoQuandoSobe ? subiu : !subiu };
  }

  pctFmt(v: number): string {
    return `${v.toFixed(1).replace('.', ',')}%`;
  }
}
