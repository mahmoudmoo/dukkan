import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { AdminShell } from '@/components/admin/admin-shell';
import { SessionRenewal } from '@/components/auth/session-renewal';
import { redirect } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { signInHref } from '@/lib/auth/next-path';
import { getServerSession } from '@/lib/auth/server-session';

import type { Metadata } from 'next';
import type { ReactNode } from 'react';

interface AdminLayoutProps {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({
  params,
}: Pick<AdminLayoutProps, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'admin' });
  return { title: t('label'), robots: { index: false, follow: false } };
}

/**
 * Server-side guard for every admin page. The API decides who the visitor is (`GET /me` with the
 * access cookie); nothing admin renders before it said ADMIN:
 * - nobody signed in → sign-in page, then back (`next`);
 * - access cookie expired but a session exists → the browser renews it, then this runs again;
 * - signed in without the ADMIN role → the ordinary 404 page, so the area's existence leaks nothing.
 * The API still checks the role on every admin endpoint; this guard only decides what renders.
 */
export default async function AdminLayout({ children, params }: Readonly<AdminLayoutProps>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const session = await getServerSession();
  if (session.kind === 'anonymous') redirect({ href: signInHref('/admin'), locale });
  if (session.kind === 'expired') return <SessionRenewal />;
  if (session.kind !== 'signed-in' || session.me.role !== 'ADMIN') notFound();

  return <AdminShell>{children}</AdminShell>;
}
