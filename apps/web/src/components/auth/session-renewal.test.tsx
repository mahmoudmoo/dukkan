import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { SessionRenewal } from './session-renewal';

const router = { refresh: vi.fn(), replace: vi.fn() };
const refreshSession = vi.hoisted(() => vi.fn<() => Promise<boolean>>());

vi.mock('@/lib/api/client', () => ({ refreshSession }));
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/admin/orders',
  useRouter: () => router,
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

beforeEach(() => {
  router.refresh.mockClear();
  router.replace.mockClear();
  refreshSession.mockReset();
});

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('SessionRenewal (%s)', (locale, messages) => {
  it('renews the session and renders the page again', async () => {
    refreshSession.mockResolvedValue(true);
    renderWithIntl(<SessionRenewal />, locale);
    expect(screen.getByRole('status')).toHaveTextContent(messages.auth.renewing);
    expect(screen.getByRole('link', { name: messages.auth.signIn.submit })).toHaveAttribute(
      'href',
      '/sign-in?next=%2Fadmin%2Forders',
    );
    await waitFor(() => {
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('sends the visitor to sign in and back when the session is over', async () => {
    refreshSession.mockResolvedValue(false);
    renderWithIntl(<SessionRenewal />, locale);
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/sign-in?next=%2Fadmin%2Forders');
    });
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('does nothing once it is gone', async () => {
    let finish: (renewed: boolean) => void = () => undefined;
    refreshSession.mockReturnValue(
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
    );
    const { unmount } = renderWithIntl(<SessionRenewal />, locale);
    unmount();
    finish(true);
    await Promise.resolve();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
