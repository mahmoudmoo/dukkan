import { maskEmail } from './mask-email';

describe('maskEmail', () => {
  it('keeps the first letter and the domain only', () => {
    expect(maskEmail('youssef.ali@dukkan.example')).toBe('y***@dukkan.example');
  });

  it.each(['', 'no-at-sign', '@domain-only.example'])('fully masks %j', (value) => {
    expect(maskEmail(value)).toBe('***');
  });
});
