import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { AuthCard } from '@/components/auth/auth-card';
import { SignUpForm } from '@/components/auth/sign-up-form';
import { routing } from '@/i18n/routing';
import { safeNextPath } from '@/lib/auth/next-path';

import type { Metadata } from 'next';

interface SignUpPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string | string[] }>;
}

export async function generateMetadata({ params }: SignUpPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'auth.signUp' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

/** `?next=` is checked here (same-site paths only) before the form ever sees it. */
export default async function SignUpPage({ params, searchParams }: Readonly<SignUpPageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'auth.signUp' });
  const { next } = await searchParams;

  return (
    <AuthCard title={t('title')} subtitle={t('subtitle')}>
      <SignUpForm next={safeNextPath(typeof next === 'string' ? next : null)} />
    </AuthCard>
  );
}
