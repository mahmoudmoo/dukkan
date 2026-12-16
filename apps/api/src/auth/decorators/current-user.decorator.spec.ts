import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';

import { optionalPrincipalFromContext, principalFromContext } from './current-user.decorator';

function contextWith(principal?: object): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ principal }) }),
  } as unknown as ExecutionContext;
}

describe('principalFromContext', () => {
  it('returns the principal set by JwtAuthGuard', () => {
    const principal = { userId: 'u1', role: 'CUSTOMER' as const };
    expect(principalFromContext(undefined, contextWith(principal))).toBe(principal);
  });

  it('fails closed on a route without a principal', () => {
    expect(() => principalFromContext(undefined, contextWith())).toThrow(UnauthorizedException);
  });
});

describe('optionalPrincipalFromContext', () => {
  it('returns the principal when there is one and undefined for a guest', () => {
    const principal = { userId: 'u1', role: 'CUSTOMER' as const };
    expect(optionalPrincipalFromContext(undefined, contextWith(principal))).toBe(principal);
    expect(optionalPrincipalFromContext(undefined, contextWith())).toBeUndefined();
  });
});
