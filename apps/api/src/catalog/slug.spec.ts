import { baseSlug, firstFreeSlug } from './slug';

describe('baseSlug', () => {
  it('slugifies the English name', () => {
    expect(baseSlug('Power Bank 20,000mAh')).toBe('power-bank-20-000mah');
    expect(baseSlug('  Café Crème  ')).toBe('cafe-creme');
  });

  it('falls back to "product" when nothing ASCII is left', () => {
    expect(baseSlug('سماعة')).toBe('product');
    expect(baseSlug('!!!')).toBe('product');
  });

  it('caps the length without leaving a trailing hyphen', () => {
    const slug = baseSlug(`${'a'.repeat(79)} b`);

    expect(slug).toBe('a'.repeat(79));
    expect(baseSlug('word '.repeat(40)).length).toBeLessThanOrEqual(80);
  });
});

describe('firstFreeSlug', () => {
  it('keeps the base when it is free', () => {
    expect(firstFreeSlug('earbuds', new Set())).toBe('earbuds');
    expect(firstFreeSlug('earbuds', new Set(['earbuds-pro']))).toBe('earbuds');
  });

  it('adds the first free number', () => {
    expect(firstFreeSlug('earbuds', new Set(['earbuds']))).toBe('earbuds-2');
    expect(firstFreeSlug('earbuds', new Set(['earbuds', 'earbuds-2', 'earbuds-4']))).toBe(
      'earbuds-3',
    );
  });
});
