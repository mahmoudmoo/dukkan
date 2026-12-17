import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { OverviewView } from '@/components/admin/overview/overview-view';
import { routing } from '@/i18n/routing';

import type { Metadata } from 'next';

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'admin.overview' });
  return { title: t('metaTitle') };
}

/** Today's numbers and the newest orders (the admin shell checks the role). */
export default async function AdminOverviewPage({ params }: Readonly<PageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  return <OverviewView />;
}
