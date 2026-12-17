import { loadWorkbook } from '../shared/exceljs-loader';
import {
  ABAS,
  type DadosExportacao,
  montarPlanilha,
  nomeDoArquivo,
  rotulo,
  situacaoDaMovimentacao,
} from './exportacao.planilha';

const dados = (over: Partial<DadosExportacao> = {}): DadosExportacao => ({
  geradoEm: new Date('2026-12-10T15:30:00.000Z'),
  restaurante: {
    name: 'Sweetie Bel',
    taxRegime: 'simplesNacionalAnexoI',
    activityStart: '2024-03',
    team: [{ name: 'Ana', weeklyHours: 44 }],
    revenueBeforeMintly: [{ month: '2026-01', amount: 12000 }],
    menuCategoryProfiles: [{ category: 'Bolos', profile: 'order' }],
  },
  membros: [{ name: 'Bia', email: 'bia@ex.com', profile: 'operations', status: 'invited' }],
  contas: [
    {
      _id: 'a1',
      name: 'Maquininha',
      type: 'platform',
      platformKind: 'cardMachine',
      status: 'active',
      isDefault: false,
      availableBalance: 1500.5,
      feeByMethod: { debit: 1.5, credit: 3.2 },
      settlementDays: 30,
    },
  ],
  categorias: [
    {
      _id: 'c1',
      name: 'Insumos',
      type: 'expense',
      dreGroup: 'cmv',
      behavior: 'variable',
      operationalNature: 'operational',
      status: 'active',
      subcategories: [
        { _id: 's1', name: 'Farinha', status: 'active' },
        { _id: 's2', name: 'Açúcar', status: 'inactive' },
      ],
    },
  ],
  movimentacoes: [
    {
      _id: 'm2',
      direction: 'out',
      title: 'Compra de farinha',
      status: 'pending',
      date: '2026-11-20T00:00:00.000Z',
      grossValue: 300,
      netValue: 300,
      account: { name: 'Banco' },
      category: { name: 'Insumos' },
      paymentMethod: 'boleto',
    },
    {
      _id: 'm1',
      direction: 'in',
      title: 'Venda do almoço',
      status: 'settled',
      date: '2026-11-15T00:00:00.000Z',
      settledAt: '2026-12-15T13:00:00.000Z',
      grossValue: 100,
      feeValue: 3.2,
      netValue: 96.8,
      account: { name: 'Maquininha' },
      category: { name: 'Vendas' },
      paymentMethod: 'credit',
      channel: 'dineIn',
      items: [
        { name: 'Bolo', qty: 2, unitPrice: 35 },
        { name: 'Café', qty: 3, unitPrice: 10 },
      ],
    },
  ],
  pratos: [
    { name: 'Bolo', category: 'Bolos', price: 35, cost: 12, status: 'active' },
    { name: 'Torta antiga', price: 20, status: 'inactive' },
  ],
  ...over,
});

async function planilha(d = dados()) {
  const Workbook = await loadWorkbook();
  const wb = new Workbook();
  montarPlanilha(wb, d);
  // Ida e volta pelo .xlsx: garante que o arquivo gerado abre e guarda o que foi escrito.
  const volta = new Workbook();
  await volta.xlsx.load(await wb.xlsx.writeBuffer());
  return volta;
}

