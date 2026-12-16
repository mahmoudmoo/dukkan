import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { AuthCard } from '@/components/auth/auth-card';
import { SignInForm } from '@/components/auth/sign-in-form';
import { routing } from '@/i18n/routing';
import { safeNextPath } from '@/lib/auth/next-path';

import type { Metadata } from 'next';

interface SignInPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string | string[] }>;
}

export async function generateMetadata({ params }: SignInPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'auth.signIn' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

/** `?next=` is checked here (same-site paths only) before the form ever sees it. */
export default async function SignInPage({ params, searchParams }: Readonly<SignInPageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'auth.signIn' });
  const { next } = await searchParams;

  return (
    <AuthCard title={t('title')} subtitle={t('subtitle')}>
      <SignInForm next={safeNextPath(typeof next === 'string' ? next : null)} />
    </AuthCard>
  );
}
