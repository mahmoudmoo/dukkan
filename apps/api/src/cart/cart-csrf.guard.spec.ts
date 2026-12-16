import { type ExecutionContext, ForbiddenException } from '@nestjs/common';

import { CartCsrfGuard } from './cart-csrf.guard';

function contextWith(header: string | undefined): ExecutionContext {
  const req = { get: (name: string) => (name === 'X-Requested-With' ? header : undefined) };
  return { switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
}

describe('CartCsrfGuard', () => {
  const guard = new CartCsrfGuard();

  it('lets a request with X-Requested-With: dukkan through', () => {
    expect(guard.canActivate(contextWith('dukkan'))).toBe(true);
  });

  it.each([undefined, '', 'XMLHttpRequest', 'Dukkan'])('refuses %p', (value) => {
    expect(() => guard.canActivate(contextWith(value))).toThrow(ForbiddenException);
  });
});
