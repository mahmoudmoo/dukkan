import { describe, expect, it } from 'vitest';

import { formatDiscount, formatNumber, formatPrice } from './format';

describe('formatPrice', () => {
  it('writes English prices as EGP 1,299', () => {
    expect(formatPrice(1299, 'en')).toBe('EGP 1,299');
  });

  it('writes Arabic prices with Western digits: 1,299 ج.م', () => {
    expect(formatPrice(1299, 'ar')).toBe('1,299 ج.م');
    expect(formatPrice(1_000_000, 'ar')).toBe('1,000,000 ج.م');
  });
});

describe('formatNumber and formatDiscount', () => {
  it('never uses Arabic-Indic digits', () => {
    expect(formatNumber(20000)).toBe('20,000');
    expect(formatDiscount(15)).toBe('-15%');
  });
});
