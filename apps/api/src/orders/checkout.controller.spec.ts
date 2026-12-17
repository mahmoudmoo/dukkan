import { randomUUID } from 'node:crypto';

import { type HttpException } from '@nestjs/common';
import { THROTTLER_LIMIT, THROTTLER_TTL } from '@nestjs/throttler/dist/throttler.constants';

import { ErrorCode, TEST_CARDS } from '@dukkan/shared';

import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import {
  CHECKOUT_RATE_LIMIT,
  CheckoutController,
  parseIdempotencyKey,
} from './checkout.controller';
import { CheckoutDto } from './dto/orders.dto';

import type { CheckoutService } from './checkout.service';
import type { Response } from 'express';

// A fresh UUID per run: a fixed literal here reads as a leaked secret to the secret scanner.
const RETRY_ID = randomUUID();
const result = { orderId: 'o1', number: 'DK-1001', status: 'NEW', totalEgp: 1000 };

function setup(created: boolean) {
  const service = { checkout: jest.fn().mockResolvedValue({ created, result }) };
  const res = { status: jest.fn() };
  return {
    controller: new CheckoutController(service as unknown as CheckoutService),
    service,
    res,
  };
}

const body = Object.assign(new CheckoutDto(), {
  shipping: { fullName: 'N A', phone: '01001234567', city: 'Cairo', addressLine: '1 Street' },
  payment: { cardNumber: TEST_CARDS.approved, expMonth: 12, expYear: 2030, cvc: '123' },
});

describe('CheckoutController (unit)', () => {
  it('answers 201 for a new order, for the signed-in user', async () => {
    const { controller, service, res } = setup(true);

    await expect(
      controller.checkout(
        { userId: 'u1', role: 'CUSTOMER' },
        RETRY_ID,
        body,
        res as unknown as Response,
      ),
    ).resolves.toEqual(result);
    expect(service.checkout).toHaveBeenCalledWith('u1', RETRY_ID, body);
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it('answers 200 when a retry finds the order', async () => {
    const { controller, res } = setup(false);
    await controller.checkout(
      { userId: 'u1', role: 'CUSTOMER' },
      RETRY_ID,
      body,
      res as unknown as Response,
    );
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('is for customers only and limited to 10 a minute', () => {
    expect(Reflect.getMetadata(ROLES_KEY, CheckoutController)).toEqual(['CUSTOMER']);
    const handler = Object.getOwnPropertyDescriptor(CheckoutController.prototype, 'checkout')
      ?.value as object;
    expect(Reflect.getMetadata(`${THROTTLER_LIMIT}default`, handler)).toBe(
      CHECKOUT_RATE_LIMIT.limit,
    );
    expect(Reflect.getMetadata(`${THROTTLER_TTL}default`, handler)).toBe(CHECKOUT_RATE_LIMIT.ttl);
  });
});

describe('parseIdempotencyKey', () => {
  it('accepts a UUID', () => {
    expect(parseIdempotencyKey(RETRY_ID)).toBe(RETRY_ID);
  });

  it.each([undefined, '', 'retry-1', ['a', 'b']])(
    'refuses %p with 400 VALIDATION_ERROR',
    (value) => {
      let error: HttpException | undefined;
      try {
        parseIdempotencyKey(value);
      } catch (e) {
        error = e as HttpException;
      }
      expect(error?.getStatus()).toBe(400);
      expect(error?.getResponse()).toMatchObject({ code: ErrorCode.VALIDATION_ERROR });
    },
  );
});