describe('exportação: planilha com todos os dados', () => {
  it('tem uma aba para cada tipo de dado, na ordem combinada', async () => {
    const wb = await planilha();
    expect(wb.worksheets.map((w) => w.name)).toEqual([...ABAS]);
  });

  it('Movimentações: uma linha por lançamento, por data, com rótulos em português e valores em R$', async () => {
    const ws = (await planilha()).getWorksheet('Movimentações')!;
    expect(ws.rowCount).toBe(3);
    const cab = (ws.getRow(1).values as unknown[]).slice(1);
    const col = (t: string) => cab.indexOf(t) + 1;
    const venda = ws.getRow(2);
    expect(venda.getCell(col('Descrição')).value).toBe('Venda do almoço');
    expect(venda.getCell(col('Tipo')).value).toBe('Entrada');
    expect(venda.getCell(col('Situação')).value).toBe('Recebida');
    expect(venda.getCell(col('Forma de pagamento')).value).toBe('Crédito');
    expect(venda.getCell(col('Canal')).value).toBe('Salão');
    expect(venda.getCell(col('Valor líquido')).value).toBe(96.8);
    expect(venda.getCell(col('Valor líquido')).numFmt).toContain('R$');
    // Dia da venda é o do calendário (o JSON traz meia-noite UTC; sem isso viraria 14/11).
    const dia = venda.getCell(col('Data')).value as Date;
    expect(dia.toISOString().slice(0, 10)).toBe('2026-11-15');
    // Data e hora no horário de Brasília: 13h UTC = 10h.
    const pago = venda.getCell(col('Pago/recebido em')).value as Date;
    expect(pago.toISOString().slice(0, 16)).toBe('2026-12-15T10:00');
    expect(ws.getRow(3).getCell(col('Situação')).value).toBe('Pendente');
    expect(ws.getRow(3).getCell(col('Taxa')).value).toBe(0);
  });

  it('Itens vendidos: um prato por linha, com o total = quantidade × preço do dia', async () => {
    const ws = (await planilha()).getWorksheet('Itens vendidos')!;
    expect(ws.rowCount).toBe(3);
    expect(ws.getRow(2).getCell(4).value).toBe('Bolo');
    expect(ws.getRow(2).getCell(7).value).toBe(70);
    expect(ws.getRow(3).getCell(7).value).toBe(30);
  });

  it('Subcategorias trazem a categoria e as inativas também', async () => {
    const ws = (await planilha()).getWorksheet('Subcategorias')!;
    expect(ws.rowCount).toBe(3);
    expect(ws.getRow(3).values).toEqual([undefined, 'Insumos', 'Açúcar', 'Inativo', 's2']);
  });

  it('Cardápio traz os inativos e a margem em R$', async () => {
    const ws = (await planilha()).getWorksheet('Cardápio')!;
    expect(ws.rowCount).toBe(3);
    expect(ws.getRow(2).getCell(5).value).toBe(23);
    expect(ws.getRow(3).getCell(7).value).toBe('Inativo');
  });

  it('Contas, restaurante, equipe e usuários vêm com rótulos legíveis', async () => {
    const wb = await planilha();
    const conta = wb.getWorksheet('Contas')!.getRow(2);
    expect(conta.getCell(2).value).toBe('Plataforma financeira');
    expect(conta.getCell(3).value).toBe('Maquininha');
    expect(conta.getCell(10).value).toBe(3.2);
    const rest = wb.getWorksheet('Restaurante')!;
    expect(rest.getRow(3).values).toEqual([
      undefined,
      'Regime tributário',
      'Simples Nacional — Anexo I',
    ]);
    expect(wb.getWorksheet('Equipe e horas')!.getRow(2).values).toEqual([undefined, 'Ana', 44]);
    expect(wb.getWorksheet('Perfis do cardápio')!.getRow(2).values).toEqual([
      undefined,
      'Bolos',
      'Encomenda',
    ]);
    const usuario = wb.getWorksheet('Usuários')!.getRow(2);
    expect(usuario.getCell(3).value).toBe('Operação');
    expect(usuario.getCell(4).value).toBe('Convite enviado');
  });

  it('o Leia-me conta quantos registros tem cada aba', async () => {
    const ws = (await planilha()).getWorksheet('Leia-me')!;
    const texto = ws
      .getColumn(2)
      .values.map((v) => String(v ?? ''))
      .join('\n');
    expect(texto).toContain('Sweetie Bel');
    expect(texto).toContain('2 lançamentos');
    expect(texto).toContain('2 pratos');
  });

  it('sem nada cadastrado, gera as abas só com o cabeçalho (não quebra)', async () => {
    const wb = await planilha(
      dados({
        restaurante: null,
        membros: [],
        contas: [],
        categorias: [],
        movimentacoes: [],
        pratos: [],
      }),
    );
    expect(wb.worksheets).toHaveLength(ABAS.length);
    expect(wb.getWorksheet('Movimentações')!.rowCount).toBe(1);
  });
});

describe('exportação: auxiliares', () => {
  it('situação da movimentação como na tela', () => {
    expect(situacaoDaMovimentacao({ status: 'settled', direction: 'in' })).toBe('Recebida');
    expect(situacaoDaMovimentacao({ status: 'settled', direction: 'out' })).toBe('Paga');
    expect(situacaoDaMovimentacao({ status: 'cancelled' })).toBe('Cancelada');
  });

  it('valor que a tabela de rótulos não conhece sai como veio', () => {
    expect(rotulo('forma', 'novaForma')).toBe('novaForma');
    expect(rotulo('forma', undefined)).toBe('');
  });

  it('nome do arquivo sem acento nem espaço, com o dia de Brasília', () => {
    expect(nomeDoArquivo('Café & Cia. São João', new Date('2026-12-11T01:00:00.000Z'))).toBe(
      'mintly-dados-cafe-cia-sao-joao-2026-12-10.xlsx',
    );
    expect(nomeDoArquivo('', new Date('2026-12-10T15:00:00.000Z'))).toBe(
      'mintly-dados-2026-12-10.xlsx',
    );
  });
});
