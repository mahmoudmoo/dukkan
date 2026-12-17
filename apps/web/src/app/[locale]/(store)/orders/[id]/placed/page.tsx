import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { SignedInOnly } from '@/components/auth/signed-in-only';
import { OrderPlaced } from '@/components/orders/order-placed';
import { routing } from '@/i18n/routing';
import { OrderIdSchema } from '@dukkan/shared';

import type { Metadata } from 'next';

interface OrderPlacedPageProps {
  params: Promise<{ locale: string; id: string }>;
}

export async function generateMetadata({ params }: OrderPlacedPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'orders.placed' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

/** "Order placed" (prototype `s-done-*`), shown after checkout. */
export default async function OrderPlacedPage({ params }: Readonly<OrderPlacedPageProps>) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale) || !OrderIdSchema.safeParse(id).success) notFound();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- static rendering, see layout.tsx
  setRequestLocale(locale);

  return (
    <SignedInOnly>
      <OrderPlaced orderId={id} />
    </SignedInOnly>
  );
}
