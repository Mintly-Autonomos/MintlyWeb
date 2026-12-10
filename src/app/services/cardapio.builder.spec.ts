import { PRICE_REVIEW_ALERT_DAYS } from 'mintly-lib';
import {
  Prato,
  analisar,
  analisavel,
  diasSemRevisao,
  faixaPreco,
  impactoMes,
  incompleto,
  mesesParado,
  precisaRevisar,
  recalcular,
  tempoLabel,
  motivoDoQuadrante,
  toPrato,
  aplicarVendidos,
} from './cardapio.builder';

const NOW = new Date('2026-10-28T12:00:00.000Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

const prato = (over: Partial<Prato> = {}): Prato => ({
  id: 'p1',
  name: 'Frango Original',
  category: 'Frango',
  price: 36,
  cost: 14,
  soldPerMonth: 100,
  active: true,
  priceUpdatedAt: daysAgo(10),
  priceReviewedAt: daysAgo(10),
  ...over,
});

describe('precisaRevisar', () => {
  it('avisa só a partir de PRICE_REVIEW_ALERT_DAYS (167 dias) e só para prato ativo', () => {
    expect(PRICE_REVIEW_ALERT_DAYS).toBe(167);
    expect(precisaRevisar(prato({ priceReviewedAt: daysAgo(166) }), NOW)).toBe(false);
    expect(precisaRevisar(prato({ priceReviewedAt: daysAgo(167) }), NOW)).toBe(true);
    expect(precisaRevisar(prato({ priceReviewedAt: daysAgo(400), active: false }), NOW)).toBe(
      false,
    );
  });

  it('a revisão manda, não a última mudança de valor', () => {
    const p = prato({ priceUpdatedAt: daysAgo(400), priceReviewedAt: daysAgo(5) });
    expect(diasSemRevisao(p, NOW)).toBe(5);
    expect(precisaRevisar(p, NOW)).toBe(false);
  });
});

describe('textos de tempo', () => {
  it('tempoLabel', () => {
    expect(tempoLabel(0)).toBe('hoje');
    expect(tempoLabel(1)).toBe('há 1 dia');
    expect(tempoLabel(12)).toBe('há 12 dias');
    expect(tempoLabel(30)).toBe('há 1 mês'); // reteste 02/12, item 14: era "há 0 meses"
    expect(tempoLabel(31)).toBe('há 1 mês');
    expect(tempoLabel(180)).toBe('há 5 meses');
  });

  it('mesesParado nunca fica abaixo de 1', () => {
    expect(mesesParado(167)).toBe(5);
    expect(mesesParado(200)).toBe(6);
    expect(mesesParado(3)).toBe(1);
  });
});

describe('toPrato', () => {
  it('categoria em branco vira "sem categoria" (null), como se não existisse', () => {
    const base = {
      _id: 'm1',
      name: 'Arroz',
      price: 12.5,
      status: 'active',
      priceUpdatedAt: '2026-05-01T00:00:00.000Z',
      priceReviewedAt: '2026-05-01T00:00:00.000Z',
    };
    expect(toPrato({ ...base, category: '' }).category).toBeNull();
    expect(toPrato({ ...base, category: '   ' }).category).toBeNull();
    expect(toPrato({ ...base, category: ' Frango ' }).category).toBe('Frango');
    expect(toPrato(base).category).toBeNull();
  });

  it('mapeia a entidade da lib (id, status e datas)', () => {
    const p = toPrato({
      _id: 'm1',
      name: 'Soju',
      price: 25,
      status: 'inactive',
      priceUpdatedAt: new Date('2026-05-01T00:00:00.000Z'),
      priceReviewedAt: '2026-06-01T00:00:00.000Z',
    });
    expect(p).toEqual({
      id: 'm1',
      name: 'Soju',
      category: null,
      price: 25,
      cost: 0,
      soldPerMonth: 0,
      active: false,
      priceUpdatedAt: '2026-05-01T00:00:00.000Z',
      priceReviewedAt: '2026-06-01T00:00:00.000Z',
    });
  });
});

// Cardápio do protótipo (Lovable, mock-previsoes.ts): [nome, categoria, vendidos, preço, custo].
const PROTOTIPO: [string, string, number, number, number][] = [
  ['Frango Yangnyeom', 'Frango', 420, 64, 26],
  ['Frango Soy Garlic', 'Frango', 356, 62, 25],
  ['Frango Honey Butter', 'Frango', 188, 66, 31],
  ['Frango ao Alho Crocante', 'Frango', 132, 60, 30],
  ['Frango Cheese Powder', 'Frango', 74, 68, 38],
  ['Batata Coreana', 'Acompanhamento', 310, 22, 8],
  ['Tteokbokki', 'Acompanhamento', 164, 34, 15],
  ['Kimchi da casa', 'Acompanhamento', 96, 18, 9],
  ['Japchae', 'Acompanhamento', 58, 38, 22],
  ['Cerveja long neck', 'Bebida', 148, 14, 4],
  ['Soju', 'Bebida', 92, 28, 9],
  ['Refrigerante lata', 'Bebida', 268, 8, 3],
  ['Chá gelado de cevada', 'Bebida', 46, 12, 4],
  ['Bingsu de morango', 'Sobremesa', 38, 32, 19],
];
const cardapio = PROTOTIPO.map(([name, category, soldPerMonth, price, cost]) =>
  prato({ id: name, name, category, soldPerMonth, price, cost }),
);
const nomes = (xs: { nome: string }[]) => xs.map((x) => x.nome).sort();

describe('analisar (menu engineering de Kasavana & Smith)', () => {
  it('popular = pelo menos 70% da média de vendidos; lucrativo = margem em R$ acima da média ponderada', () => {
    const a = analisar(cardapio);
    expect(a.mediaQtd).toBeCloseTo(170.71, 2);
    expect(a.limiarQtd).toBeCloseTo(119.5, 2); // 70% de 170,71
    // Σ (preço − custo) × vendidos ÷ Σ vendidos
    expect(a.margemMedia).toBeCloseTo(56_570 / 2_390, 6);
    expect(nomes(a.grupos.estrela)).toEqual(
      [
        'Frango Yangnyeom',
        'Frango Soy Garlic',
        'Frango Honey Butter',
        'Frango ao Alho Crocante',
      ].sort(),
    );
    // Bebidas e acompanhamentos baratos: margem % alta, mas pouco R$ por unidade → Populares, não Melhores.
    expect(nomes(a.grupos.cavalo)).toEqual(
      ['Batata Coreana', 'Tteokbokki', 'Cerveja long neck', 'Refrigerante lata'].sort(),
    );
    expect(nomes(a.grupos.quebraCabeca)).toEqual(['Frango Cheese Powder']);
    expect(a.grupos.repensar).toHaveLength(5);
  });

  it('a margem que conta é em R$, não em %: 62,5% num refrigerante de R$ 8 não vence R$ 38 de um frango', () => {
    const a = analisar(cardapio);
    const refri = a.itens.find((i) => i.nome === 'Refrigerante lata')!;
    const frango = a.itens.find((i) => i.nome === 'Frango Yangnyeom')!;
    expect(refri.margemPct).toBeGreaterThan(frango.margemPct);
    expect(a.grupos.estrela.map((i) => i.nome)).toContain('Frango Yangnyeom');
    expect(a.grupos.estrela.map((i) => i.nome)).not.toContain('Refrigerante lata');
  });

  it('prato abaixo da média de vendidos mas acima dos 70% ainda é popular', () => {
    const a = analisar(cardapio);
    const frango = a.itens.find((i) => i.nome === 'Frango ao Alho Crocante')!;
    expect(frango.qtd).toBeLessThan(a.mediaQtd); // 132 < 170,71
    expect(frango.qtd).toBeGreaterThanOrEqual(a.limiarQtd); // 132 ≥ 119,5
    expect(a.grupos.estrela.map((i) => i.nome)).toContain('Frango ao Alho Crocante');
  });

  it('ordena cada grupo por vendidos × margem, do maior para o menor', () => {
    const a = analisar(cardapio);
    expect(a.grupos.estrela[0].nome).toBe('Frango Yangnyeom');
    const valores = a.grupos.estrela.map((i) => i.qtd * i.margem);
    expect(valores).toEqual([...valores].sort((x, y) => y - x));
  });

  it('simular o preço recalcula margem e média, e o prato pode mudar de grupo', () => {
    const base = analisar(cardapio);
    expect(base.grupos.cavalo.map((i) => i.nome)).toContain('Tteokbokki');
    // Tteokbokki de R$ 34 para R$ 40: margem de R$ 19 para R$ 25
    const sim = analisar(cardapio, { Tteokbokki: 40 });
    const t = sim.itens.find((i) => i.nome === 'Tteokbokki')!;
    expect(t.margem).toBe(25);
    expect(t.alterado).toBe(true);
    // a média ponderada sobe com o preço simulado (+ R$ 6 × 164 vendidos)
    expect(sim.margemMedia).toBeCloseTo((56_570 + 6 * 164) / 2_390, 6);
    expect(sim.grupos.estrela.map((i) => i.nome)).toContain('Tteokbokki');
    // um preço bem baixo tira o Frango Yangnyeom dos Melhores
    const baixo = analisar(cardapio, { 'Frango Yangnyeom': 40 });
    expect(baixo.grupos.estrela.map((i) => i.nome)).not.toContain('Frango Yangnyeom');
  });

  it('impacto no mês = diferença de margem × vendidos', () => {
    const original = recalcular(cardapio[11], 8);
    const simulado = recalcular(cardapio[11], 12);
    expect(impactoMes(simulado, original)).toBe((12 - 8) * 268);
    expect(impactoMes(original, original)).toBe(0);
  });

  it('faixa do controle de preço: de max(custo+1, preço−10) até preço+10, passo 0,50', () => {
    expect(faixaPreco({ price: 64, cost: 26 })).toEqual({ min: 54, max: 74, passo: 0.5 });
    expect(faixaPreco({ price: 8, cost: 3 })).toEqual({ min: 4, max: 18, passo: 0.5 });
  });

  it('só entram pratos ativos com custo e vendidos informados; os demais são "incompletos"', () => {
    const lista = [
      prato({ id: 'a', cost: 10, soldPerMonth: 50 }),
      prato({ id: 'b', cost: 0, soldPerMonth: 50 }),
      prato({ id: 'c', cost: 10, soldPerMonth: 0 }),
      prato({ id: 'd', cost: 10, soldPerMonth: 50, active: false }),
    ];
    expect(analisar(lista).itens.map((i) => i.id)).toEqual(['a']);
    expect(lista.filter(analisavel).map((p) => p.id)).toEqual(['a']);
    expect(lista.filter(incompleto).map((p) => p.id)).toEqual(['b', 'c']);
  });

  it('cardápio vazio não quebra', () => {
    const a = analisar([]);
    expect(a.itens).toEqual([]);
    expect(a.grupos.estrela).toEqual([]);
    expect([a.mediaQtd, a.limiarQtd, a.margemMedia]).toEqual([0, 0, 0]);
  });
});

describe('aplicarVendidos (vendidos no mês vêm das vendas)', () => {
  const hoje = '2026-11-02';
  const prato = (id: string, soldPerMonth = 0): Prato => ({
    id,
    name: id,
    category: null,
    price: 20,
    cost: 8,
    soldPerMonth,
    active: true,
    priceUpdatedAt: '2026-01-01',
    priceReviewedAt: '2026-01-01',
  });
  const venda = (date: string, items: { menuItemId: string; qty: number }[], over = {}) => ({
    type: 'income' as const,
    status: 'received',
    date,
    items,
    ...over,
  });

  it('soma as unidades dos últimos 30 dias, de todas as vendas', () => {
    const r = aplicarVendidos(
      [prato('arroz'), prato('batata')],
      [
        venda('2026-11-01', [{ menuItemId: 'arroz', qty: 2 }]),
        venda('2026-10-20', [
          { menuItemId: 'arroz', qty: 3 },
          { menuItemId: 'batata', qty: 1 },
        ]),
      ],
      hoje,
    );
    expect(r.map((p) => [p.id, p.soldPerMonth, p.vendidosDasVendas])).toEqual([
      ['arroz', 5, true],
      ['batata', 1, true],
    ]);
  });

  it('vale a janela de 30 dias contando hoje (04/10 entra, 03/10 não)', () => {
    const r = aplicarVendidos(
      [prato('arroz')],
      [
        venda('2026-10-04', [{ menuItemId: 'arroz', qty: 1 }]),
        venda('2026-10-03', [{ menuItemId: 'arroz', qty: 10 }]),
      ],
      hoje,
    );
    expect(r[0].soldPerMonth).toBe(1);
  });

  it('venda cancelada, saída e venda futura não contam', () => {
    const r = aplicarVendidos(
      [prato('arroz')],
      [
        venda('2026-11-01', [{ menuItemId: 'arroz', qty: 1 }]),
        venda('2026-11-01', [{ menuItemId: 'arroz', qty: 9 }], { status: 'cancelled' }),
        venda('2026-11-01', [{ menuItemId: 'arroz', qty: 9 }], { type: 'expense' }),
        venda('2026-11-20', [{ menuItemId: 'arroz', qty: 9 }]),
      ],
      hoje,
    );
    expect(r[0].soldPerMonth).toBe(1);
  });

  it('venda pendente (ex.: repasse da plataforma ainda não caiu) conta: o prato foi vendido', () => {
    const r = aplicarVendidos(
      [prato('arroz')],
      [venda('2026-11-01', [{ menuItemId: 'arroz', qty: 4 }], { status: 'pending' })],
      hoje,
    );
    expect(r[0].soldPerMonth).toBe(4);
  });

  it('com vendas que informam pratos, o prato sem nenhuma venda vale 0 (o número antigo é ignorado)', () => {
    const r = aplicarVendidos(
      [prato('arroz', 99), prato('batata', 50)],
      [venda('2026-11-01', [{ menuItemId: 'arroz', qty: 2 }])],
      hoje,
    );
    expect(r.map((p) => p.soldPerMonth)).toEqual([2, 0]);
  });

  it('sem NENHUMA venda com pratos, mantém o número antigo digitado (transição)', () => {
    const pratos = [prato('arroz', 99)];
    const r = aplicarVendidos(pratos, [venda('2026-11-01', [])], hoje);
    expect(r).toBe(pratos);
    expect(r[0].soldPerMonth).toBe(99);
    expect(r[0].vendidosDasVendas).toBeUndefined();
  });
});

describe('motivoDoQuadrante (reunião 07/12)', () => {
  it('diz as vendas contra o mínimo e a margem contra a média, com os números', () => {
    const t = motivoDoQuadrante({ qtd: 42, margem: 12.5 }, 28, 9.8);
    expect(t).toContain('Vendeu 42 em 30 dias, acima do mínimo de 28');
    expect(t).toMatch(/sobram R\$\s?12,50 por unidade, acima da média de R\$\s?9,80/);
  });
  it('abaixo nos dois', () => {
    const t = motivoDoQuadrante({ qtd: 3, margem: 2 }, 27.3, 9.8);
    expect(t).toContain('abaixo do mínimo de 28');
    expect(t).toContain('abaixo da média');
  });
});
