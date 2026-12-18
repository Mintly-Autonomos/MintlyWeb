import { centavos, situacaoAssinatura, taxaComissao, textoAviso } from './contabilidade-format';

describe('textos do painel do escritório', () => {
  it('cada aviso tem texto e tom (erro, atenção ou informação)', () => {
    expect(textoAviso({ kind: 'subscriptionInactive' }).tom).toBe('erro');
    expect(textoAviso({ kind: 'simplesLimitExceeded', rbt12: 5_000_000 })).toEqual({
      texto: expect.stringContaining('passou do teto do Simples'),
      tom: 'erro',
    });
    expect(
      textoAviso({
        kind: 'dasDue',
        month: '2026-11',
        dueDate: '2026-12-20',
        regime: 'simples',
        estimate: 1234.5,
      }),
    ).toEqual({
      texto: expect.stringMatching(
        /^DAS do Simples de Novembro\/2026 vence em 20\/12\/2026 \(estimativa R\$\s1\.234,50\)$/,
      ),
      tom: 'atencao',
    });
    expect(
      textoAviso({
        kind: 'dasDue',
        month: '2026-11',
        dueDate: '2026-12-20',
        regime: 'mei',
        estimate: null,
      }).texto,
    ).toBe('DAS do MEI de Novembro/2026 vence em 20/12/2026');
    expect(textoAviso({ kind: 'simplesCapNear', usedPct: 0.834, rbt12: 4_000_000 }).texto).toBe(
      'Usou 83% do teto do Simples em 12 meses',
    );
    expect(textoAviso({ kind: 'meiCapNear', usedPct: 0.9, yearToDateRevenue: 72_900 }).texto).toBe(
      'Usou 90% do limite anual do MEI',
    );
    expect(textoAviso({ kind: 'noMovements', month: '2026-11' }).texto).toBe(
      'Nenhum lançamento em Novembro/2026',
    );
    expect(textoAviso({ kind: 'exportPending', month: '2026-11' })).toEqual({
      texto: 'Planilha de Novembro/2026 ainda não baixada',
      tom: 'info',
    });
    expect(textoAviso({ kind: 'regimeNotConfigured' }).tom).toBe('info');
  });

  it('comissão: 15% até o 12º mês pago, depois 10%', () => {
    expect(taxaComissao({ paidMonths: 4, nextRate: 0.15, totalCents: 0 })).toBe(
      '15% · 4 de 12 meses pagos',
    );
    expect(taxaComissao({ paidMonths: 14, nextRate: 0.1, totalCents: 0 })).toBe(
      '10% · 14 meses pagos',
    );
    expect(centavos(19_000)).toMatch(/^R\$\s190,00$/);
  });

  it('situação da assinatura do cliente', () => {
    expect(
      situacaoAssinatura({
        status: 'active',
        endsAt: '2027-01-10T00:00:00.000Z' as never,
        tier: 'basic',
      }),
    ).toBe('Ativa até 10/01/2027');
    expect(situacaoAssinatura({ status: 'active', endsAt: null, tier: 'basic' })).toBe('Ativa');
    expect(situacaoAssinatura({ status: 'expired', endsAt: null, tier: 'basic' })).toBe('Vencida');
    expect(situacaoAssinatura({ status: 'none', endsAt: null, tier: 'basic' })).toBe(
      'Sem assinatura',
    );
  });
});
