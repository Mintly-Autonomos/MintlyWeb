import type { Workbook, Worksheet } from 'exceljs';

/**
 * Exportação de todos os dados do restaurante (pedido do Nathan, 10/12): uma planilha do Excel com uma aba
 * por tipo de dado. Aqui só se monta a planilha a partir do que a API devolveu; quem busca é o
 * ExportacaoService. Os tipos são "soltos" de propósito (campos opcionais, datas como Date ou texto do
 * JSON): a planilha não pode quebrar porque um registro antigo não tem um campo.
 */

type Data = Date | string | null | undefined;

export interface RestauranteBruto {
  name?: string;
  taxRegime?: string;
  activityStart?: string;
  firstAccessAt?: Data;
  deletionRequestedAt?: Data;
  team?: { name: string; weeklyHours: number }[];
  revenueBeforeMintly?: { month: string; amount: number }[];
  menuCategoryProfiles?: { category: string; profile: string }[];
  audit?: { createdAt?: Data };
}

export interface MembroBruto {
  name?: string;
  email?: string;
  profile?: string;
  status?: string;
  inviteExpiresAt?: Data;
}

export interface ContaBruta {
  _id?: string;
  name?: string;
  type?: string;
  status?: string;
  isDefault?: boolean;
  availableBalance?: number;
  predictedBalance?: number;
  platformKind?: string;
  feePercent?: number;
  feeByMethod?: Partial<Record<string, number>>;
  settlementDays?: number;
  audit?: { createdAt?: Data };
}

export interface CategoriaBruta {
  _id?: string;
  name?: string;
  type?: string;
  dreGroup?: string;
  behavior?: string;
  operationalNature?: string;
  status?: string;
  isSystem?: boolean;
  subcategories?: { _id?: string; name?: string; status?: string }[];
}

export interface MovimentacaoBruta {
  _id?: string;
  direction?: string;
  title?: string;
  status?: string;
  date?: Data;
  saleTime?: string;
  salesCount?: number;
  grossValue?: number;
  feeValue?: number;
  netValue?: number;
  dueDate?: Data;
  settledAt?: Data;
  account?: { name?: string };
  category?: { name?: string };
  subcategory?: { name?: string };
  paymentMethod?: string;
  channel?: string;
  counterparty?: { name?: string; kind?: string };
  fiscalNote?: string;
  description?: string;
  items?: { name?: string; qty?: number; unitPrice?: number }[];
  origin?: string;
  transferCounterpart?: { name?: string };
  audit?: { createdAt?: Data };
}

export interface PratoBruto {
  name?: string;
  category?: string;
  price?: number;
  cost?: number;
  priceSensitivity?: string;
  status?: string;
  priceUpdatedAt?: Data;
  priceReviewedAt?: Data;
}

export interface DadosExportacao {
  geradoEm: Date;
  restaurante: RestauranteBruto | null;
  membros: MembroBruto[];
  contas: ContaBruta[];
  categorias: CategoriaBruta[];
  movimentacoes: MovimentacaoBruta[];
  pratos: PratoBruto[];
}

const ROTULOS: Record<string, Record<string, string>> = {
  status: { active: 'Ativo', inactive: 'Inativo', invited: 'Convite enviado' },
  regime: {
    mei: 'MEI',
    simplesNacionalAnexoI: 'Simples Nacional — Anexo I',
    simplesNacionalAnexoII: 'Simples Nacional — Anexo II',
  },
  perfilMembro: { operations: 'Operação', manager: 'Gerência' },
  tipoConta: {
    bank: 'Banco',
    cash: 'Caixa',
    digitalWallet: 'Carteira digital',
    platform: 'Plataforma financeira',
  },
  plataforma: { marketplace: 'App de delivery', cardMachine: 'Maquininha' },
  tipoCategoria: { revenue: 'Receita', expense: 'Despesa' },
  grupo: { cmv: 'CMV (insumos)', labor: 'Mão de obra', tax: 'Impostos', opex: 'Outras despesas' },
  comportamento: { fixed: 'Fixo', variable: 'Variável', mixed: 'Misto' },
  natureza: { operational: 'Operacional', nonOperational: 'Não operacional' },
  direcao: { in: 'Entrada', out: 'Saída' },
  forma: {
    cash: 'Dinheiro',
    pix: 'PIX',
    debit: 'Débito',
    credit: 'Crédito',
    transfer: 'Transferência',
    boleto: 'Boleto',
    digitalWallet: 'Carteira digital',
  },
  canal: { dineIn: 'Salão', delivery: 'Delivery', orders: 'Encomendas', shared: 'Casa toda' },
  contraparte: { client: 'Cliente', supplier: 'Fornecedor' },
  origem: { manual: 'Manual', sefaz: 'Nota fiscal (Sefaz)' },
  sensibilidade: { low: 'Pouco', medium: 'Médio', high: 'Muito' },
  perfilVenda: {
    counter: 'Balcão / impulso',
    everyday: 'Dia a dia',
    drink: 'Bebida',
    order: 'Encomenda',
  },
};

