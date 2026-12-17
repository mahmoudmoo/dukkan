import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { api, shopperUser } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { router } from '@/test/navigation';
import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { SignedInOnly } from './signed-in-only';

vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation('/orders'));

beforeEach(() => {
  router.replace.mockClear();
});

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('SignedInOnly (%s)', (locale, messages) => {
  it('shows its content to a signed-in shopper', async () => {
    server.use(http.get(api('/me'), () => HttpResponse.json(shopperUser)));
    renderWithIntl(<SignedInOnly>secret orders</SignedInOnly>, locale);
    expect(screen.getByRole('status')).toHaveTextContent(messages.auth.guard.checking);
    expect(await screen.findByText('secret orders')).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('sends a signed-out visitor to sign in and back, without showing the content', async () => {
    renderWithIntl(<SignedInOnly>secret orders</SignedInOnly>, locale);
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/sign-in?next=%2Forders');
    });
    expect(screen.queryByText('secret orders')).not.toBeInTheDocument();
  });

  it('offers a retry when the session cannot be checked', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get(api('/me'), () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json(
              { error: { code: 'INTERNAL_ERROR', message: 'x', requestId: 'r1' } },
              { status: 500 },
            )
          : HttpResponse.json(shopperUser);
      }),
    );
    renderWithIntl(<SignedInOnly>secret orders</SignedInOnly>, locale);
    expect(await screen.findByText(messages.auth.guard.error)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    expect(await screen.findByText('secret orders')).toBeInTheDocument();
  });
});
