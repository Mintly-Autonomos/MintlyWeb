import { computeSubscriptionState, subscriptionPlanPrice } from 'mintly-lib';
import {
  expiryNoticeText,
  employeesLimitText,
  fmtEndsAt,
  formatCents,
  planLabel,
  planPerMonthLabel,
  planSavingCents,
  subscriptionHeadline,
  tierBlurb,
  tierChangeNotice,
  tierLabel,
} from './assinatura.format';

const DAY = 24 * 60 * 60 * 1000;
const NBSP = /\s/g;
const norm = (s: string) => s.replace(NBSP, ' ');

describe('formatCents', () => {
  it('mostra centavos inteiros em reais', () => {
    expect(norm(formatCents(15000))).toBe('R$ 150,00');
    expect(norm(formatCents(42750))).toBe('R$ 427,50');
    expect(norm(formatCents(153000))).toBe('R$ 1.530,00');
  });
});

describe('planLabel', () => {
  it('singular e plural', () => {
    expect(planLabel(1)).toBe('1 mês');
    expect(planLabel(3)).toBe('3 meses');
    expect(planLabel(12)).toBe('12 meses');
  });
});

describe('preço por mês e economia', () => {
  it('3 meses: R$ 189,05 por mês e economiza R$ 29,85', () => {
    const plan = subscriptionPlanPrice(3);
    expect(norm(planPerMonthLabel(plan))).toBe('R$ 189,05 por mês · 90 dias de acesso');
    expect(planSavingCents(plan)).toBe(2985);
  });

  it('12 meses economiza R$ 358,20; 1 mês não economiza nada', () => {
    expect(planSavingCents(subscriptionPlanPrice(12))).toBe(35820);
    expect(planSavingCents(subscriptionPlanPrice(1))).toBe(0);
  });
});

describe('fmtEndsAt', () => {
  it('vazio sem data; dia/mês/ano com data', () => {
    expect(fmtEndsAt(null)).toBe('');
    expect(fmtEndsAt('2026-11-30T15:00:00.000Z')).toBe('30/11/2026');
  });
});

describe('subscriptionHeadline', () => {
  const now = new Date();

  it('sem assinatura: convida a escolher o plano', () => {
    const h = subscriptionHeadline(computeSubscriptionState(null, now));
    expect(h.title).toBe('Escolha seu plano');
    expect(h.subtitle).toContain('por assinatura');
  });

  it('vencida: diz quando terminou', () => {
    const end = new Date(now.getTime() - 5 * DAY);
    const h = subscriptionHeadline(computeSubscriptionState(end, now));
    expect(h.title).toBe('Sua assinatura venceu');
    expect(h.subtitle).toContain(fmtEndsAt(end.toISOString()));
  });

  it('ativa: mostra até quando vale e que renovar soma ao que resta', () => {
    const end = new Date(now.getTime() + 20 * DAY);
    const h = subscriptionHeadline(computeSubscriptionState(end, now));
    expect(h.title).toBe('Sua assinatura');
    expect(h.subtitle).toContain(fmtEndsAt(end.toISOString()));
    expect(h.subtitle).toContain('soma');
  });

  it('ativa: diz o tipo e que trocar de plano começa a contar hoje', () => {
    const end = new Date(now.getTime() + 20 * DAY);
    const h = subscriptionHeadline(computeSubscriptionState(end, now, 'pro'));
    expect(h.subtitle).toContain('Plano Premium ativo até');
    expect(h.subtitle).toContain('trocar de plano começa a contar hoje');
  });
});

describe('tierLabel e tierBlurb', () => {
  it('nomes dos tipos; vazio sem tipo', () => {
    expect(tierLabel('basic')).toBe('Basic');
    expect(tierLabel('pro')).toBe('Premium');
    expect(tierLabel(null)).toBe('');
  });

  it('o diferencial do Premium é a análise aprimorada por IA; o Basic não cita IA', () => {
    expect(tierBlurb('basic')).toBe(
      'Todas as telas e relatórios do Mintly, com as análises calculadas pelo sistema. Até 5 funcionários com acesso.',
    );
    expect(tierBlurb('basic')).not.toContain('IA');
    expect(tierBlurb('pro')).toContain('Tudo do Basic');
    expect(tierBlurb('pro')).toContain('aprimoradas por IA');
    expect(tierBlurb('pro')).toContain('recomendações para cada prato do cardápio');
  });

  it('os dois dizem quantos funcionários têm acesso: Basic 5 e Premium 20 (números da lib)', () => {
    expect(employeesLimitText('basic')).toBe('Até 5 funcionários com acesso.');
    expect(employeesLimitText('pro')).toBe('Até 20 funcionários com acesso.');
    expect(tierBlurb('basic')).toContain('Até 5 funcionários com acesso.');
    expect(tierBlurb('pro')).toContain('Até 20 funcionários com acesso.');
  });
});

