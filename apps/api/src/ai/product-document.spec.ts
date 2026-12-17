import { buildProductDocument, documentHash } from './product-document';

const parts = {
  nameAr: 'مطحنة قهوة',
  nameEn: 'Coffee Grinder',
  descriptionAr: 'مطحنة  للإسبريسو\nوالقهوة التركي',
  descriptionEn: 'Burr grinder for espresso and Turkish coffee.',
  categoryNameAr: 'المنزل',
  categoryNameEn: 'Home',
};

describe('buildProductDocument', () => {
  it('joins both languages in a fixed order', () => {
    expect(buildProductDocument(parts)).toBe(
      'Coffee Grinder | مطحنة قهوة | Home / المنزل | ' +
        'Burr grinder for espresso and Turkish coffee. | مطحنة للإسبريسو والقهوة التركي',
    );
  });

  it('keeps Arabic as written and collapses whitespace in every field', () => {
    const text = buildProductDocument({ ...parts, nameEn: '  Coffee \t Grinder ' });

    expect(text.startsWith('Coffee Grinder | مطحنة قهوة |')).toBe(true);
    expect(text).not.toMatch(/\s{2}/);
  });
});

describe('documentHash', () => {
  it('is stable for the same model and text', () => {
    expect(documentHash('m', 'text')).toBe(documentHash('m', 'text'));
    expect(documentHash('m', 'text')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('changes with the text or the model', () => {
    expect(documentHash('m', 'text')).not.toBe(documentHash('m', 'text 2'));
    expect(documentHash('m', 'text')).not.toBe(documentHash('m2', 'text'));
  });
});
