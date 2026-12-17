import { ConflictException, NotFoundException } from '@nestjs/common';

import { CART_MAX_LINES, ErrorCode } from '@dukkan/shared';

import { Clock } from '../common/time/clock';
import { CartService, isAvailable, mergeLines, newCartId, toCart } from './cart.service';

import type { CartLineRecord, CartRepository } from './cart.repository';

const NOW = new Date('2026-12-16T10:00:00.000Z');
const THIRTY_DAYS_AGO = new Date('2026-11-16T10:00:00.000Z');

function line(overrides: Partial<CartLineRecord> = {}): CartLineRecord {
  return {
    productId: 'p1',
    slug: 'mat',
    nameAr: 'مات',
    nameEn: 'Mat',
    imageUrl: '/seed/mat.jpg',
    priceEgp: 100,
    compareAtPriceEgp: null,
    stock: 5,
    active: true,
    quantity: 1,
    ...overrides,
  };
}

function makeService(overrides: Partial<Record<keyof CartRepository, jest.Mock>> = {}) {
  const repository = {
    findGuestCartId: jest.fn().mockResolvedValue(null),
    findUserCartId: jest.fn().mockResolvedValue(null),
    ensureUserCart: jest.fn().mockResolvedValue('user-cart'),
    createGuestCart: jest.fn().mockResolvedValue(undefined),
    lines: jest.fn().mockResolvedValue([]),
    findProduct: jest.fn().mockResolvedValue({ id: 'p1', active: true, stock: 5 }),
    findLineQuantity: jest.fn().mockResolvedValue(null),
    countLines: jest.fn().mockResolvedValue(0),
    setLine: jest.fn().mockResolvedValue(undefined),
    deleteLine: jest.fn().mockResolvedValue(undefined),
    clear: jest.fn().mockResolvedValue(undefined),
    mergeInto: jest.fn().mockResolvedValue(undefined),
    deleteGuestCart: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockReturnValue(NOW);
  return { service: new CartService(repository as unknown as CartRepository, clock), repository };
}

async function errorCode(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return ((error as NotFoundException).getResponse() as { code: string }).code;
  }
  throw new Error('expected a rejection');
}

describe('newCartId', () => {
  it('returns 22 base64url characters, different every time', () => {
    const a = newCartId();
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(newCartId()).not.toBe(a);
  });
});

describe('isAvailable', () => {
  it('needs the product listed and in stock', () => {
    expect(isAvailable({ active: true, stock: 1 })).toBe(true);
    expect(isAvailable({ active: false, stock: 1 })).toBe(false);
    expect(isAvailable({ active: true, stock: 0 })).toBe(false);
  });
});

describe('toCart', () => {
  it('prices lines now, keeps unavailable lines out of the subtotal and caps stock at 10', () => {
    const cart = toCart([
      line({ quantity: 2, stock: 99, compareAtPriceEgp: 150 }),
      line({ productId: 'p2', priceEgp: 40, quantity: 3, active: false }),
      line({ productId: 'p3', priceEgp: 70, quantity: 1, stock: 0 }),
    ]);

    expect(cart.items[0]).toEqual({
      productId: 'p1',
      slug: 'mat',
      nameAr: 'مات',
      nameEn: 'Mat',
      imageUrl: '/seed/mat.jpg',
      unitPriceEgp: 100,
      compareAtPriceEgp: 150,
      quantity: 2,
      stock: 10,
      lineTotalEgp: 200,
      available: true,
    });
    expect(cart.items.map((item) => item.available)).toEqual([true, false, false]);
    expect(cart.subtotalEgp).toBe(200);
    expect(cart.itemCount).toBe(6);
  });

  it('is empty for no lines', () => {
    expect(toCart([])).toEqual({ items: [], subtotalEgp: 0, itemCount: 0 });
  });
});

describe('mergeLines', () => {
  it('adds quantities of the same product, capped at 10 and at the stock', () => {
    const merged = mergeLines(
      [
        line({ productId: 'a', quantity: 3, stock: 20 }),
        line({ productId: 'b', quantity: 8, stock: 20 }),
        line({ productId: 'c', quantity: 4, stock: 5 }),
      ],
      new Map([
        ['a', 2],
        ['b', 5],
        ['c', 4],
      ]),
    );
    expect(merged).toEqual([
      { productId: 'a', quantity: 5 },
      { productId: 'b', quantity: 10 },
      { productId: 'c', quantity: 5 },
    ]);
  });

  it('keeps an unavailable line whole (capped at 10) so nothing is lost', () => {
    const merged = mergeLines(
      [
        line({ productId: 'a', quantity: 9, stock: 0 }),
        line({ productId: 'b', quantity: 2, active: false }),
      ],
      new Map([['a', 4]]),
    );
    expect(merged).toEqual([
      { productId: 'a', quantity: 10 },
      { productId: 'b', quantity: 2 },
    ]);
  });

  it('adds new products only while the account cart has room', () => {
    const full = new Map(
      Array.from({ length: CART_MAX_LINES - 1 }, (_, i) => [`u${i}`, 1] as const),
    );
    const merged = mergeLines(
      [
        line({ productId: 'new1' }),
        line({ productId: 'new2' }),
        line({ productId: 'u0', quantity: 2 }),
      ],
      full,
    );
    expect(merged).toEqual([
      { productId: 'new1', quantity: 1 },
      { productId: 'u0', quantity: 3 },
    ]);
  });
});