/** Rótulo em português; um valor que a tabela não conhece sai como veio (melhor que sumir). */
export const rotulo = (grupo: keyof typeof ROTULOS, v: string | undefined | null): string =>
  v ? (ROTULOS[grupo][v] ?? v) : '';

/** Situação da movimentação como na tela: recebida/paga só depois de liquidada. */
export function situacaoDaMovimentacao(m: MovimentacaoBruta): string {
  if (m.status === 'cancelled') return 'Cancelada';
  if (m.status === 'pending') return 'Pendente';
  if (m.status === 'settled') return m.direction === 'in' ? 'Recebida' : 'Paga';
  return m.status ?? '';
}

/** Data do JSON (texto ISO) ou Date -> Date; vazio ou inválida -> null (célula em branco). */
export function comoData(v: Data): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Data sem hora (data da venda, vencimento): o JSON traz meia-noite UTC, que no Brasil é o dia anterior.
 * O Excel não tem fuso, então a célula leva o dia do calendário.
 */
function soDia(v: Data): Date | null {
  const d = comoData(v);
  return d ? new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) : null;
}

/** Data e hora (quando foi pago, criado): passa para o horário de Brasília, que é o que a pessoa viu na tela. */
function dataHora(v: Data): Date | null {
  const d = comoData(v);
  return d ? new Date(d.getTime() - 3 * 60 * 60 * 1000) : null;
}

const FMT = {
  brl: '"R$" #,##0.00;-"R$" #,##0.00',
  pct: '0.0#"%"',
  dia: 'dd/mm/yyyy',
  diaHora: 'dd/mm/yyyy hh:mm',
  int: '0',
};

interface Coluna<T> {
  titulo: string;
  largura: number;
  valor: (r: T) => string | number | Date | null | undefined;
  fmt?: string;
}

function aba<T>(wb: Workbook, nome: string, colunas: Coluna<T>[], linhas: T[]): Worksheet {
  const ws = wb.addWorksheet(nome, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = colunas.map((c) => ({
    header: c.titulo,
    width: c.largura,
    ...(c.fmt ? { style: { numFmt: c.fmt } } : {}),
  }));
  ws.getRow(1).font = { bold: true };
  for (const r of linhas) {
    ws.addRow(colunas.map((c) => c.valor(r) ?? null));
  }
  if (linhas.length > 0) {
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: colunas.length } };
  }
  return ws;
}

/** Ordem das abas = ordem em que alguém procura: o dinheiro primeiro, os cadastros depois. */
export const ABAS = [
  'Leia-me',
  'Movimentações',
  'Itens vendidos',
  'Contas',
  'Categorias',
  'Subcategorias',
  'Cardápio',
  'Perfis do cardápio',
  'Restaurante',
  'Equipe e horas',
  'Faturamento anterior',
  'Usuários',
] as const;

