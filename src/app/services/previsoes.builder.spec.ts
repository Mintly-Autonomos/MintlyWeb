import {
  AJUSTES_ZERO,
  PASSADO,
  PrevMov,
  addDays,
  ajustesDe,
  alertaDePreco,
  ALAVANCAS_ZERO,
  volumeDoPreco,
  buildBase,
  conciliar,
  simular,
} from './previsoes.builder';

const HOJE = '2026-10-28';

const mov = (over: Partial<PrevMov>): PrevMov => ({
  tipo: 'in',
  date: HOJE,
  valor: 100,
  pendente: false,
  variavel: 0,
  aVista: true,
  lancamento: HOJE,
  prazo: 0,
  naoOperacional: false,
  ...over,
});

describe('buildBase', () => {
  it('o ritmo de vendas conta TUDO o que foi vendido nos últimos 30 dias, inclusive cartão e iFood', () => {
    const base = buildBase(
      [
        mov({ valor: 3000 }),
        mov({ tipo: 'out', valor: 600, variavel: 1 }),
        mov({ tipo: 'out', valor: 300, variavel: 0 }),
        // venda no cartão (repasse em 30 dias), já recebida: entra no ritmo pela data da venda
        mov({
          valor: 600,
          aVista: false,
          prazo: 30,
          date: addDays(HOJE, -1),
          lancamento: addDays(HOJE, -20),
        }),
        // venda no iFood ainda pendente (repasse em 7 dias): também é venda do período
        mov({
          valor: 300,
          pendente: true,
          prazo: 7,
          date: addDays(HOJE, 5),
          lancamento: addDays(HOJE, -2),
        }),
        // vendida antes da janela: fora
        mov({ valor: 9999, date: addDays(HOJE, -PASSADO), lancamento: addDays(HOJE, -PASSADO) }),
      ],
      1000,
      0,
      HOJE,
    );
    expect(base.receitaDia).toBe((3000 + 600 + 300) / PASSADO);
    expect(base.receitaPrazos).toEqual([
      { prazo: 0, porDia: 100 },
      { prazo: 7, porDia: 10 },
      { prazo: 30, porDia: 20 },
    ]);
    expect(base.custoVarDia).toBe(20);
    expect(base.custoFixoDia).toBe(10);
    expect(base.temDados).toBe(true);
  });

  it('empréstimo, aporte e equipamento (não operacional) não entram no ritmo de vendas nem de custos', () => {
    const base = buildBase(
      [
        mov({ valor: 3000 }),
        mov({ valor: 15000, naoOperacional: true }),
        mov({ tipo: 'out', valor: 3850, variavel: 0, naoOperacional: true }),
      ],
      0,
      0,
      HOJE,
    );
    expect(base.receitaDia).toBe(100);
    expect(base.custoFixoDia).toBe(0);
    // mas o dinheiro entrou e saiu de verdade: o caixa realizado continua com eles
    expect(base.realizado[HOJE]).toBe(3000 + 15000 - 3850);
  });

  it('pendente vencido vira amanhã; pendente futuro mantém a data', () => {
    const base = buildBase(
      [
        mov({ pendente: true, date: '2026-10-20', valor: 50 }),
        mov({ pendente: true, date: '2026-11-15', valor: 70 }),
      ],
      0,
      0,
      HOJE,
    );
    expect(base.pendentes.map((p) => p.date)).toEqual(['2026-10-29', '2026-11-15']);
  });

  it('sem lançamentos não tem dados', () => {
    expect(buildBase([], 0, 0, HOJE).temDados).toBe(false);
  });
});

