import { formatBRL } from '../../shared/format';
import { quandoTexto } from '../../shared/quando';

/**
 * Alerta e ponto de "menor saldo" da Projeção de caixa (reteste 02/12, item 2). O ponto antes era o PRIMEIRO dia
 * abaixo do caixa mínimo (o que a API manda no insight) com o rótulo "menor saldo" e "dia 27" (a contagem de dias,
 * que se confundia com a data). Agora o ponto é o menor saldo de verdade, com a data, e o alerta diz quando o caixa
 * fica negativo. Pura.
 */
export interface PontoSaldo {
  date: string;
  balance: number;
}

export interface DiaCritico {
  date: string;
  balance: number;
  threshold: number;
}

export interface AlertaCaixa {
  titulo: string;
  texto: string;
  negativo: boolean;
}

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Primeiro dia da projeção com saldo abaixo de zero. */
export function primeiroNegativo(projection: PontoSaldo[]): PontoSaldo | null {
  return projection.find((p) => p.balance < 0) ?? null;
}

/** O ponto do menor saldo no gráfico (só quando há alerta e ele cai num dia futuro). */
export function pontoMenorSaldo(
  menor: PontoSaldo,
  hoje: string,
): { date: string; caption: string; negativo: boolean } | null {
  if (menor.date <= hoje) return null;
  return {
    date: menor.date,
    caption: `menor saldo ~${formatBRL(menor.balance)} em ${ddmm(menor.date)}`,
    negativo: menor.balance < 0,
  };
}

export function alertaDoCaixa(
  projection: PontoSaldo[],
  menor: PontoSaldo,
  critico: DiaCritico | undefined,
  hoje: string,
): AlertaCaixa | null {
  const neg = primeiroNegativo(projection);
  const fimMenor = ` O menor saldo do período é cerca de ${formatBRL(menor.balance)} ${quandoTexto(menor.date, hoje)}.`;
  if (neg) {
    return {
      negativo: true,
      titulo:
        neg.date <= hoje
          ? 'Seu caixa está negativo hoje'
          : `Seu caixa fica negativo ${quandoTexto(neg.date, hoje)}`,
      texto:
        'Com as contas já lançadas, o saldo passa para baixo de zero.' +
        fimMenor +
        ' Antecipe recebimentos, renegocie prazos ou adie compras antes disso.',
    };
  }
  if (!critico) return null;
  const saldo = formatBRL(critico.balance);
  const minimo = formatBRL(critico.threshold);
  const extra = menor.date !== critico.date ? fimMenor : '';
  if (critico.date <= hoje) {
    return {
      negativo: false,
      titulo: 'Seu caixa já está abaixo do mínimo hoje',
      texto: `O saldo está em cerca de ${saldo}, abaixo do caixa mínimo de ${minimo}.${extra} Considere antecipar recebimentos ou renegociar prazos.`,
    };
  }
  const quando = quandoTexto(critico.date, hoje);
  return {
    negativo: false,
    titulo: `Seu caixa vai ficar apertado ${quando}`,
    texto: `Várias contas vencem juntas e seu caixa deve cair para cerca de ${saldo} ${quando}, abaixo do caixa mínimo de ${minimo}.${extra} Considere antecipar recebimentos ou renegociar prazos.`,
  };
}