export function montarPlanilha(wb: Workbook, d: DadosExportacao): void {
  const r = d.restaurante ?? {};
  wb.creator = 'Mintly';
  wb.created = d.geradoEm;

  const vendidos = d.movimentacoes.flatMap((m) => (m.items ?? []).map((it) => ({ m, it })));
  const subcategorias = d.categorias.flatMap((c) => (c.subcategories ?? []).map((s) => ({ c, s })));

  // Leia-me: o que tem em cada aba, para quem abrir o arquivo sem conhecer o Mintly (um contador, por exemplo).
  const leia = wb.addWorksheet('Leia-me');
  leia.columns = [{ width: 26 }, { width: 90 }];
  const linhasLeia: [string, string | Date][] = [
    ['Restaurante', r.name ?? ''],
    ['Gerado em', dataHora(d.geradoEm) ?? ''],
    ['', ''],
    ['Aba', 'O que tem'],
    [
      'Movimentações',
      `${d.movimentacoes.length} lançamentos (entradas e saídas, inclusive pendentes, cancelados e transferências).`,
    ],
    [
      'Itens vendidos',
      `${vendidos.length} linhas: os pratos de cada venda, com o preço do dia da venda.`,
    ],
    [
      'Contas',
      `${d.contas.length} contas (bancos, caixa, carteiras, maquininhas e apps), com saldo e taxas.`,
    ],
    [
      'Categorias',
      `${d.categorias.length} categorias de receita e despesa, inclusive as inativas.`,
    ],
    ['Subcategorias', `${subcategorias.length} subcategorias.`],
    ['Cardápio', `${d.pratos.length} pratos, com preço, custo e margem, inclusive os inativos.`],
    ['Perfis do cardápio', 'Perfil de venda escolhido para cada categoria de prato.'],
    ['Restaurante', 'Nome, regime tributário e datas da conta.'],
    ['Equipe e horas', 'Pessoas da equipe e horas por semana (usadas no custo de mão de obra).'],
    ['Faturamento anterior', 'Faturamento dos meses antes de usar o Mintly.'],
    ['Usuários', `${d.membros.length} pessoas com acesso ao Mintly e o perfil de cada uma.`],
    ['', ''],
    [
      'Como ler',
      'Valores em reais. Datas no horário de Brasília. Valor bruto é o da venda ou da conta; taxa é o que o app ou a maquininha cobrou; líquido é o que entrou ou saiu da conta.',
    ],
  ];
  for (const [a, b] of linhasLeia) leia.addRow([a, b]);
  leia.getCell('B2').numFmt = FMT.diaHora;
  leia.getRow(1).font = { bold: true };
  leia.getRow(4).font = { bold: true };
  leia.getColumn(2).alignment = { wrapText: true, vertical: 'top' };

  aba<MovimentacaoBruta>(
    wb,
    'Movimentações',
    [
      { titulo: 'Data', largura: 12, valor: (m) => soDia(m.date), fmt: FMT.dia },
      { titulo: 'Hora da venda', largura: 10, valor: (m) => m.saleTime },
      { titulo: 'Tipo', largura: 9, valor: (m) => rotulo('direcao', m.direction) },
      { titulo: 'Descrição', largura: 32, valor: (m) => m.title },
      { titulo: 'Situação', largura: 11, valor: situacaoDaMovimentacao },
      { titulo: 'Valor bruto', largura: 14, valor: (m) => m.grossValue, fmt: FMT.brl },
      { titulo: 'Taxa', largura: 12, valor: (m) => m.feeValue ?? 0, fmt: FMT.brl },
      { titulo: 'Valor líquido', largura: 14, valor: (m) => m.netValue, fmt: FMT.brl },
      { titulo: 'Conta', largura: 20, valor: (m) => m.account?.name },
      { titulo: 'Categoria', largura: 22, valor: (m) => m.category?.name },
      { titulo: 'Subcategoria', largura: 18, valor: (m) => m.subcategory?.name },
      { titulo: 'Forma de pagamento', largura: 16, valor: (m) => rotulo('forma', m.paymentMethod) },
      { titulo: 'Canal', largura: 12, valor: (m) => rotulo('canal', m.channel) },
      { titulo: 'Nº de vendas', largura: 10, valor: (m) => m.salesCount, fmt: FMT.int },
      { titulo: 'Vencimento', largura: 12, valor: (m) => soDia(m.dueDate), fmt: FMT.dia },
      {
        titulo: 'Pago/recebido em',
        largura: 16,
        valor: (m) => dataHora(m.settledAt),
        fmt: FMT.diaHora,
      },
      { titulo: 'Cliente/fornecedor', largura: 20, valor: (m) => m.counterparty?.name },
      {
        titulo: 'Cliente ou fornecedor?',
        largura: 12,
        valor: (m) => rotulo('contraparte', m.counterparty?.kind),
      },
      { titulo: 'Transferência com', largura: 18, valor: (m) => m.transferCounterpart?.name },
      { titulo: 'Nota fiscal', largura: 16, valor: (m) => m.fiscalNote },
      { titulo: 'Observação', largura: 30, valor: (m) => m.description },
      { titulo: 'Origem', largura: 12, valor: (m) => rotulo('origem', m.origin) },
      {
        titulo: 'Lançado em',
        largura: 16,
        valor: (m) => dataHora(m.audit?.createdAt),
        fmt: FMT.diaHora,
      },
      { titulo: 'ID', largura: 26, valor: (m) => m._id },
    ],
    [...d.movimentacoes].sort(
      (a, b) => (comoData(a.date)?.getTime() ?? 0) - (comoData(b.date)?.getTime() ?? 0),
    ),
  );

  aba<{ m: MovimentacaoBruta; it: NonNullable<MovimentacaoBruta['items']>[number] }>(
    wb,
    'Itens vendidos',
    [
      { titulo: 'Data', largura: 12, valor: ({ m }) => soDia(m.date), fmt: FMT.dia },
      { titulo: 'Venda', largura: 30, valor: ({ m }) => m.title },
      { titulo: 'Situação', largura: 11, valor: ({ m }) => situacaoDaMovimentacao(m) },
      { titulo: 'Prato', largura: 28, valor: ({ it }) => it.name },
      { titulo: 'Quantidade', largura: 11, valor: ({ it }) => it.qty, fmt: FMT.int },
      { titulo: 'Preço unitário', largura: 14, valor: ({ it }) => it.unitPrice, fmt: FMT.brl },
      {
        titulo: 'Total',
        largura: 14,
        valor: ({ it }) => (it.qty ?? 0) * (it.unitPrice ?? 0),
        fmt: FMT.brl,
      },
      { titulo: 'ID da venda', largura: 26, valor: ({ m }) => m._id },
    ],
    vendidos.sort(
      (a, b) => (comoData(a.m.date)?.getTime() ?? 0) - (comoData(b.m.date)?.getTime() ?? 0),
    ),
  );

  aba<ContaBruta>(
    wb,
    'Contas',
    [
      { titulo: 'Nome', largura: 24, valor: (c) => c.name },
      { titulo: 'Tipo', largura: 20, valor: (c) => rotulo('tipoConta', c.type) },
      { titulo: 'Plataforma', largura: 16, valor: (c) => rotulo('plataforma', c.platformKind) },
      { titulo: 'Situação', largura: 10, valor: (c) => rotulo('status', c.status) },
      { titulo: 'Conta padrão', largura: 12, valor: (c) => (c.isDefault ? 'Sim' : 'Não') },
      { titulo: 'Saldo atual', largura: 14, valor: (c) => c.availableBalance, fmt: FMT.brl },
      { titulo: 'Saldo previsto', largura: 14, valor: (c) => c.predictedBalance, fmt: FMT.brl },
      { titulo: 'Taxa (%)', largura: 9, valor: (c) => c.feePercent, fmt: FMT.pct },
      {
        titulo: 'Taxa débito (%)',
        largura: 11,
        valor: (c) => c.feeByMethod?.['debit'],
        fmt: FMT.pct,
      },
      {
        titulo: 'Taxa crédito (%)',
        largura: 11,
        valor: (c) => c.feeByMethod?.['credit'],
        fmt: FMT.pct,
      },
      { titulo: 'Taxa PIX (%)', largura: 11, valor: (c) => c.feeByMethod?.['pix'], fmt: FMT.pct },
      {
        titulo: 'Taxa carteira (%)',
        largura: 12,
        valor: (c) => c.feeByMethod?.['digitalWallet'],
        fmt: FMT.pct,
      },
      { titulo: 'Repasse (dias)', largura: 11, valor: (c) => c.settlementDays, fmt: FMT.int },
      {
        titulo: 'Criada em',
        largura: 16,
        valor: (c) => dataHora(c.audit?.createdAt),
        fmt: FMT.diaHora,
      },
      { titulo: 'ID', largura: 26, valor: (c) => c._id },
    ],
    d.contas,
  );

  aba<CategoriaBruta>(
    wb,
    'Categorias',
    [
      { titulo: 'Nome', largura: 26, valor: (c) => c.name },
      { titulo: 'Tipo', largura: 10, valor: (c) => rotulo('tipoCategoria', c.type) },
      { titulo: 'Grupo', largura: 18, valor: (c) => rotulo('grupo', c.dreGroup) },
      { titulo: 'Comportamento', largura: 13, valor: (c) => rotulo('comportamento', c.behavior) },
      { titulo: 'Natureza', largura: 16, valor: (c) => rotulo('natureza', c.operationalNature) },
      { titulo: 'Situação', largura: 10, valor: (c) => rotulo('status', c.status) },
      { titulo: 'Do sistema', largura: 10, valor: (c) => (c.isSystem ? 'Sim' : 'Não') },
      { titulo: 'ID', largura: 26, valor: (c) => c._id },
    ],
    d.categorias,
  );

  aba<{ c: CategoriaBruta; s: NonNullable<CategoriaBruta['subcategories']>[number] }>(
    wb,
    'Subcategorias',
    [
      { titulo: 'Categoria', largura: 26, valor: ({ c }) => c.name },
      { titulo: 'Subcategoria', largura: 26, valor: ({ s }) => s.name },
      { titulo: 'Situação', largura: 10, valor: ({ s }) => rotulo('status', s.status) },
      { titulo: 'ID', largura: 26, valor: ({ s }) => s._id },
    ],
    subcategorias,
  );

  aba<PratoBruto>(
    wb,
    'Cardápio',
    [
      { titulo: 'Prato', largura: 28, valor: (p) => p.name },
      { titulo: 'Categoria', largura: 18, valor: (p) => p.category },
      { titulo: 'Preço', largura: 12, valor: (p) => p.price, fmt: FMT.brl },
      { titulo: 'Custo', largura: 12, valor: (p) => p.cost ?? 0, fmt: FMT.brl },
      {
        titulo: 'Margem (R$)',
        largura: 12,
        valor: (p) => (p.price ?? 0) - (p.cost ?? 0),
        fmt: FMT.brl,
      },
      {
        titulo: 'Sensibilidade ao preço',
        largura: 14,
        valor: (p) => rotulo('sensibilidade', p.priceSensitivity),
      },
      { titulo: 'Situação', largura: 10, valor: (p) => rotulo('status', p.status) },
      {
        titulo: 'Preço alterado em',
        largura: 16,
        valor: (p) => dataHora(p.priceUpdatedAt),
        fmt: FMT.diaHora,
      },
      {
        titulo: 'Preço revisado em',
        largura: 16,
        valor: (p) => dataHora(p.priceReviewedAt),
        fmt: FMT.diaHora,
      },
    ],
    d.pratos,
  );

  aba<{ category: string; profile: string }>(
    wb,
    'Perfis do cardápio',
    [
      { titulo: 'Categoria do prato', largura: 22, valor: (p) => p.category },
      { titulo: 'Perfil de venda', largura: 18, valor: (p) => rotulo('perfilVenda', p.profile) },
    ],
    r.menuCategoryProfiles ?? [],
  );

  aba<[string, string | Date | null]>(
    wb,
    'Restaurante',
    [
      { titulo: 'Campo', largura: 26, valor: (x) => x[0] },
      { titulo: 'Valor', largura: 40, valor: (x) => x[1] },
    ],
    [
      ['Nome', r.name ?? ''],
      ['Regime tributário', rotulo('regime', r.taxRegime)],
      ['Início da atividade (mês)', r.activityStart ?? ''],
      ['Conta criada em', dataHora(r.audit?.createdAt)],
      ['Primeiro acesso em', dataHora(r.firstAccessAt)],
      ['Exclusão pedida em', dataHora(r.deletionRequestedAt)],
    ],
  ).getColumn(2).numFmt = FMT.diaHora;

  aba<{ name: string; weeklyHours: number }>(
    wb,
    'Equipe e horas',
    [
      { titulo: 'Nome', largura: 26, valor: (p) => p.name },
      { titulo: 'Horas por semana', largura: 16, valor: (p) => p.weeklyHours },
    ],
    r.team ?? [],
  );

  aba<{ month: string; amount: number }>(
    wb,
    'Faturamento anterior',
    [
      { titulo: 'Mês (AAAA-MM)', largura: 14, valor: (x) => x.month },
      { titulo: 'Faturamento', largura: 16, valor: (x) => x.amount, fmt: FMT.brl },
    ],
    r.revenueBeforeMintly ?? [],
  );

  aba<MembroBruto>(
    wb,
    'Usuários',
    [
      { titulo: 'Nome', largura: 26, valor: (m) => m.name },
      { titulo: 'E-mail', largura: 30, valor: (m) => m.email },
      { titulo: 'Perfil', largura: 12, valor: (m) => rotulo('perfilMembro', m.profile) },
      { titulo: 'Situação', largura: 16, valor: (m) => rotulo('status', m.status) },
      {
        titulo: 'Convite vale até',
        largura: 16,
        valor: (m) => dataHora(m.inviteExpiresAt),
        fmt: FMT.diaHora,
      },
    ],
    d.membros,
  );
}

/** "mintly-dados-sweetie-bel-2026-12-10.xlsx": sem acento nem espaço, para qualquer sistema abrir. */
export function nomeDoArquivo(restaurante: string | undefined, quando: Date): string {
  const slug = (restaurante ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const b = dataHora(quando)!;
  const dia = b.toISOString().slice(0, 10);
  return `mintly-dados${slug ? '-' + slug : ''}-${dia}.xlsx`;
}