describe('simular: vendas com repasse', () => {
  it('a venda com repasse em 30 dias só vira dinheiro depois do prazo (antes disso estão os repasses pendentes)', () => {
    const base = buildBase([mov({ valor: 3000, aVista: false, prazo: 30 })], 0, 0, HOJE);
    expect(simular(AJUSTES_ZERO, 30, base).resultado.entradas).toBe(0);
    expect(simular(AJUSTES_ZERO, 60, base).resultado.entradas).toBeCloseTo(3000, 6);
    expect(simular(AJUSTES_ZERO, 90, base).resultado.entradas).toBeCloseTo(6000, 6);
    // P.9: pela data da venda, os 30 dias faturam 3.000 mesmo sem o dinheiro ter chegado.
    expect(simular(AJUSTES_ZERO, 30, base).resultado.receita).toBeCloseTo(3000, 6);
  });

  it('à vista entra todo dia; o simulador de preço e volume vale para as duas partes', () => {
    const base = buildBase(
      [mov({ valor: 3000 }), mov({ valor: 3000, aVista: false, prazo: 1 })],
      0,
      0,
      HOJE,
    );
    expect(simular(AJUSTES_ZERO, 30, base).resultado.entradas).toBeCloseTo(3000 + 2900, 6);
    expect(simular({ ...AJUSTES_ZERO, volume: 10 }, 30, base).resultado.entradas).toBeCloseTo(
      (3000 + 2900) * 1.1,
      6,
    );
  });
});

describe('simular: lucro sem o não operacional', () => {
  it('parcela de empréstimo pendente mexe no caixa, mas não no lucro previsto', () => {
    const base = buildBase(
      [
        mov({ valor: 3000 }),
        mov({
          pendente: true,
          tipo: 'out',
          date: addDays(HOJE, 5),
          valor: 1500,
          naoOperacional: true,
          lancamento: addDays(HOJE, -40),
        }),
      ],
      10_000,
      0,
      HOJE,
    );
    const sem = simular(
      AJUSTES_ZERO,
      30,
      buildBase([mov({ valor: 3000 })], 10_000, 0, HOJE),
    ).resultado;
    const com = simular(AJUSTES_ZERO, 30, base).resultado;
    expect(com.lucro).toBe(sem.lucro);
    expect(com.caixaFim).toBe(sem.caixaFim - 1500);
  });
});

describe('simular', () => {
  const base = buildBase(
    [
      mov({ valor: 3000 }),
      mov({ tipo: 'out', valor: 600, variavel: 1 }),
      // lançados antes da janela, com vencimento no futuro: só contam como pendentes
      mov({ pendente: true, date: addDays(HOJE, 10), valor: 1000, lancamento: addDays(HOJE, -40) }),
      mov({
        pendente: true,
        tipo: 'out',
        date: addDays(HOJE, 100),
        valor: 5000,
        lancamento: addDays(HOJE, -40),
      }),
    ],
    2000,
    0,
    HOJE,
  );

  it('soma o ritmo e o que já está lançado dentro do horizonte; ignora o que vence depois', () => {
    const { resultado } = simular(AJUSTES_ZERO, 30, base);
    // 30 dias de ritmo (100/dia) + 1.000 a receber
    expect(resultado.entradas).toBe(4000);
    // P.9: o lucro é pela venda: 3.000 vendidos no período − 600 de custo; o 1.000 a receber é de venda antiga (só caixa).
    expect(resultado.receita).toBe(3000);
    // 30 dias de custo variável (20/dia); a saída de 5.000 vence depois de 30 dias
    expect(resultado.custoVariavel).toBe(600);
    expect(resultado.lucro).toBe(2400);
  });

  it('o horizonte de 90 dias ainda não alcança um vencimento em 100 dias', () => {
    const { resultado } = simular(AJUSTES_ZERO, 90, base);
    expect(resultado.custoFixo).toBe(0);
    expect(resultado.entradas).toBe(10000);
  });

  it('as alavancas mexem só no ritmo, não no que já está lançado', () => {
    const { resultado } = simular({ ...AJUSTES_ZERO, volume: 10 }, 30, base);
    // ritmo 3.000 * 1,10 + 1.000 já lançado
    expect(resultado.entradas).toBe(4300);
    expect(resultado.custoVariavel).toBe(660);
  });

  it('preço e custo afetam receita e custo variável do ritmo', () => {
    expect(simular({ ...AJUSTES_ZERO, preco: 10 }, 30, base).resultado.entradas).toBe(4300);
    expect(simular({ ...AJUSTES_ZERO, custo: -50 }, 30, base).resultado.custoVariavel).toBe(300);
  });

  it('o caixa final parte do saldo de hoje', () => {
    const vazia = buildBase(
      [mov({ pendente: true, date: addDays(HOJE, 5), valor: 500, lancamento: addDays(HOJE, -40) })],
      1000,
      0,
      HOJE,
    );
    const { resultado } = simular(AJUSTES_ZERO, 30, vazia);
    expect(resultado.caixaFim).toBe(1500);
    expect(resultado.caixaMinimo).toBe(1000);
  });

  it('sem dados devolve zeros, sem NaN', () => {
    const { resultado } = simular(AJUSTES_ZERO, 30, buildBase([], 0, 0, HOJE));
    expect(resultado.lucro).toBe(0);
    expect(resultado.margem).toBe(0);
    expect(Number.isNaN(resultado.caixaFim)).toBe(false);
  });
});

