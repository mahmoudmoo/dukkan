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

/** Shop time zone: an order placed late at night belongs to the day it was in Cairo. */
const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** A calendar date in both languages, as in the prototype's order list: `2026-12-14`. */
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}
