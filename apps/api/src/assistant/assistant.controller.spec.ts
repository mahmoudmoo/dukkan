import { AssistantController } from './assistant.controller';
import { AssistantActionParamsDto, AssistantMessageDto } from './dto/assistant.dto';

import type { AuthPrincipal } from '../auth/principal';
import type { CartCookies } from '../cart/cart-cookies';
import type { AssistantActionsService } from './assistant-actions.service';
import type { AssistantService } from './assistant.service';
import type { Request, Response } from 'express';

const user = { userId: 'u1', role: 'CUSTOMER' } as AuthPrincipal;
const fakeReq: unknown = {};
const req = fakeReq as Request;
const fakeRes: unknown = {};
const res = fakeRes as Response;
const body = Object.assign(new AssistantMessageDto(), { text: 'running shoes', locale: 'en' });
const params = Object.assign(new AssistantActionParamsDto(), { id: 'a1' });
const reply = { conversationId: 'c1', reply: { text: 'Hi' } };

function setup() {
  const assistant = { message: jest.fn().mockResolvedValue({ response: reply }) };
  const actions = {
    confirm: jest.fn().mockResolvedValue({
      response: { status: 'CONFIRMED', cartItemCount: 1 },
      guestCartId: 'g2',
    }),
    reject: jest.fn().mockResolvedValue({ response: { status: 'REJECTED' } }),
  };
  const cookies = { read: jest.fn().mockReturnValue('g1'), set: jest.fn(), clear: jest.fn() };
  const controller = new AssistantController(
    assistant as unknown as AssistantService,
    actions as unknown as AssistantActionsService,
    cookies as unknown as CartCookies,
  );
  return { controller, assistant, actions, cookies };
}

describe('AssistantController', () => {
  it('identifies a signed-in shopper by the session, never the cookie', async () => {
    const { controller, assistant, cookies } = setup();

    await expect(controller.message(user, body, req, res)).resolves.toBe(reply);
    expect(assistant.message).toHaveBeenCalledWith({ userId: 'u1' }, body);
    expect(cookies.read).not.toHaveBeenCalled();
    expect(cookies.set).not.toHaveBeenCalled();
    expect(cookies.clear).not.toHaveBeenCalled();
  });

  it('identifies a guest by the cart cookie and sets the cookie for a new guest cart', async () => {
    const { controller, assistant, cookies } = setup();
    assistant.message.mockResolvedValue({ response: reply, guestCartId: 'g9' });

    await controller.message(undefined, body, req, res);
    expect(assistant.message).toHaveBeenCalledWith({ guestCartId: 'g1' }, body);
    expect(cookies.set).toHaveBeenCalledWith(res, 'g9');
  });

  it('clears the cookie when the service says the guest cart is gone', async () => {
    const { controller, actions, cookies } = setup();
    actions.confirm.mockResolvedValue({
      response: { status: 'CONFIRMED', cartItemCount: 0 },
      guestCartId: null,
    });

    await controller.confirm(undefined, params, req, res);
    expect(cookies.clear).toHaveBeenCalledWith(res);
  });

  it('confirms and rejects through the actions service', async () => {
    const { controller, actions, cookies } = setup();

    await expect(controller.confirm(undefined, params, req, res)).resolves.toEqual({
      status: 'CONFIRMED',
      cartItemCount: 1,
    });
    expect(actions.confirm).toHaveBeenCalledWith({ guestCartId: 'g1' }, 'a1');
    expect(cookies.set).toHaveBeenCalledWith(res, 'g2');

    await expect(controller.reject(user, params, req)).resolves.toEqual({ status: 'REJECTED' });
    expect(actions.reject).toHaveBeenCalledWith({ userId: 'u1' }, 'a1');
  });
});