describe('contas vencidas: saem do caixa, não do lucro previsto (reteste 18/11, item 9)', () => {
  it('a vencida paga amanhã baixa o caixa, mas não entra no lucro nem nos custos do período', () => {
    const sem = buildBase([mov({ valor: 100 })], 5000, 0, HOJE);
    const com = buildBase(
      [
        mov({ valor: 100 }),
        mov({
          tipo: 'out',
          pendente: true,
          valor: 3000,
          date: addDays(HOJE, -10),
          lancamento: addDays(HOJE, -40),
        }),
      ],
      5000,
      0,
      HOJE,
    );
    const a = simular(AJUSTES_ZERO, 30, sem).resultado;
    const b = simular(AJUSTES_ZERO, 30, com).resultado;
    expect(b.caixaFim).toBeCloseTo(a.caixaFim - 3000, 6);
    expect(b.lucro).toBeCloseTo(a.lucro, 6);
    expect(b.custoFixo).toBeCloseTo(a.custoFixo, 6);
    expect(b.vencidas).toBe(3000);
  });

  it('conta a pagar que ainda vai vencer no horizonte continua no lucro', () => {
    const com = buildBase(
      [mov({ tipo: 'out', pendente: true, valor: 800, date: addDays(HOJE, 10), lancamento: HOJE })],
      0,
      0,
      HOJE,
    );
    const r = simular(AJUSTES_ZERO, 30, com).resultado;
    expect(r.custoFixo).toBe(800);
    expect(r.vencidas).toBe(0);
  });
});

describe('lucro pela venda, caixa pelo dinheiro (P.9)', () => {
  it('o lucro realizado dos últimos 30 dias é pela data da venda; o caixa, pela data do dinheiro', () => {
    const base = buildBase(
      [
        // Vendida há 5 dias, cai na conta daqui a 25 (cartão): é lucro de agora, caixa só depois.
        mov({
          valor: 1000,
          pendente: true,
          aVista: false,
          prazo: 30,
          lancamento: addDays(HOJE, -5),
          date: addDays(HOJE, 25),
        }),
        // Empréstimo recebido ontem: caixa, não lucro.
        mov({
          valor: 5000,
          lancamento: addDays(HOJE, -1),
          date: addDays(HOJE, -1),
          naoOperacional: true,
        }),
        // Conta de luz paga anteontem: sai dos dois.
        mov({ tipo: 'out', valor: 200, lancamento: addDays(HOJE, -2), date: addDays(HOJE, -2) }),
      ],
      0,
      0.1,
      HOJE,
    );
    expect(base.realizadoLucro![addDays(HOJE, -5)]).toBe(900); // 1.000 − 10% de imposto
    expect(base.realizadoLucro![addDays(HOJE, -1)]).toBeUndefined();
    expect(base.realizadoLucro![addDays(HOJE, -2)]).toBe(-200);
    expect(base.realizado[addDays(HOJE, -1)]).toBe(5000);
    expect(base.realizado[addDays(HOJE, -5)]).toBeUndefined();
  });

  it('o imposto da conciliação com o Fluxo segue o caixa', () => {
    const base = buildBase([mov({ valor: 3000, aVista: false, prazo: 30 })], 0, 0.1, HOJE);
    const r = simular(AJUSTES_ZERO, 30, base).resultado;
    expect(r.entradas).toBe(0);
    expect(r.impostosCaixa).toBe(0);
    expect(r.impostos).toBeCloseTo(300, 6);
    expect(conciliar(base, 30, 0).imposto).toBe(0);
  });
});

