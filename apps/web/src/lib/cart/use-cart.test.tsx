import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { api, cartLine, cartWith, shopperUser } from '@/test/fixtures';
import { server } from '@/test/msw/server';

import { useSignIn } from '../auth/session';
import { CART_KEY, useAddToCart, useCart, useRemoveFromCart, useSetCartQuantity } from './use-cart';

import type { ReactNode } from 'react';

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  }
  return { queryClient, wrapper };
}

const twoBuds = cartWith([cartLine({ quantity: 2 })]);
const failure = () =>
  HttpResponse.json(
    { error: { code: 'INTERNAL', message: 'x', requestId: 'r1' } },
    { status: 500 },
  );

describe('useCart', () => {
  it('reads the cart', async () => {
    server.use(http.get(api('/cart'), () => HttpResponse.json(twoBuds)));
    const { wrapper } = setup();
    const { result } = renderHook(() => useCart(), { wrapper });
    await waitFor(() => {
      expect(result.current.data).toEqual(twoBuds);
    });
  });
});

describe('cart writes', () => {
  it('send the CSRF header and show the change before the API answers', async () => {
    let header: string | null = null;
    let body: unknown;
    const gate: { open?: () => void } = {};
    const answered = new Promise<void>((resolve) => {
      gate.open = resolve;
    });
    server.use(
      http.patch(api('/cart/items/p-buds'), async ({ request }) => {
        header = request.headers.get('X-Requested-With');
        body = await request.json();
        await answered;
        return HttpResponse.json(cartWith([cartLine({ quantity: 3 })]));
      }),
    );
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(CART_KEY, twoBuds);
    const { result } = renderHook(() => useSetCartQuantity(), { wrapper });
    act(() => {
      result.current.mutate({ productId: 'p-buds', quantity: 3 });
    });
    await waitFor(() => {
      expect(queryClient.getQueryData(CART_KEY)).toMatchObject({ itemCount: 3 });
    });
    expect(result.current.isSuccess).toBe(false);
    gate.open?.();
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(header).toBe('dukkan');
    expect(body).toEqual({ quantity: 3 });
  });

  it('put the cart back when the API refuses', async () => {
    server.use(http.delete(api('/cart/items/p-buds'), failure));
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(CART_KEY, twoBuds);
    const { result } = renderHook(() => useRemoveFromCart(), { wrapper });
    act(() => {
      result.current.mutate('p-buds');
    });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(queryClient.getQueryData(CART_KEY)).toEqual(twoBuds);
  });

  it('add to an empty cache and keep the API answer', async () => {
    const answer = cartWith([cartLine({ quantity: 1 })]);
    let body: unknown;
    server.use(
      http.post(api('/cart/items'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(answer);
      }),
    );
    const { queryClient, wrapper } = setup();
    const { result } = renderHook(() => useAddToCart(), { wrapper });
    act(() => {
      result.current.mutate({ productId: 'p-buds', quantity: 1 });
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(body).toEqual({ productId: 'p-buds', quantity: 1 });
    expect(queryClient.getQueryData(CART_KEY)).toEqual(answer);
  });
});

describe('signing in', () => {
  it('refetches the cart, which the API has just merged into the account', async () => {
    let reads = 0;
    server.use(
      http.get(api('/cart'), () => {
        reads += 1;
        return HttpResponse.json(reads === 1 ? twoBuds : cartWith([cartLine({ quantity: 5 })]));
      }),
      http.post(api('/auth/login'), () => HttpResponse.json({ user: shopperUser })),
    );
    const { wrapper } = setup();
    const { result } = renderHook(() => ({ cart: useCart(), signIn: useSignIn() }), { wrapper });
    await waitFor(() => {
      expect(result.current.cart.data?.itemCount).toBe(2);
    });
    await act(async () => {
      await result.current.signIn.mutateAsync({ email: shopperUser.email, password: 'pw' });
    });
    await waitFor(() => {
      expect(result.current.cart.data?.itemCount).toBe(5);
    });
  });
});
