import { toAdminProduct, toProductDetail, toProductSummary, totalPagesOf } from './product-mappers';

import type { AdminProductRecord, ProductDetailRecord } from './catalog.repository';

const detail: ProductDetailRecord = {
  id: 'p1',
  slug: 'wireless-earbuds',
  nameAr: 'سماعة لاسلكية',
  nameEn: 'Wireless Earbuds',
  categoryKey: 'electronics',
  priceEgp: 1299,
  compareAtPriceEgp: 1599,
  imageUrl: '/seed/earbuds.jpg',
  stock: 3,
  descriptionAr: 'صوت نقي',
  descriptionEn: 'Clear sound',
  categoryNameAr: 'إلكترونيات',
  categoryNameEn: 'Electronics',
};

describe('toProductSummary', () => {
  it('adds the discount and the stock state, hiding the exact stock', () => {
    expect(toProductSummary(detail)).toEqual({
      id: 'p1',
      slug: 'wireless-earbuds',
      nameAr: 'سماعة لاسلكية',
      nameEn: 'Wireless Earbuds',
      categoryKey: 'electronics',
      priceEgp: 1299,
      compareAtPriceEgp: 1599,
      discountPercent: 19,
      imageUrl: '/seed/earbuds.jpg',
      stockState: 'low_stock',
      stockLeft: 3,
    });
  });

  it('shows no count when plenty is in stock', () => {
    expect(toProductSummary({ ...detail, stock: 40, compareAtPriceEgp: null })).toMatchObject({
      discountPercent: null,
      stockState: 'in_stock',
      stockLeft: null,
    });
  });
});

describe('toProductDetail', () => {
  it('adds the descriptions and the category names', () => {
    expect(toProductDetail(detail)).toMatchObject({
      descriptionAr: 'صوت نقي',
      descriptionEn: 'Clear sound',
      category: { key: 'electronics', nameAr: 'إلكترونيات', nameEn: 'Electronics' },
    });
    expect(toProductDetail(detail)).not.toHaveProperty('stock');
  });
});

describe('toAdminProduct', () => {
  it('keeps the exact stock and serialises the dates', () => {
    const record: AdminProductRecord = {
      id: 'p1',
      slug: 'wireless-earbuds',
      nameAr: 'سماعة',
      nameEn: 'Earbuds',
      descriptionAr: 'وصف',
      descriptionEn: 'Description',
      categoryId: 'c1',
      categoryKey: 'electronics',
      priceEgp: 750,
      compareAtPriceEgp: 1000,
      stock: 0,
      imageUrl: '/uploads/a.png',
      active: false,
      embeddingStatus: 'PENDING',
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
      updatedAt: new Date('2026-12-02T10:00:00.000Z'),
    };

    expect(toAdminProduct(record)).toEqual({
      id: 'p1',
      slug: 'wireless-earbuds',
      nameAr: 'سماعة',
      nameEn: 'Earbuds',
      descriptionAr: 'وصف',
      descriptionEn: 'Description',
      categoryKey: 'electronics',
      priceEgp: 750,
      compareAtPriceEgp: 1000,
      discountPercent: 25,
      stock: 0,
      imageUrl: '/uploads/a.png',
      active: false,
      embeddingStatus: 'PENDING',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-02T10:00:00.000Z',
    });
  });
});

describe('totalPagesOf', () => {
  it('rounds up and never answers zero pages', () => {
    expect(totalPagesOf(0, 24)).toBe(1);
    expect(totalPagesOf(24, 24)).toBe(1);
    expect(totalPagesOf(25, 24)).toBe(2);
  });
});
