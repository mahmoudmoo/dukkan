import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { OrdersView } from '@/components/admin/orders/orders-view';
import { routing } from '@/i18n/routing';
import { OrderIdSchema } from '@dukkan/shared';

import type { Metadata } from 'next';

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ open?: string | string[] }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'admin.orders' });
  return { title: t('metaTitle') };
}

/** Order management. `?open=<id>` (a link from the overview) opens that order's row. */
export default async function AdminOrdersPage({ params, searchParams }: Readonly<PageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const { open } = await searchParams;
  const openId = OrderIdSchema.safeParse(open);

  return <OrdersView {...(openId.success ? { initialOpenId: openId.data } : {})} />;
}
