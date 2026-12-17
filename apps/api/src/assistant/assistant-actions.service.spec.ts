import { ConflictException, type HttpException } from '@nestjs/common';

import { ErrorCode } from '@dukkan/shared';

import { Clock } from '../common/time/clock';
import { AssistantActionsService } from './assistant-actions.service';

import type { CartService } from '../cart/cart.service';
import type { ActionRecord, AssistantRepository } from './assistant.repository';

const NOW = new Date('2026-12-17T10:00:00.000Z');

function action(overrides: Partial<ActionRecord> = {}): ActionRecord {
  return {
    id: 'a1',
    cartId: 'cart-1',
    productId: 'p1',
    quantity: 2,
    status: 'PENDING',
    expiresAt: new Date('2026-12-17T10:05:00.000Z'),
    ...overrides,
  };
}

function setup(found: ActionRecord | null = action()) {
  const repository = {
    findAction: jest.fn().mockResolvedValue(found),
    resolvePending: jest.fn().mockResolvedValue(true),
    expire: jest.fn().mockResolvedValue(undefined),
    reopen: jest.fn().mockResolvedValue(undefined),
  };
  const carts = {
    findCartId: jest.fn().mockResolvedValue('cart-1'),
    addItem: jest.fn().mockResolvedValue({ cart: { itemCount: 5 }, guestCartId: 'cart-1' }),
    view: jest.fn().mockResolvedValue({ cart: { itemCount: 2 } }),
  };
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockReturnValue(NOW);
  const service = new AssistantActionsService(
    repository as unknown as AssistantRepository,
    carts as unknown as CartService,
    clock,
  );
  return { service, repository, carts };
}

async function httpError(promise: Promise<unknown>): Promise<{ status: number; code: string }> {
  try {
    await promise;
  } catch (error) {
    const http = error as HttpException;
    return { status: http.getStatus(), code: (http.getResponse() as { code: string }).code };
  }
  throw new Error('expected a rejection');
}

const shopper = { guestCartId: 'cart-1' };

describe('AssistantActionsService.confirm', () => {
  it('claims the action, then adds it through the cart and returns the new count', async () => {
    const { service, repository, carts } = setup();

    await expect(service.confirm(shopper, 'a1')).resolves.toEqual({
      response: { status: 'CONFIRMED', cartItemCount: 5 },
      guestCartId: 'cart-1',
    });
    expect(repository.resolvePending).toHaveBeenCalledWith('a1', 'CONFIRMED', NOW);
    expect(carts.addItem).toHaveBeenCalledWith(shopper, { productId: 'p1', quantity: 2 });
  });

  it('leaves the cookie alone for an account', async () => {
    const { service, carts } = setup();
    carts.addItem.mockResolvedValue({ cart: { itemCount: 1 } });
    await expect(service.confirm({ userId: 'u1' }, 'a1')).resolves.not.toHaveProperty(
      'guestCartId',
    );
  });

  it('treats a second confirm as a no-op that reports the cart count', async () => {
    const { service, carts, repository } = setup(action({ status: 'CONFIRMED' }));

    await expect(service.confirm(shopper, 'a1')).resolves.toEqual({
      response: { status: 'CONFIRMED', cartItemCount: 2 },
    });
    expect(carts.addItem).not.toHaveBeenCalled();
    expect(repository.resolvePending).not.toHaveBeenCalled();
  });

  it.each([
    ['the shopper has no cart', null, action()],
    ['the action does not exist', 'cart-1', null],
    ["the action is another cart's", 'cart-1', action({ cartId: 'other-cart' })],
  ])('answers 404 when %s', async (_label, cartId, found) => {
    const { service, carts } = setup(found);
    carts.findCartId.mockResolvedValue(cartId);

    await expect(httpError(service.confirm(shopper, 'a1'))).resolves.toEqual({
      status: 404,
      code: ErrorCode.ACTION_NOT_FOUND,
    });
    expect(carts.addItem).not.toHaveBeenCalled();
  });

  it('answers 409 ACTION_EXPIRED after 10 minutes and marks it expired', async () => {
    const { service, repository, carts } = setup(action({ expiresAt: NOW }));

    await expect(httpError(service.confirm(shopper, 'a1'))).resolves.toEqual({
      status: 409,
      code: ErrorCode.ACTION_EXPIRED,
    });
    expect(repository.expire).toHaveBeenCalledWith('a1', NOW);
    expect(carts.addItem).not.toHaveBeenCalled();
  });

  it.each([
    ['expired', 'EXPIRED', ErrorCode.ACTION_EXPIRED],
    ['rejected', 'REJECTED', ErrorCode.ACTION_ALREADY_HANDLED],
  ] as const)('answers 409 for an action already %s', async (_label, status, code) => {
    const { service } = setup(action({ status }));
    await expect(httpError(service.confirm(shopper, 'a1'))).resolves.toEqual({ status: 409, code });
  });

  describe('when another request resolves it first', () => {
    it('reports the count if that request confirmed it (double tap)', async () => {
      const { service, repository, carts } = setup();
      repository.resolvePending.mockResolvedValue(false);
      repository.findAction
        .mockResolvedValueOnce(action())
        .mockResolvedValueOnce(action({ status: 'CONFIRMED' }));

      await expect(service.confirm(shopper, 'a1')).resolves.toEqual({
        response: { status: 'CONFIRMED', cartItemCount: 2 },
      });
      expect(carts.addItem).not.toHaveBeenCalled();
    });

    it.each([
      ['it was rejected', action({ status: 'REJECTED' }), ErrorCode.ACTION_ALREADY_HANDLED, 409],
      ['it expired meanwhile', action(), ErrorCode.ACTION_EXPIRED, 409],
      ['it is gone', null, ErrorCode.ACTION_NOT_FOUND, 404],
    ])('answers like a second request when %s', async (_label, current, code, status) => {
      const { service, repository } = setup();
      repository.resolvePending.mockResolvedValue(false);
      repository.findAction.mockResolvedValueOnce(action()).mockResolvedValueOnce(current);

      await expect(httpError(service.confirm(shopper, 'a1'))).resolves.toEqual({ status, code });
    });
  });

  it('reopens the action when the cart refuses (sold out meanwhile)', async () => {
    const { service, repository, carts } = setup();
    const soldOut = new ConflictException({ code: ErrorCode.OUT_OF_STOCK, message: 'x' });
    carts.addItem.mockRejectedValue(soldOut);

    await expect(service.confirm(shopper, 'a1')).rejects.toBe(soldOut);
    expect(repository.reopen).toHaveBeenCalledWith('a1');
  });
});