describe('ajustesDe', () => {
  it('cenário fraco/cheio vira ±25% de vendas', () => {
    expect(ajustesDe({ ...ALAVANCAS_ZERO, cenario: 'fraco' }, 'cenario').volume).toBe(-25);
    expect(ajustesDe({ ...ALAVANCAS_ZERO, cenario: 'cheio' }, 'cenario').volume).toBe(25);
  });
});

describe('alertaDePreco (T8: o alerta não contradiz o simulador)', () => {
  it('margem baixa e +5% aumenta o lucro: sugere o reajuste', () => {
    expect(alertaDePreco({ receita: 40000, margem: 8 }, 255.3)).toBe('reajustar');
  });
  it('margem baixa e +5% reduz o lucro (−R$ 348,03 do reteste): manda revisar custos e pratos', () => {
    expect(alertaDePreco({ receita: 40000, margem: 8 }, -348.03)).toBe('revisar');
    expect(alertaDePreco({ receita: 40000, margem: 8 }, 0)).toBe('revisar');
  });
  it('margem boa ou sem receita: nenhum alerta de preço', () => {
    expect(alertaDePreco({ receita: 40000, margem: 15 }, 500)).toBeNull();
    expect(alertaDePreco({ receita: 0, margem: -100 }, 500)).toBeNull();
  });
});

describe('alavanca de preço com elasticidade (P.6)', () => {
  it('sem cardápio, o padrão é o "dia a dia" (−1,5): +10% de preço tira ~13,3% das vendas', () => {
    expect(volumeDoPreco(10)).toBe(-13.3);
    expect(volumeDoPreco(-10)).toBe(17.1);
    expect(volumeDoPreco(0)).toBe(0);
    expect(ajustesDe({ ...ALAVANCAS_ZERO, preco: 10 }, 'preco')).toEqual({
      preco: 10,
      volume: -13.3,
      custo: 0,
    });
  });

  it('usa a elasticidade dada (a média do cardápio)', () => {
    expect(volumeDoPreco(10, -1.8)).toBe(-15.8);
    expect(ajustesDe({ ...ALAVANCAS_ZERO, preco: 10 }, 'preco', -1.8)).toEqual({
      preco: 10,
      volume: -15.8,
      custo: 0,
    });
  });
});

describe('simular com o DAS fixo do MEI (reteste 22/11, T1)', () => {
  const movs = [mov({ valor: 3000 }), mov({ tipo: 'out', valor: 600, variavel: 1 })];

  it('o imposto é o DAS do período (fixo do mês ÷ 30 por dia), não uma fração da venda', () => {
    const base = buildBase(movs, 2000, 0, HOJE, 81);
    const { resultado } = simular(AJUSTES_ZERO, 30, base);
    expect(resultado.impostos).toBe(81);
    expect(resultado.impostosCaixa).toBe(81);
    expect(resultado.lucro).toBe(2400 - 81);
  });

  it('vender mais não muda o DAS', () => {
    const base = buildBase(movs, 2000, 0, HOJE, 81);
    const { resultado } = simular({ ...AJUSTES_ZERO, volume: 50 }, 60, base);
    expect(resultado.impostos).toBe(162);
  });
});

