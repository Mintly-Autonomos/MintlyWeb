import { PRICE_REVIEW_ALERT_DAYS } from 'mintly-lib';
import type { PriceSensitivity, RecipeLine } from 'mintly-lib';
import { addDays } from './previsoes.builder';
import { volumeNovo } from './cardapio-elasticidade';

/** Prato do cardápio, na forma que as telas usam. */
export interface Prato {
  id: string;
  /** Sensibilidade a preço escolhida neste prato (servidor). Ausente = a do perfil da categoria. */
  priceSensitivity?: PriceSensitivity;
  name: string;
  category: string | null;
  price: number;
  /** Custo unitário (ingredientes e embalagem): base da margem. 0 = ainda não informado. */
  cost: number;
  /**
   * Unidades vendidas nos últimos 30 dias, somadas das vendas que informaram os pratos (base da
   * popularidade). Enquanto nenhuma venda tiver pratos, vale o número antigo digitado pelo dono.
   * 0 = nenhuma venda registrada com o prato.
   */
  soldPerMonth: number;
  /** `true` quando `soldPerMonth` veio das vendas (e não do número antigo digitado). */
  vendidosDasVendas?: boolean;
  active: boolean;
  /** Última vez que o VALOR mudou. */
  priceUpdatedAt: string;
  /** Última revisão do preço (mudou o valor ou escolheu manter): base do aviso. */
  priceReviewedAt: string;
  /** Fase 2: ficha técnica (insumo e quantidade por porção, na unidade-base). Com ela, o custo vem dos insumos. */
  recipe?: RecipeLine[];
  /** Fase 2: quando a foto do prato mudou. Ausente = sem foto. */
  photoUpdatedAt?: string;
}

export type PratoAlerta = Prato & { daysSinceReview: number };

const DAY_MS = 86_400_000;
const DIAS_POR_MES = 30.4375;

/** Dias inteiros desde a última revisão do preço. */
export function diasSemRevisao(p: Pick<Prato, 'priceReviewedAt'>, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(p.priceReviewedAt).getTime()) / DAY_MS));
}

/** Mesma regra do servidor: prato ativo, 167+ dias sem revisar o preço. */
export function precisaRevisar(p: Prato, now: Date): boolean {
  return p.active && diasSemRevisao(p, now) >= PRICE_REVIEW_ALERT_DAYS;
}