describe('AssistantActionsService.reject', () => {
  it('marks the action rejected without touching the cart', async () => {
    const { service, repository, carts } = setup();

    await expect(service.reject(shopper, 'a1')).resolves.toEqual({
      response: { status: 'REJECTED' },
    });
    expect(repository.resolvePending).toHaveBeenCalledWith('a1', 'REJECTED', NOW);
    expect(carts.addItem).not.toHaveBeenCalled();
  });

  it('treats a second reject as a no-op', async () => {
    const { service, repository } = setup(action({ status: 'REJECTED' }));
    await expect(service.reject(shopper, 'a1')).resolves.toEqual({
      response: { status: 'REJECTED' },
    });
    expect(repository.resolvePending).not.toHaveBeenCalled();
  });

  it('answers 409 for a confirmed action and 404 for a foreign one', async () => {
    await expect(
      httpError(setup(action({ status: 'CONFIRMED' })).service.reject(shopper, 'a1')),
    ).resolves.toEqual({ status: 409, code: ErrorCode.ACTION_ALREADY_HANDLED });
    await expect(
      httpError(setup(action({ cartId: 'x' })).service.reject(shopper, 'a1')),
    ).resolves.toEqual({ status: 404, code: ErrorCode.ACTION_NOT_FOUND });
  });

  it('accepts losing the race to another reject', async () => {
    const { service, repository } = setup();
    repository.resolvePending.mockResolvedValue(false);
    repository.findAction
      .mockResolvedValueOnce(action())
      .mockResolvedValueOnce(action({ status: 'REJECTED' }));

    await expect(service.reject(shopper, 'a1')).resolves.toEqual({
      response: { status: 'REJECTED' },
    });
  });

  it('answers 409 when a confirm won the race', async () => {
    const { service, repository } = setup();
    repository.resolvePending.mockResolvedValue(false);
    repository.findAction
      .mockResolvedValueOnce(action())
      .mockResolvedValueOnce(action({ status: 'CONFIRMED' }));

    await expect(httpError(service.reject(shopper, 'a1'))).resolves.toEqual({
      status: 409,
      code: ErrorCode.ACTION_ALREADY_HANDLED,
    });
  });
});
