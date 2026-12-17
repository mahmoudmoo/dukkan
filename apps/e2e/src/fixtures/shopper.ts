import { randomUUID } from 'node:crypto';

import { expect, type Page } from '@playwright/test';

import { E2E } from '../env';

const ORIGIN = { origin: E2E.webUrl };
const CART_WRITE = { ...ORIGIN, 'X-Requested-With': 'dukkan' };

/**
 * Signs the page's browser in as a fresh shopper holding one unit of `slug` in the cart. Fresh
 * per test, so the order list starts empty and parallel projects never share a cart.
 */
export async function freshShopperWith(page: Page, slug: string): Promise<void> {
  const product = await page.request.get(`/api/products/${slug}`);
  expect(product.ok(), `read ${slug}`).toBe(true);
  const { id } = (await product.json()) as { id: string };
  const signup = await page.request.post('/api/auth/signup', {
    data: {
      name: 'Checkout E2E',
      email: `checkout-${randomUUID()}@e2e.dukkan.test`,
      password: 'e2e-checkout-password',
    },
    headers: ORIGIN,
  });
  expect(signup.status(), 'sign up').toBe(201);
  const add = await page.request.post('/api/cart/items', {
    data: { productId: id, quantity: 1 },
    headers: CART_WRITE,
  });
  expect(add.status(), 'add to the cart').toBe(200);
}