describe('tierChangeNotice (troca de tipo não dá desconto e conta de hoje)', () => {
  const now = new Date();
  const active = (tier: 'basic' | 'pro') =>
    computeSubscriptionState(new Date(now.getTime() + 20 * DAY), now, tier);

  it('mesmo tipo: sem aviso', () => {
    expect(tierChangeNotice(active('pro'), 'pro')).toBeNull();
    expect(tierChangeNotice(active('basic'), 'basic')).toBeNull();
  });

  it('vencida ou sem assinatura: sem aviso (não há tempo a perder)', () => {
    expect(
      tierChangeNotice(
        computeSubscriptionState(new Date(now.getTime() - DAY), now, 'pro'),
        'basic',
      ),
    ).toBeNull();
    expect(tierChangeNotice(computeSubscriptionState(null, now), 'pro')).toBeNull();
  });

  it('upgrade: explica a regra e a data que sobrava, sem falar em perder recursos', () => {
    const n = tierChangeNotice(active('basic'), 'pro')!;
    expect(n.title).toBe('Você está mudando do Basic para o Premium');
    expect(n.description).toContain('não dá desconto nem crédito');
    expect(n.description).toContain(fmtEndsAt(active('basic').endsAt));
    expect(n.description).toContain(
      'o Premium começa a contar hoje, não quando o Basic terminaria',
    );
    expect(n.description).not.toContain('perde');
    expect(n.description).toContain('Você passa a poder ter até 20 funcionários ativos.');
  });

  it('downgrade: mesma regra, avisa que perde os recursos do Premium e o que acontece com funcionários acima do limite', () => {
    const n = tierChangeNotice(active('pro'), 'basic')!;
    expect(n.title).toBe('Você está mudando do Premium para o Basic');
    expect(n.description).toContain(
      'o Basic começa a contar hoje, não quando o Premium terminaria',
    );
    expect(n.description).toContain('Você perde os recursos do Premium');
    expect(n.description).toContain('O Basic permite até 5 funcionários ativos');
    expect(n.description).toContain('os mais recentes ficam inativos');
    expect(n.description).toContain('nada é apagado');
    expect(n.description).toContain('reativa quem quiser quando houver vaga');
  });
});

describe('expiryNoticeText (aviso 3 dias antes)', () => {
  const now = new Date();
  const state = (days: number) =>
    computeSubscriptionState(new Date(now.getTime() + days * DAY - 1000), now);

  it('sem aviso quando falta muito, quando venceu ou quando nunca assinou', () => {
    expect(expiryNoticeText(state(10))).toBeNull();
    expect(expiryNoticeText(state(4))).toBeNull();
    expect(
      expiryNoticeText(computeSubscriptionState(new Date(now.getTime() - DAY), now)),
    ).toBeNull();
    expect(expiryNoticeText(computeSubscriptionState(null, now))).toBeNull();
  });

  it('a 3 dias e a 2 dias avisa no plural', () => {
    expect(expiryNoticeText(state(3))?.title).toBe('Sua assinatura vence em 3 dias');
    expect(expiryNoticeText(state(2))?.title).toBe('Sua assinatura vence em 2 dias');
  });

  it('faltando menos de um dia avisa "1 dia"', () => {
    const s = computeSubscriptionState(new Date(now.getTime() + 3 * 60 * 60 * 1000), now);
    expect(expiryNoticeText(s)?.title).toBe('Sua assinatura vence em 1 dia');
  });

  it('a descrição diz a data e que renovar soma ao que resta', () => {
    const text = expiryNoticeText(state(2));
    expect(text?.description).toContain('Renove agora');
    expect(text?.description).toContain('soma o novo período');
    expect(text?.description).toContain('trocar de plano começa a contar hoje');
  });
});
