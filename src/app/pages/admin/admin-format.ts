import { SUBSCRIPTION_TIER_LABEL } from 'mintly-lib';
import type {
  PlatformRestaurantRow,
  PlatformSubscriptionStatus,
  SubscriptionTier,
} from 'mintly-lib';
import { fmtDateTime, fmtShortDate } from '../../shared/format';

export const SITUACAO_LABEL: Record<PlatformSubscriptionStatus, string> = {
  active: 'Ativa',
  expired: 'Vencida',
  none: 'Nunca assinou',
};

export const SITUACAO_TOM: Record<PlatformSubscriptionStatus, string> = {
  active: 'bg-success/10 text-success',
  expired: 'bg-warning/10 text-warning',
  none: 'bg-muted text-muted-foreground',
};

export function planoLabel(tier: SubscriptionTier): string {
  return SUBSCRIPTION_TIER_LABEL[tier] ?? tier;
}

/** "Ativa até 10/01/2027", "Vencida em 02/12/2026" ou "Nunca assinou". */
export function assinaturaTexto(r: PlatformRestaurantRow): string {
  if (!r.endsAt) return SITUACAO_LABEL.none;
  const dia = fmtShortDate(String(r.endsAt));
  return r.subscriptionStatus === 'active' ? `Ativa até ${dia}` : `Vencida em ${dia}`;
}

export function quando(d: string | Date | null | undefined): string {
  return d ? fmtDateTime(String(d instanceof Date ? d.toISOString() : d)) : '—';
}

export function dia(d: string | Date | null | undefined): string {
  return d ? fmtShortDate(String(d instanceof Date ? d.toISOString() : d)) : '—';
}
