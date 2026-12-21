import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { AuthCard } from '@/components/auth/auth-card';
import { ResetPasswordForm } from '@/components/auth/reset-password-form';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { PasswordResetConfirmSchema } from '@dukkan/shared';

import type { Metadata } from 'next';

interface ResetPasswordPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ token?: string | string[] }>;
}

/** The token is a secret: the page is never indexed and sends no referrer to other sites. */
export async function generateMetadata({ params }: ResetPasswordPageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'auth.reset' });
  return {
    title: t('metaTitle'),
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

/** Reads `?token=` from the emailed link; a missing or malformed one gets a way to ask again. */
export default async function ResetPasswordPage({
  params,
  searchParams,
}: Readonly<ResetPasswordPageProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'auth.reset' });
  const { token } = await searchParams;
  const valid = PasswordResetConfirmSchema.shape.token.safeParse(token);

  if (!valid.success) {
    return (
      <AuthCard title={t('missingTitle')} subtitle={t('missing')}>
        <Link
          href="/forgot-password"
          className="text-primary text-center text-[13px] font-semibold underline-offset-2 hover:underline"
        >
          {t('requestNew')}
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t('title')} subtitle={t('subtitle')}>
      <ResetPasswordForm token={valid.data} />
    </AuthCard>
  );
}
