import { alertaDoCaixa, pontoMenorSaldo, primeiroNegativo } from './fluxo-alerta';

const HOJE = '2026-12-02';
const p = (date: string, balance: number) => ({ date, balance });

describe('alerta e menor saldo da Projeção de caixa (reteste 02/12, item 2)', () => {
  // Hanami: cai abaixo do mínimo em 29/12 (R$ 14.769,98), menor saldo em 01/01 (R$ 11.378,54).
  const proj = [p('2026-12-03', 90_000), p('2026-12-29', 14_769.98), p('2027-01-01', 11_378.54)];
  const critico = { date: '2026-12-29', balance: 14_769.98, threshold: 20_000 };

  it('o ponto é o menor saldo de verdade, com a data (não "dia 27")', () => {
    const ponto = pontoMenorSaldo(p('2027-01-01', 11_378.54), HOJE)!;
    expect(ponto.date).toBe('2027-01-01');
    expect(ponto.caption).toMatch(/menor saldo ~R\$\s?11\.378,54 em 01\/01/);
    expect(ponto.caption).not.toContain('dia ');
  });

  it('caixa apertado: diz quando cai abaixo do mínimo e qual é o menor saldo', () => {
    const a = alertaDoCaixa(proj, p('2027-01-01', 11_378.54), critico, HOJE)!;
    expect(a.negativo).toBe(false);
    expect(a.titulo).toBe('Seu caixa vai ficar apertado em 29/12 (daqui a 27 dias)');
    expect(a.texto).toMatch(/menor saldo do período é cerca de R\$\s?11\.378,54 em 01\/01/);
  });

  it('com horizonte maior e saldo negativo, o alerta diz que fica NEGATIVO', () => {
    const longo = [...proj, p('2027-01-10', -2_000), p('2027-01-15', -35_868.48)];
    expect(primeiroNegativo(longo)?.date).toBe('2027-01-10');
    const a = alertaDoCaixa(longo, p('2027-01-15', -35_868.48), critico, HOJE)!;
    expect(a.negativo).toBe(true);
    expect(a.titulo).toBe('Seu caixa fica negativo em 10/01 (daqui a 39 dias)');
    expect(a.texto).toMatch(/−?-?R\$\s?35\.868,48 em 15\/01/);
  });

  it('sem queda abaixo do mínimo nem negativo: sem alerta', () => {
    expect(alertaDoCaixa(proj, p('2027-01-01', 11_378.54), undefined, HOJE)).toBeNull();
  });

  it('menor saldo hoje não vira ponto no gráfico', () => {
    expect(pontoMenorSaldo(p(HOJE, 5), HOJE)).toBeNull();
  });
});
