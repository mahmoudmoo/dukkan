import { CartController } from './cart.controller';
import { type CartResult, type CartService, toCart } from './cart.service';
import { CartAddItemDto, CartItemParamsDto, CartSetQuantityDto } from './dto/cart.dto';

import type { AuthPrincipal } from '../auth/principal';
import type { CartCookies } from './cart-cookies';
import type { Request, Response } from 'express';

const empty = toCart([]);
const user = { userId: 'u1', role: 'CUSTOMER' } as AuthPrincipal;
const fakeReq: unknown = {};
const req = fakeReq as Request;
const params = Object.assign(new CartItemParamsDto(), { productId: 'p1' });

function setup(result: CartResult = { cart: empty }) {
  const service = {
    view: jest.fn().mockResolvedValue(result),
    addItem: jest.fn().mockResolvedValue(result),
    setQuantity: jest.fn().mockResolvedValue(result),
    removeItem: jest.fn().mockResolvedValue(result),
    clear: jest.fn().mockResolvedValue(result),
  };
  const cookies = { read: jest.fn().mockReturnValue('g1'), set: jest.fn(), clear: jest.fn() };
  const fakeRes: unknown = {};
  const res = fakeRes as Response;
  const controller = new CartController(
    service as unknown as CartService,
    cookies as unknown as CartCookies,
  );
  return { controller, service, cookies, res };
}

describe('CartController', () => {
  it('identifies a signed-in shopper by the session, never the cookie', async () => {
    const { controller, service, cookies, res } = setup();

    await expect(controller.view(user, req, res)).resolves.toBe(empty);

    expect(service.view).toHaveBeenCalledWith({ userId: 'u1' });
    expect(cookies.read).not.toHaveBeenCalled();
  });

  it('identifies a guest by the cart cookie', async () => {
    const { controller, service, cookies, res } = setup();

    await controller.addItem(
      undefined,
      Object.assign(new CartAddItemDto(), { productId: 'p1', quantity: 2 }),
      req,
      res,
    );

    expect(cookies.read).toHaveBeenCalledWith(req);
    expect(service.addItem).toHaveBeenCalledWith(
      { guestCartId: 'g1' },
      { productId: 'p1', quantity: 2 },
    );
  });

  it('passes the line and quantity on for the other writes', async () => {
    const { controller, service, res } = setup();

    await controller.setQuantity(
      user,
      params,
      Object.assign(new CartSetQuantityDto(), { quantity: 3 }),
      req,
      res,
    );
    await controller.removeItem(user, params, req, res);
    await controller.clear(user, req, res);

    expect(service.setQuantity).toHaveBeenCalledWith({ userId: 'u1' }, 'p1', 3);
    expect(service.removeItem).toHaveBeenCalledWith({ userId: 'u1' }, 'p1');
    expect(service.clear).toHaveBeenCalledWith({ userId: 'u1' });
  });

  it('sets the cookie when the service names a cart and clears it for null', async () => {
    const set = setup({ cart: empty, guestCartId: 'g2' });
    await set.controller.view(undefined, req, set.res);
    expect(set.cookies.set).toHaveBeenCalledWith(set.res, 'g2');
    expect(set.cookies.clear).not.toHaveBeenCalled();

    const cleared = setup({ cart: empty, guestCartId: null });
    await cleared.controller.view(undefined, req, cleared.res);
    expect(cleared.cookies.clear).toHaveBeenCalledWith(cleared.res);
    expect(cleared.cookies.set).not.toHaveBeenCalled();

    const untouched = setup();
    await untouched.controller.view(undefined, req, untouched.res);
    expect(untouched.cookies.set).not.toHaveBeenCalled();
    expect(untouched.cookies.clear).not.toHaveBeenCalled();
  });
});
