import type { Locale } from '@/i18n/routing';

/** Western digits with thousands separators in both languages (Standards §11): `1,299`. */
const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

/** A price in whole Egyptian pounds: `EGP 1,299` in English, `1,299 ج.م` in Arabic. */
export function formatPrice(egp: number, locale: Locale): string {
  const amount = formatNumber(egp);
  return locale === 'ar' ? `${amount} ج.م` : `EGP ${amount}`;
}

/** The yellow sale badge: `-15%`. */
export function formatDiscount(percent: number): string {
  return `-${formatNumber(percent)}%`;
}
