import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ServerSession } from '@/lib/auth/server-session';
import { adminUser, shopperUser } from '@/test/fixtures';

import en from '../../../../messages/en.json';
import AdminLayout, { generateMetadata } from './layout';

import type { ReactElement } from 'react';

const getServerSession = vi.hoisted(() => vi.fn<() => Promise<ServerSession>>());
const redirect = vi.hoisted(() =>
  vi.fn((target: { href: string; locale: string }) => {
    throw new Error(`NEXT_REDIRECT ${target.locale} ${target.href}`);
  }),
);

vi.mock('@/lib/auth/server-session', () => ({ getServerSession }));
vi.mock('@/i18n/navigation', () => ({
  redirect,
  usePathname: () => '/admin',
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/lib/api/client', () => ({ refreshSession: () => new Promise(() => undefined) }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next-intl/server', async () => (await import('@/test/server-intl')).serverIntl());

const run = (locale = 'en') =>
  AdminLayout({ children: <h1>Overview page</h1>, params: Promise.resolve({ locale }) });

function show(element: ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      {element}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  getServerSession.mockReset();
  redirect.mockClear();
});

describe('AdminLayout guard', () => {
  it('sends a visitor who is not signed in to sign-in, keeping their language', async () => {
    getServerSession.mockResolvedValue({ kind: 'anonymous' });
    await expect(run('ar')).rejects.toThrow('NEXT_REDIRECT ar /sign-in?next=%2Fadmin');
  });

  it('renews an expired session in the browser before rendering anything admin', async () => {
    getServerSession.mockResolvedValue({ kind: 'expired' });
    show(await run());
    expect(screen.getByRole('status')).toHaveTextContent(en.auth.renewing);
    expect(screen.queryByText('Overview page')).not.toBeInTheDocument();
  });

  it('answers 404 to a signed-in customer', async () => {
    getServerSession.mockResolvedValue({ kind: 'signed-in', me: shopperUser });
    await expect(run()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('answers 404 for an unknown locale without asking the API', async () => {
    await expect(run('fr')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(getServerSession).not.toHaveBeenCalled();
  });

  it('renders the admin shell for an admin', async () => {
    getServerSession.mockResolvedValue({ kind: 'signed-in', me: adminUser });
    show(await run());
    expect(screen.getByRole('navigation', { name: en.admin.navLabel })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Overview page' })).toBeInTheDocument();
  });
});

describe('AdminLayout metadata', () => {
  it('names the area and keeps it out of search engines', async () => {
    await expect(generateMetadata({ params: Promise.resolve({ locale: 'ar' }) })).resolves.toEqual({
      title: 'لوحة الإدارة',
      robots: { index: false, follow: false },
    });
  });

  it('is empty for an unknown locale', async () => {
    await expect(generateMetadata({ params: Promise.resolve({ locale: 'fr' }) })).resolves.toEqual(
      {},
    );
  });
});