describe('custos já lançados não contam duas vezes (problemas 23/11, item 1)', () => {
  it('o aluguel do mês que vem já lançado não soma de novo ao ritmo do aluguel', () => {
    // Aluguel de R$ 3.000 pago à vista no último mês (ritmo de R$ 100/dia) e o do mês seguinte já lançado.
    const base = buildBase(
      [
        mov({ valor: 6000 }),
        mov({
          tipo: 'out',
          valor: 3000,
          variavel: 0,
          date: addDays(HOJE, -5),
          lancamento: addDays(HOJE, -5),
        }),
        mov({
          tipo: 'out',
          valor: 3000,
          variavel: 0,
          pendente: true,
          date: addDays(HOJE, 10),
          lancamento: HOJE,
        }),
      ],
      0,
      0,
      HOJE,
    );
    const { resultado } = simular(AJUSTES_ZERO, 30, base);
    // HOJE = 28/10: 3 dias de outubro pelo ritmo (R$ 300) + novembro, que já tem o aluguel lançado (R$ 3.000).
    // Antes: R$ 3.000 do ritmo + R$ 3.000 lançados = R$ 6.000.
    expect(resultado.custoFixo).toBe(3300);
  });

  it('sem conta lançada no mês, vale o ritmo inteiro', () => {
    const base = buildBase(
      [
        mov({
          tipo: 'out',
          valor: 3000,
          variavel: 0,
          date: addDays(HOJE, -5),
          lancamento: addDays(HOJE, -5),
        }),
      ],
      0,
      0,
      HOJE,
    );
    expect(simular(AJUSTES_ZERO, 30, base).resultado.custoFixo).toBe(3000);
  });
});

describe('imposto do Simples sobre a venda bruta (reteste 24/11)', () => {
  it('as vendas previstas vêm sem as taxas, mas o imposto é sobre o bruto', () => {
    // R$ 1.000 vendidos no iFood, R$ 900 entraram (10% de taxa); Simples de 6%.
    const base = buildBase([mov({ valor: 900, bruto: 1000 })], 0, 0.06, HOJE);
    const { resultado } = simular(AJUSTES_ZERO, 30, base);
    expect(resultado.receita).toBe(900);
    // 6% de R$ 1.000 (antes saía 6% de R$ 900 = R$ 54).
    expect(resultado.impostos).toBe(60);
    expect(resultado.lucro).toBe(840);
  });

  it('sem taxa nas vendas, nada muda', () => {
    const base = buildBase([mov({ valor: 1000, bruto: 1000 })], 0, 0.06, HOJE);
    expect(simular(AJUSTES_ZERO, 30, base).resultado.impostos).toBe(60);
  });
});

describe('compras de insumo pendentes (reteste 02/12, item 1)', () => {
  // Hanami: R$ 30 mil vendidos no mês e R$ 10 mil de insumos comprados a prazo (pendentes), com vencimento no
  // horizonte. O ritmo "à vista" de insumos é zero e o que falta lançar no mês também.
  const base = buildBase(
    [
      mov({ valor: 30_000 }),
      mov({
        tipo: 'out',
        valor: 10_000,
        variavel: 1,
        pendente: true,
        aVista: false,
        date: addDays(HOJE, 3),
        lancamento: addDays(HOJE, -2),
      }),
    ],
    0,
    0,
    HOJE,
  );
  const lucro = (a: Partial<typeof AJUSTES_ZERO>) =>
    simular({ ...AJUSTES_ZERO, ...a }, 30, base).resultado.lucro;

  it('a proporção de insumo sobre as vendas conta a compra pendente', () => {
    expect(base.custoVarPct).toBeCloseTo(1 / 3, 6);
  });

  it('custo dos ingredientes +30% tira 30% do insumo das vendas do período', () => {
    // 30 mil de vendas previstas × 1/3 de insumo × 30% = R$ 3.000 a menos (antes: R$ 0,00).
    expect(lucro({}) - lucro({ custo: 30 })).toBeCloseTo(3000, 1);
  });

  it('vender 30% a mais também gasta 30% a mais de ingrediente', () => {
    // +9 mil de vendas − 3 mil de insumo = +6 mil (antes: +9 mil, como se o ingrediente viesse de graça).
    expect(lucro({ volume: 30 }) - lucro({})).toBeCloseTo(6000, 1);
  });

  it('baixar o preço com mais vendas pela elasticidade não sobe o lucro de graça', () => {
    // −20% de preço e +40% de vendas: receita 30 mil × 0,8 × 1,4 = 33,6 mil (+3,6 mil); insumo +40% = +4 mil.
    expect(lucro({ preco: -20, volume: 40 }) - lucro({})).toBeCloseTo(-400, 1);
  });
});
