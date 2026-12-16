import { buildSearchText, normalizeText, slugify } from './normalize';

describe('normalizeText', () => {
  it.each([
    ['أحمد', 'احمد'],
    ['إسبريسو', 'اسبريسو'],
    ['آلة', 'اله'],
    ['ٱلقهوة', 'القهوه'],
  ])('folds alef forms: %s → %s', (input, expected) => {
    expect(normalizeText(input)).toBe(expected);
  });

  it('folds alef maqsura to yaa and taa marbuta to haa', () => {
    expect(normalizeText('مطحنة على')).toBe('مطحنه علي');
  });

  it('removes diacritics and tatweel', () => {
    expect(normalizeText('دُكّـــان')).toBe('دكان');
  });

  it('makes differently spelled queries equal', () => {
    expect(normalizeText('مطحنة قهوة')).toBe(normalizeText('مطحنه قهوه'));
  });

  it('converts Arabic-Indic and Eastern Arabic-Indic digits', () => {
    expect(normalizeText('باور بانك ٢٠ ألف ۵')).toBe('باور بانك 20 الف 5');
  });

  it('lower-cases Latin, drops punctuation and collapses spaces', () => {
    expect(normalizeText('  Power Bank — 20,000mAh!!  ')).toBe('power bank 20 000mah');
  });

  it('returns an empty string for punctuation only', () => {
    expect(normalizeText(' ،؟!.. ')).toBe('');
  });
});

describe('buildSearchText', () => {
  it('joins and normalises names, descriptions and tags', () => {
    expect(
      buildSearchText({
        nameAr: 'مطحنة قهوة',
        nameEn: 'Coffee Grinder',
        descriptionAr: 'بُن',
        descriptionEn: 'Burr.',
        tags: 'gift هدية',
      }),
    ).toBe('مطحنه قهوه coffee grinder بن burr gift هديه');
  });

  it('works without tags', () => {
    expect(
      buildSearchText({ nameAr: 'مج', nameEn: 'Mug', descriptionAr: 'أ', descriptionEn: 'B' }),
    ).toBe('مج mug ا b');
  });
});

describe('slugify', () => {
  it.each([
    ['Power Bank 20,000mAh', 'power-bank-20-000mah'],
    ['Noise-Cancelling Headphones', 'noise-cancelling-headphones'],
    ['  Café  Crème ', 'cafe-creme'],
    ['LED Desk Lamp', 'led-desk-lamp'],
  ])('%s → %s', (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  it('returns an empty slug when nothing ASCII is left', () => {
    expect(slugify('مطحنة')).toBe('');
  });
});
