import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { CartView } from '@/components/cart/cart-view';
import { routing } from '@/i18n/routing';

import type { Metadata } from 'next';

interface CartPageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: CartPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'cart' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

/** The shopper's cart (prototype `s-cart-*`). The page is static; the cart loads in the browser. */
export default async function CartPage({ params }: Readonly<CartPageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- static rendering, see layout.tsx
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'cart' });

  return (
    <>
      <h1 className="font-display text-[32px] font-black">{t('title')}</h1>
      <CartView />
    </>
  );
}