describe('CartService', () => {
  describe('view', () => {
    it('shows the account cart and never touches the cookie', async () => {
      const { service, repository } = makeService({
        findUserCartId: jest.fn().mockResolvedValue('user-cart'),
        lines: jest.fn().mockResolvedValue([line()]),
      });

      const result = await service.view({ userId: 'u1', guestCartId: 'ignored' });

      expect(repository.findUserCartId).toHaveBeenCalledWith('u1');
      expect(repository.findGuestCartId).not.toHaveBeenCalled();
      expect(repository.lines).toHaveBeenCalledWith('user-cart');
      expect(result.cart.itemCount).toBe(1);
      expect(result).not.toHaveProperty('guestCartId');
    });

    it('looks a guest cart up only within the last 30 days and does not refresh the cookie', async () => {
      const { service, repository } = makeService({
        findGuestCartId: jest.fn().mockResolvedValue('g1'),
      });

      const result = await service.view({ guestCartId: 'g1' });

      expect(repository.findGuestCartId).toHaveBeenCalledWith('g1', THIRTY_DAYS_AGO);
      expect(result).not.toHaveProperty('guestCartId');
    });

    it('clears a guest cookie that points at no cart', async () => {
      const { service } = makeService();
      await expect(service.view({ guestCartId: 'gone' })).resolves.toEqual({
        cart: { items: [], subtotalEgp: 0, itemCount: 0 },
        guestCartId: null,
      });
    });

    it('returns an empty cart and no cookie change for a new guest or an account with no cart', async () => {
      const { service } = makeService();
      await expect(service.view({})).resolves.toEqual({ cart: toCart([]) });
      await expect(service.view({ userId: 'u1' })).resolves.toEqual({ cart: toCart([]) });
    });
  });

  describe('addItem', () => {
    it('creates a guest cart on the first write and sets the cookie to it', async () => {
      const { service, repository } = makeService();

      const result = await service.addItem({}, { productId: 'p1', quantity: 2 });

      const [createdId] = repository.createGuestCart.mock.lastCall as [string];
      expect(createdId).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(repository.setLine).toHaveBeenCalledWith(createdId, 'p1', 2);
      expect(result.guestCartId).toBe(createdId);
    });

    it("reuses the guest's cart and re-sets the cookie", async () => {
      const { service, repository } = makeService({
        findGuestCartId: jest.fn().mockResolvedValue('g1'),
      });

      const result = await service.addItem({ guestCartId: 'g1' }, { productId: 'p1', quantity: 1 });

      expect(repository.createGuestCart).not.toHaveBeenCalled();
      expect(repository.setLine).toHaveBeenCalledWith('g1', 'p1', 1);
      expect(result.guestCartId).toBe('g1');
    });

    it('starts a new guest cart when the cookie points at an expired one', async () => {
      const { service, repository } = makeService();

      const result = await service.addItem(
        { guestCartId: 'old' },
        { productId: 'p1', quantity: 1 },
      );

      expect(repository.createGuestCart).toHaveBeenCalledTimes(1);
      expect(result.guestCartId).not.toBe('old');
    });

    it("writes to the account's cart and never sets a cookie for a signed-in shopper", async () => {
      const { service, repository } = makeService();

      const result = await service.addItem(
        { userId: 'u1', guestCartId: 'g1' },
        { productId: 'p1', quantity: 1 },
      );

      expect(repository.ensureUserCart).toHaveBeenCalledWith('u1', expect.any(String));
      expect(repository.setLine).toHaveBeenCalledWith('user-cart', 'p1', 1);
      expect(result).not.toHaveProperty('guestCartId');
    });

    it('adds to an existing line, capped at 10 and at the stock', async () => {
      const { service, repository } = makeService({
        findUserCartId: jest.fn().mockResolvedValue('user-cart'),
        findLineQuantity: jest.fn().mockResolvedValue(8),
        findProduct: jest.fn().mockResolvedValue({ id: 'p1', active: true, stock: 50 }),
      });
      await service.addItem({ userId: 'u1' }, { productId: 'p1', quantity: 5 });
      expect(repository.setLine).toHaveBeenLastCalledWith('user-cart', 'p1', 10);

      repository.findProduct.mockResolvedValue({ id: 'p1', active: true, stock: 3 });
      repository.findLineQuantity.mockResolvedValue(null);
      await service.addItem({ userId: 'u1' }, { productId: 'p1', quantity: 5 });
      expect(repository.setLine).toHaveBeenLastCalledWith('user-cart', 'p1', 3);
    });

    it('lets a full cart add to a product it already holds', async () => {
      const { service, repository } = makeService({
        findLineQuantity: jest.fn().mockResolvedValue(1),
        countLines: jest.fn().mockResolvedValue(CART_MAX_LINES),
      });
      await service.addItem({ userId: 'u1' }, { productId: 'p1', quantity: 1 });
      expect(repository.setLine).toHaveBeenCalledWith('user-cart', 'p1', 2);
    });

    it('refuses a 31st product with CART_FULL', async () => {
      const { service, repository } = makeService({
        countLines: jest.fn().mockResolvedValue(CART_MAX_LINES),
      });
      const attempt = service.addItem({ userId: 'u1' }, { productId: 'p1', quantity: 1 });
      await expect(attempt).rejects.toBeInstanceOf(ConflictException);
      await expect(
        errorCode(service.addItem({ userId: 'u1' }, { productId: 'p1', quantity: 1 })),
      ).resolves.toBe(ErrorCode.CART_FULL);
      expect(repository.setLine).not.toHaveBeenCalled();
    });

    it('refuses unknown and hidden products with PRODUCT_NOT_FOUND', async () => {
      const { service, repository } = makeService({
        findProduct: jest.fn().mockResolvedValue(null),
      });
      await expect(errorCode(service.addItem({}, { productId: 'p1', quantity: 1 }))).resolves.toBe(
        ErrorCode.PRODUCT_NOT_FOUND,
      );
      repository.findProduct.mockResolvedValue({ id: 'p1', active: false, stock: 5 });
      await expect(service.addItem({}, { productId: 'p1', quantity: 1 })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repository.createGuestCart).not.toHaveBeenCalled();
    });

    it('refuses a sold-out product with OUT_OF_STOCK', async () => {
      const { service } = makeService({
        findProduct: jest.fn().mockResolvedValue({ id: 'p1', active: true, stock: 0 }),
      });
      await expect(errorCode(service.addItem({}, { productId: 'p1', quantity: 1 }))).resolves.toBe(
        ErrorCode.OUT_OF_STOCK,
      );
    });
  });

  describe('setQuantity', () => {
    const inCart = () => ({
      findGuestCartId: jest.fn().mockResolvedValue('g1'),
      findLineQuantity: jest.fn().mockResolvedValue(2),
    });

    it('sets the quantity, capped at the stock', async () => {
      const { service, repository } = makeService({
        ...inCart(),
        findProduct: jest.fn().mockResolvedValue({ id: 'p1', active: true, stock: 4 }),
      });

      const result = await service.setQuantity({ guestCartId: 'g1' }, 'p1', 7);

      expect(repository.setLine).toHaveBeenCalledWith('g1', 'p1', 4);
      expect(result.guestCartId).toBe('g1');
    });

    it('removes the line for 0, even when the product is gone', async () => {
      const { service, repository } = makeService({
        ...inCart(),
        findProduct: jest.fn().mockResolvedValue(null),
      });

      await service.setQuantity({ guestCartId: 'g1' }, 'p1', 0);

      expect(repository.deleteLine).toHaveBeenCalledWith('g1', 'p1');
      expect(repository.findProduct).not.toHaveBeenCalled();
    });

    it('refuses a product that is not in the cart, or a shopper with no cart', async () => {
      const { service, repository } = makeService({
        findGuestCartId: jest.fn().mockResolvedValue('g1'),
      });
      await expect(errorCode(service.setQuantity({ guestCartId: 'g1' }, 'p1', 1))).resolves.toBe(
        ErrorCode.PRODUCT_NOT_FOUND,
      );
      await expect(service.setQuantity({}, 'p1', 1)).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.setLine).not.toHaveBeenCalled();
    });

    it('refuses a raise on a product that sold out or was hidden', async () => {
      const { service, repository } = makeService({
        ...inCart(),
        findProduct: jest.fn().mockResolvedValue({ id: 'p1', active: true, stock: 0 }),
      });
      await expect(errorCode(service.setQuantity({ guestCartId: 'g1' }, 'p1', 3))).resolves.toBe(
        ErrorCode.OUT_OF_STOCK,
      );
      repository.findProduct.mockResolvedValue({ id: 'p1', active: false, stock: 9 });
      await expect(errorCode(service.setQuantity({ guestCartId: 'g1' }, 'p1', 3))).resolves.toBe(
        ErrorCode.PRODUCT_NOT_FOUND,
      );
    });
  });

  describe('removeItem and clear', () => {
    it('delete from the shopper cart', async () => {
      const { service, repository } = makeService({
        findUserCartId: jest.fn().mockResolvedValue('user-cart'),
      });

      await service.removeItem({ userId: 'u1' }, 'p1');
      await service.clear({ userId: 'u1' });

      expect(repository.deleteLine).toHaveBeenCalledWith('user-cart', 'p1');
      expect(repository.clear).toHaveBeenCalledWith('user-cart');
    });

    it('are no-ops without a cart, and clear a stale guest cookie', async () => {
      const { service, repository } = makeService();

      await expect(service.removeItem({}, 'p1')).resolves.toEqual({ cart: toCart([]) });
      await expect(service.clear({ guestCartId: 'gone' })).resolves.toEqual({
        cart: toCart([]),
        guestCartId: null,
      });
      expect(repository.deleteLine).not.toHaveBeenCalled();
      expect(repository.clear).not.toHaveBeenCalled();
    });
  });

  describe('ensureCart and findCartId', () => {
    it('creates a guest cart for a new guest and hands its id to the cookie', async () => {
      const { service, repository } = makeService();

      const result = await service.ensureCart({});

      expect(repository.createGuestCart).toHaveBeenCalledWith(result.cartId);
      expect(result.guestCartId).toBe(result.cartId);
    });

    it("reuses a guest's live cart and refreshes the cookie", async () => {
      const { service, repository } = makeService({
        findGuestCartId: jest.fn().mockResolvedValue('g1'),
      });

      await expect(service.ensureCart({ guestCartId: 'g1' })).resolves.toEqual({
        cartId: 'g1',
        guestCartId: 'g1',
      });
      expect(repository.createGuestCart).not.toHaveBeenCalled();
    });

    it('uses the account cart and never a cookie for a signed-in shopper', async () => {
      const { service } = makeService();
      await expect(service.ensureCart({ userId: 'u1', guestCartId: 'g1' })).resolves.toEqual({
        cartId: 'user-cart',
      });
    });

    it('finds an existing cart without creating one', async () => {
      const { service, repository } = makeService({
        findUserCartId: jest.fn().mockResolvedValue('user-cart'),
      });

      await expect(service.findCartId({ userId: 'u1' })).resolves.toBe('user-cart');
      await expect(service.findCartId({})).resolves.toBeNull();
      expect(repository.ensureUserCart).not.toHaveBeenCalled();
      expect(repository.createGuestCart).not.toHaveBeenCalled();
    });
  });

  describe('mergeGuestCart', () => {
    it('does nothing without a cookie or for an expired guest cart', async () => {
      const { service, repository } = makeService();

      await service.mergeGuestCart('u1', undefined);
      await service.mergeGuestCart('u1', 'old');

      expect(repository.findGuestCartId).toHaveBeenCalledTimes(1);
      expect(repository.findGuestCartId).toHaveBeenCalledWith('old', THIRTY_DAYS_AGO);
      expect(repository.ensureUserCart).not.toHaveBeenCalled();
    });

    it('deletes an empty guest cart without creating an account cart', async () => {
      const { service, repository } = makeService({
        findGuestCartId: jest.fn().mockResolvedValue('g1'),
      });

      await service.mergeGuestCart('u1', 'g1');

      expect(repository.deleteGuestCart).toHaveBeenCalledWith('g1');
      expect(repository.ensureUserCart).not.toHaveBeenCalled();
      expect(repository.mergeInto).not.toHaveBeenCalled();
    });

    it("folds the guest lines into the account's cart", async () => {
      const lines = jest.fn((cartId: string) =>
        Promise.resolve(
          cartId === 'g1'
            ? [line({ productId: 'a', quantity: 2 }), line({ productId: 'b', quantity: 1 })]
            : [line({ productId: 'a', quantity: 3 })],
        ),
      );
      const { service, repository } = makeService({
        findGuestCartId: jest.fn().mockResolvedValue('g1'),
        lines,
      });

      await service.mergeGuestCart('u1', 'g1');

      expect(repository.ensureUserCart).toHaveBeenCalledWith('u1', expect.any(String));
      expect(repository.mergeInto).toHaveBeenCalledWith('g1', 'user-cart', [
        { productId: 'a', quantity: 5 },
        { productId: 'b', quantity: 1 },
      ]);
    });
  });
});
