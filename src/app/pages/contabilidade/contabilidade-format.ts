import type { AccountingClientRow, AccountingWarning } from 'mintly-lib';
import { formatBRL, fmtMonthLong, fmtShortDate } from '../../shared/format';

export type TomAviso = 'erro' | 'atencao' | 'info';

export interface AvisoTexto {
  texto: string;
  tom: TomAviso;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** Texto curto de cada aviso do painel do escritório (fase 2, parte 7). */
export function textoAviso(w: AccountingWarning): AvisoTexto {
  switch (w.kind) {
    case 'subscriptionInactive':
      return { texto: 'Assinatura do Mintly vencida: não dá para entrar', tom: 'erro' };
    case 'simplesLimitExceeded':
      return {
        texto: `Faturamento de 12 meses (${formatBRL(w.rbt12)}) passou do teto do Simples`,
        tom: 'erro',
      };
    case 'dasDue': {
      const valor = w.estimate == null ? '' : ` (estimativa ${formatBRL(w.estimate)})`;
      const regime = w.regime === 'mei' ? 'DAS do MEI' : 'DAS do Simples';
      return {
        texto: `${regime} de ${fmtMonthLong(w.month)} vence em ${fmtShortDate(w.dueDate)}${valor}`,
        tom: 'atencao',
      };
    }
    case 'simplesCapNear':
      return { texto: `Usou ${pct(w.usedPct)} do teto do Simples em 12 meses`, tom: 'atencao' };
    case 'meiCapNear':
      return { texto: `Usou ${pct(w.usedPct)} do limite anual do MEI`, tom: 'atencao' };
    case 'noMovements':
      return { texto: `Nenhum lançamento em ${fmtMonthLong(w.month)}`, tom: 'atencao' };
    case 'exportPending':
      return { texto: `Planilha de ${fmtMonthLong(w.month)} ainda não baixada`, tom: 'info' };
    case 'regimeNotConfigured':
      return { texto: 'Regime tributário não configurado', tom: 'info' };
  }
}

export const TOM_CLASSE: Record<TomAviso, string> = {
  erro: 'bg-error/10 text-error border-error/20',
  atencao: 'bg-warning/10 text-warning border-warning/30',
  info: 'bg-muted text-muted-foreground border-border',
};

export function centavos(c: number): string {
  return formatBRL(c / 100);
}

/** "15% (mês 4 de 12)" ou "10%" depois do 12º mês pago. */
export function taxaComissao(c: AccountingClientRow['commission']): string {
  const taxa = pct(c.nextRate);
  return c.paidMonths < 12
    ? `${taxa} · ${c.paidMonths} de 12 meses pagos`
    : `${taxa} · ${c.paidMonths} meses pagos`;
}

export function situacaoAssinatura(s: AccountingClientRow['subscription']): string {
  if (s.status === 'active')
    return s.endsAt ? `Ativa até ${fmtShortDate(String(s.endsAt))}` : 'Ativa';
  return s.status === 'expired' ? 'Vencida' : 'Sem assinatura';
}