/** "hoje", "há 12 dias", "há 1 mês", "há 5 meses". */
export function tempoLabel(dias: number): string {
  if (dias < 1) return 'hoje';
  if (dias < 30) return `há ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
  // Reteste 02/12, item 14: com 30 dias, 30 ÷ 30,44 arredondava para "há 0 meses".
  const meses = Math.max(1, Math.floor(dias / DIAS_POR_MES));
  return `há ${meses} ${meses === 1 ? 'mês' : 'meses'}`;
}

/** Meses inteiros parado, para o título do aviso ("sem reajuste há 5 meses"). */
export function mesesParado(dias: number): number {
  return Math.max(1, Math.floor(dias / DIAS_POR_MES));
}

const iso = (v: unknown): string => {
  const d = v instanceof Date ? v : new Date(v as string);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
};

/** Entidade da lib (datas como string ISO ou Date) -> Prato. */
export function toPrato(raw: {
  _id?: string;
  id?: string;
  name: string;
  category?: string;
  price: number;
  cost?: number;
  soldPerMonth?: number;
  status: string;
  priceUpdatedAt: unknown;
  priceReviewedAt: unknown;
  priceSensitivity?: PriceSensitivity | null;
  recipe?: RecipeLine[];
  photoUpdatedAt?: unknown;
}): Prato {
  return {
    ...(raw.priceSensitivity ? { priceSensitivity: raw.priceSensitivity } : {}),
    ...(raw.recipe?.length
      ? { recipe: raw.recipe.map((l) => ({ stockItemId: l.stockItemId, qty: l.qty })) }
      : {}),
    ...(raw.photoUpdatedAt ? { photoUpdatedAt: iso(raw.photoUpdatedAt) } : {}),
    id: (raw._id ?? raw.id) as string,
    name: raw.name,
    // Texto vazio (apagou a categoria ao editar) vale "sem categoria", igual a ausente.
    category: raw.category?.trim() || null,
    price: raw.price,
    cost: raw.cost ?? 0,
    soldPerMonth: raw.soldPerMonth ?? 0,
    active: raw.status === 'active',
    priceUpdatedAt: iso(raw.priceUpdatedAt),
    priceReviewedAt: iso(raw.priceReviewedAt),
  };
}

// ── Análise de cardápio (menu engineering, Kasavana & Smith, 1982) ─────────────────────────────

export type Quadrante = 'estrela' | 'cavalo' | 'quebraCabeca' | 'repensar';

export const ORDEM_QUADRANTES: Quadrante[] = ['estrela', 'cavalo', 'quebraCabeca', 'repensar'];

export const QUADRANTES: Record<
  Quadrante,
  {
    icon: string;
    label: string;
    explicacao: string;
    recomendacao: string;
    tone: 'mint' | 'ocean' | 'warning' | 'neutral';
    /** Cor do grupo no gráfico e nos ícones. */
    cor: string;
  }
> = {
  estrela: {
    icon: 'star',
    label: 'Melhores',
    explicacao:
      'Vendem bem (pelo menos 70% da média de vendas por prato) e a margem por unidade, em R$, está acima da margem média do cardápio. Origem: quadrante «Stars» do menu engineering (Kasavana & Smith, 1982).',
    recomendacao: 'Vendem muito e lucram bem. Proteja: mantenha qualidade e destaque no cardápio.',
    tone: 'mint',
    cor: 'var(--success)',
  },
  cavalo: {
    icon: 'local_fire_department',
    label: 'Populares',
    explicacao:
      'Vendem bem (pelo menos 70% da média de vendas por prato), mas a margem por unidade, em R$, fica abaixo da margem média do cardápio. Origem: quadrante «Plowhorses» do menu engineering (Kasavana & Smith, 1982).',
    recomendacao: 'Vendem muito, mas sobra pouco. Vale ajustar preço ou baratear o custo.',
    tone: 'ocean',
    cor: 'var(--ocean)',
  },
  quebraCabeca: {
    icon: 'diamond',
    label: 'Promissores',
    explicacao:
      'A margem por unidade, em R$, está acima da margem média do cardápio, mas vendem pouco (menos de 70% da média de vendas por prato). Origem: quadrante «Puzzles» do menu engineering (Kasavana & Smith, 1982).',
    recomendacao: 'Lucram bem, mas vendem pouco. Divulgue e sugira na venda.',
    tone: 'warning',
    cor: 'var(--warning)',
  },
  repensar: {
    icon: 'trending_down',
    label: 'Fracos',
    explicacao:
      'Vendem pouco (menos de 70% da média de vendas por prato) e a margem por unidade, em R$, fica abaixo da margem média do cardápio. Origem: quadrante «Dogs» do menu engineering (Kasavana & Smith, 1982).',
    recomendacao: 'Vendem pouco e lucram pouco. Vale repensar receita, preço ou tirar do cardápio.',
    tone: 'neutral',
    cor: 'var(--muted-foreground)',
  },
};

/** Prato na análise: com margem calculada para o preço em uso (o atual ou o simulado). */
export interface ItemAnalise {
  id: string;
  nome: string;
  categoria: string | null;
  qtd: number;
  preco: number;
  custo: number;
  /** Margem por unidade, em R$. */
  margem: number;
  margemPct: number;
  /** Preço cadastrado, para comparar com o simulado. */
  precoBase: number;
  alterado: boolean;
}

/** O mínimo da venda que o cálculo de "vendidos" precisa. */
export interface VendaParaVendidos {
  type: 'income' | 'expense';
  status: string;
  /** AAAA-MM-DD */
  date: string;
  items?: { menuItemId: string; qty: number }[];
}

/** Janela de "vendidos no mês": os últimos 30 dias, contando hoje. */
export const JANELA_VENDIDOS_DIAS = 30;

/**
 * "Vendidos no mês" de cada prato = unidades vendidas nos últimos 30 dias, somadas dos pratos que as
 * vendas informaram (entradas não canceladas). Ninguém digita. Enquanto NENHUMA venda da janela tiver
 * pratos, devolve os pratos como estão (o número antigo continua valendo e a análise não esvazia de uma vez).
 */
export function aplicarVendidos(
  pratos: Prato[],
  vendas: VendaParaVendidos[],
  hoje: string,
): Prato[] {
  const ini = addDays(hoje, -(JANELA_VENDIDOS_DIAS - 1));
  const somas = new Map<string, number>();
  for (const v of vendas) {
    if (v.type !== 'income' || v.status === 'cancelled') continue;
    if (v.date < ini || v.date > hoje) continue;
    for (const i of v.items ?? []) somas.set(i.menuItemId, (somas.get(i.menuItemId) ?? 0) + i.qty);
  }
  if (somas.size === 0) return pratos;
  return pratos.map((p) => ({ ...p, soldPerMonth: somas.get(p.id) ?? 0, vendidosDasVendas: true }));
}

/** Só entra na análise o prato ativo com custo e vendidos informados (sem eles a margem e a popularidade não existem). */
export const analisavel = (p: Prato): boolean => p.active && p.cost > 0 && p.soldPerMonth > 0;

/** Prato ativo ao qual ainda falta custo ou vendas registradas com ele. */
export const incompleto = (p: Prato): boolean => p.active && !analisavel(p);

/**
 * O prato com o preço simulado. P.6: com `elasticidade` (< 0), o volume muda com o preço
 * (volume × (preço novo ÷ atual) ^ e); com 0, o volume se mantém.
 */
export function recalcular(p: Prato, preco: number, elasticidade = 0): ItemAnalise {
  return {
    id: p.id,
    nome: p.name,
    categoria: p.category,
    qtd: elasticidade ? volumeNovo(p.soldPerMonth, p.price, preco, elasticidade) : p.soldPerMonth,
    preco,
    custo: p.cost,
    margem: preco - p.cost,
    margemPct: preco > 0 ? ((preco - p.cost) / preco) * 100 : 0,
    precoBase: p.price,
    alterado: Math.abs(preco - p.price) > 0.001,
  };
}

/**
 * Regra dos 70% de Kasavana & Smith (1982): o prato é popular quando a participação dele nas vendas
 * é pelo menos 70% da participação esperada (1/N), ou seja, vende pelo menos 70% da média por prato.
 */
export const FATOR_POPULARIDADE = 0.7;

export interface AnaliseCardapio {
  itens: ItemAnalise[];
  /** Média simples de vendidos por prato. */
  mediaQtd: number;
  /** Linha da popularidade: 70% da média de vendidos (regra de Kasavana & Smith). */
  limiarQtd: number;
  /** Margem média do cardápio em R$ por unidade, ponderada pelas vendas (Σ margem × vendidos ÷ Σ vendidos). */
  margemMedia: number;
  grupos: Record<Quadrante, ItemAnalise[]>;
}

/**
 * Quadrante pelo método de Kasavana & Smith: popular = vende pelo menos a linha dos 70%; lucrativo =
 * margem por unidade em R$ (não em %) pelo menos a margem média ponderada pelas vendas.
 */
export function quadranteDe(
  i: Pick<ItemAnalise, 'qtd' | 'margem'>,
  limiarQtd: number,
  margemMedia: number,
): Quadrante {
  const pop = i.qtd >= limiarQtd;
  const mar = i.margem >= margemMedia;
  if (pop && mar) return 'estrela';
  if (pop && !mar) return 'cavalo';
  if (!pop && mar) return 'quebraCabeca';
  return 'repensar';
}

/**
 * Classifica o cardápio. `precos` são preços simulados por id de prato: o prato simulado pode mudar de
 * grupo e, como as médias são recalculadas com os preços simulados, os outros também podem.
 */
export function analisar(
  pratos: Prato[],
  precos: Record<string, number> = {},
  elasticidades: Record<string, number> = {},
): AnaliseCardapio {
  const itens = pratos
    .filter(analisavel)
    .map((p) => recalcular(p, precos[p.id] ?? p.price, elasticidades[p.id] ?? 0));
  const n = itens.length || 1;
  const totalQtd = itens.reduce((s, i) => s + i.qtd, 0);
  const mediaQtd = totalQtd / n;
  const limiarQtd = mediaQtd * FATOR_POPULARIDADE;
  const margemMedia = totalQtd > 0 ? itens.reduce((s, i) => s + i.margem * i.qtd, 0) / totalQtd : 0;
  const grupos: Record<Quadrante, ItemAnalise[]> = {
    estrela: [],
    cavalo: [],
    quebraCabeca: [],
    repensar: [],
  };
  for (const i of itens) grupos[quadranteDe(i, limiarQtd, margemMedia)].push(i);
  for (const k of ORDEM_QUADRANTES) grupos[k].sort((a, b) => b.qtd * b.margem - a.qtd * a.margem);
  return { itens, mediaQtd, limiarQtd, margemMedia, grupos };
}

/**
 * Reunião 07/12: por que o prato está no grupo, com os números da conta (vendas contra o mínimo para ser popular,
 * margem por unidade contra a média do cardápio).
 */
export function motivoDoQuadrante(
  i: Pick<ItemAnalise, 'qtd' | 'margem'>,
  limiarQtd: number,
  margemMedia: number,
): string {
  const fmt = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const minimo = Math.ceil(limiarQtd);
  const vendas =
    i.qtd >= limiarQtd
      ? `Vendeu ${i.qtd} em 30 dias, acima do mínimo de ${minimo} para ser popular (70% da média dos pratos)`
      : `Vendeu ${i.qtd} em 30 dias, abaixo do mínimo de ${minimo} para ser popular (70% da média dos pratos)`;
  const margem =
    i.margem >= margemMedia
      ? `sobram ${fmt(i.margem)} por unidade, acima da média de ${fmt(margemMedia)} do cardápio`
      : `sobram ${fmt(i.margem)} por unidade, abaixo da média de ${fmt(margemMedia)} do cardápio`;
  return `${vendas}; ${margem}.`;
}

/** Impacto no lucro do mês de trocar o preço (P.6: com o volume que o simulado já traz). */
export function impactoMes(simulado: ItemAnalise, original: ItemAnalise): number {
  return simulado.margem * simulado.qtd - original.margem * original.qtd;
}

/** Faixa do controle de preço: de "custo + R$ 1" (ou preço − R$ 10) até preço + R$ 10, de R$ 0,50 em R$ 0,50. */
export function faixaPreco(p: Pick<Prato, 'price' | 'cost'>): {
  min: number;
  max: number;
  passo: number;
} {
  return { min: Math.max(p.cost + 1, p.price - 10), max: p.price + 10, passo: 0.5 };
}
