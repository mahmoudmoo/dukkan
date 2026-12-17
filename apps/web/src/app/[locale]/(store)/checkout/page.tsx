import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { SignedInOnly } from '@/components/auth/signed-in-only';
import { CheckoutView } from '@/components/checkout/checkout-view';
import { routing } from '@/i18n/routing';

import type { Metadata } from 'next';

interface CheckoutPageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: CheckoutPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'checkout' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

/** Checkout (prototype `s-checkout-*`), for signed-in shoppers only. */
export default async function CheckoutPage({ params }: Readonly<CheckoutPageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- static rendering, see layout.tsx
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'checkout' });

  return (
    <>
      <h1 className="font-display text-[32px] font-black">{t('title')}</h1>
      <SignedInOnly>
        <CheckoutView />
      </SignedInOnly>
    </>
  );
}
