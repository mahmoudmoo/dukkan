import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { Roles } from '../decorators/roles.decorator';
import { RolesGuard } from './roles.guard';

import type { AuthPrincipal } from '../principal';

const guard = new RolesGuard(new Reflector());

class OpenController {
  handler(): void {
    // any signed-in user
  }
}

@Roles('ADMIN')
class AdminController {
  handler(): void {
    // admins only
  }

  @Roles('CUSTOMER', 'ADMIN')
  everyone(): void {
    // method-level roles override the class
  }
}

function contextFor(
  principal: AuthPrincipal | undefined,
  controller: object,
  handler: unknown,
): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => ({ principal }) }),
  } as unknown as ExecutionContext;
}

const admin: AuthPrincipal = { userId: 'a', role: 'ADMIN' };
const customer: AuthPrincipal = { userId: 'c', role: 'CUSTOMER' };
const adminRoute = (p?: AuthPrincipal) =>
  contextFor(p, AdminController, Reflect.get(AdminController.prototype, 'handler'));
const overriddenRoute = (p?: AuthPrincipal) =>
  contextFor(p, AdminController, Reflect.get(AdminController.prototype, 'everyone'));

describe('RolesGuard', () => {
  it('lets any signed-in user through routes without @Roles', () => {
    const handler: unknown = Reflect.get(OpenController.prototype, 'handler');
    expect(guard.canActivate(contextFor(customer, OpenController, handler))).toBe(true);
  });

  it('allows a listed role, with method roles overriding the class', () => {
    expect(guard.canActivate(adminRoute(admin))).toBe(true);
    expect(guard.canActivate(overriddenRoute(customer))).toBe(true);
  });

  it.each([
    ['a customer on an admin route', () => adminRoute(customer)],
    ['a missing principal', () => adminRoute(undefined)],
  ])('denies %s with 403', (_label, context) => {
    expect(() => guard.canActivate(context())).toThrow(ForbiddenException);
  });
});
