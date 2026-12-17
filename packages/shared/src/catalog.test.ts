import { describe, expect, it } from 'vitest';

import {
  AdminProductListQuerySchema,
  compareAtIsValid,
  discountPercent,
  ImageUrlSchema,
  PRODUCT_PAGE_SIZE_DEFAULT,
  PRODUCT_PAGE_SIZE_MAX,
  ProductCreateSchema,
  ProductIdParamsSchema,
  ProductListQuerySchema,
  ProductSlugParamsSchema,
  ProductUpdateSchema,
  ReindexResultSchema,
  stockStateOf,
} from './catalog';

const product = {
  nameAr: ' سماعة لاسلكية ',
  nameEn: 'Wireless Earbuds',
  descriptionAr: 'صوت نقي',
  descriptionEn: 'Clear sound',
  categoryKey: 'electronics',
  priceEgp: 1299,
  stock: 12,
  imageUrl: 'https://abc.public.blob.vercel-storage.com/products/x.webp',
};

function issuePaths(result: { error?: { issues: { path: PropertyKey[] }[] } }): string[] {
  return (result.error?.issues ?? []).map((issue) => issue.path.join('.'));
}

describe('ProductListQuerySchema', () => {
  it('applies the defaults', () => {
    expect(ProductListQuerySchema.parse({})).toEqual({
      sort: 'featured',
      page: 1,
      pageSize: PRODUCT_PAGE_SIZE_DEFAULT,
    });
  });

  it('coerces query-string numbers', () => {
    expect(
      ProductListQuerySchema.parse({
        category: 'sports',
        maxPrice: '2000',
        sort: 'price_asc',
        page: '3',
        pageSize: '12',
      }),
    ).toEqual({ category: 'sports', maxPrice: 2000, sort: 'price_asc', page: 3, pageSize: 12 });
  });

  it.each([
    ['pageSize above the cap', { pageSize: String(PRODUCT_PAGE_SIZE_MAX + 1) }],
    ['page zero', { page: '0' }],
    ['a fractional price', { maxPrice: '99.5' }],
    ['an unknown sort', { sort: 'popular' }],
    ['a category with SQL in it', { category: "sports' OR 1=1" }],
  ])('rejects %s', (_name, query) => {
    expect(ProductListQuerySchema.safeParse(query).success).toBe(false);
  });

  it('strips unknown keys', () => {
    expect(ProductListQuerySchema.parse({ active: 'false' })).not.toHaveProperty('active');
  });
});

describe('ProductSlugParamsSchema and ProductIdParamsSchema', () => {
  it('accept a slug and a cuid', () => {
    expect(ProductSlugParamsSchema.safeParse({ slug: 'power-bank-20-000mah' }).success).toBe(true);
    expect(ProductIdParamsSchema.safeParse({ id: 'k3vb1q2x9z8y7w6v5u4t3s2r' }).success).toBe(true);
  });

  it('reject path tricks', () => {
    expect(ProductSlugParamsSchema.safeParse({ slug: '../admin' }).success).toBe(false);
    expect(ProductSlugParamsSchema.safeParse({ slug: 'Upper-Case' }).success).toBe(false);
    for (const slug of ['-lead', 'trail-', 'double--hyphen']) {
      expect(ProductSlugParamsSchema.safeParse({ slug }).success).toBe(false);
    }
    expect(ProductIdParamsSchema.safeParse({ id: 'short' }).success).toBe(false);
  });
});

describe('ImageUrlSchema', () => {
  it.each(['/uploads/abc.webp', '/seed/earbuds.jpg', 'https://blob.example/products/a.png'])(
    'accepts %s',
    (url) => {
      expect(ImageUrlSchema.safeParse(url).success).toBe(true);
    },
  );

  it.each([
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
    'http://insecure.example/a.png',
    '//evil.example/a.png',
    'relative/path.png',
    'https://',
  ])('rejects %s', (url) => {
    expect(ImageUrlSchema.safeParse(url).success).toBe(false);
  });
});

describe('ProductCreateSchema', () => {
  it('trims text and defaults compareAt and active', () => {
    expect(ProductCreateSchema.parse(product)).toEqual({
      ...product,
      nameAr: 'سماعة لاسلكية',
      compareAtPriceEgp: null,
      active: true,
    });
  });

  it('strips server-owned fields a client sends', () => {
    const parsed = ProductCreateSchema.parse({
      ...product,
      slug: 'my-slug',
      embeddingStatus: 'INDEXED',
      searchText: 'x',
    });

    expect(parsed).not.toHaveProperty('slug');
    expect(parsed).not.toHaveProperty('embeddingStatus');
    expect(parsed).not.toHaveProperty('searchText');
  });

  it('refuses a compare-at price that is not above the price', () => {
    const result = ProductCreateSchema.safeParse({ ...product, compareAtPriceEgp: 1299 });

    expect(issuePaths(result)).toEqual(['compareAtPriceEgp']);
  });

  it.each([
    ['price 0', { priceEgp: 0 }, 'priceEgp'],
    ['price above 1,000,000', { priceEgp: 1_000_001 }, 'priceEgp'],
    ['a fractional price', { priceEgp: 10.5 }, 'priceEgp'],
    ['negative stock', { stock: -1 }, 'stock'],
    ['stock above 100,000', { stock: 100_001 }, 'stock'],
    ['an empty name', { nameEn: '   ' }, 'nameEn'],
    ['an unsafe image URL', { imageUrl: 'javascript:alert(1)' }, 'imageUrl'],
  ])('rejects %s', (_name, patch, path) => {
    expect(issuePaths(ProductCreateSchema.safeParse({ ...product, ...patch }))).toContain(path);
  });
});

describe('ProductUpdateSchema', () => {
  it('accepts a single field', () => {
    expect(ProductUpdateSchema.parse({ stock: 0 })).toEqual({ stock: 0 });
  });

  it('accepts removing the compare-at price', () => {
    expect(ProductUpdateSchema.parse({ compareAtPriceEgp: null })).toEqual({
      compareAtPriceEgp: null,
    });
  });

  it('refuses an empty patch', () => {
    expect(ProductUpdateSchema.safeParse({}).success).toBe(false);
  });

  it('checks both prices when both are sent', () => {
    const result = ProductUpdateSchema.safeParse({ priceEgp: 500, compareAtPriceEgp: 400 });

    expect(issuePaths(result)).toEqual(['compareAtPriceEgp']);
  });
});

describe('AdminProductListQuerySchema', () => {
  it('defaults to the first page and trims the query', () => {
    expect(AdminProductListQuerySchema.parse({ query: ' earbuds ' })).toEqual({
      query: 'earbuds',
      page: 1,
    });
  });

  it('caps the query length', () => {
    expect(AdminProductListQuerySchema.safeParse({ query: 'x'.repeat(101) }).success).toBe(false);
  });
});

describe('compareAtIsValid', () => {
  it('allows no compare-at price and a higher one only', () => {
    expect(compareAtIsValid(100, null)).toBe(true);
    expect(compareAtIsValid(100, 150)).toBe(true);
    expect(compareAtIsValid(100, 100)).toBe(false);
    expect(compareAtIsValid(100, 90)).toBe(false);
  });
});

describe('discountPercent', () => {
  it('rounds to a whole percent', () => {
    expect(discountPercent(1299, 1599)).toBe(19);
    expect(discountPercent(750, 1000)).toBe(25);
  });

  it('is null without a real discount', () => {
    expect(discountPercent(1000, null)).toBeNull();
    expect(discountPercent(1000, 1000)).toBeNull();
    expect(discountPercent(1000, 900)).toBeNull();
  });

  it('stays between 1 and 99', () => {
    expect(discountPercent(1000, 1001)).toBe(1);
    expect(discountPercent(1, 1_000_000)).toBe(99);
  });
});

describe('stockStateOf', () => {
  it.each([
    [0, { stockState: 'out_of_stock', stockLeft: null }],
    [1, { stockState: 'low_stock', stockLeft: 1 }],
    [5, { stockState: 'low_stock', stockLeft: 5 }],
    [6, { stockState: 'in_stock', stockLeft: null }],
  ])('stock %i', (stock, expected) => {
    expect(stockStateOf(stock)).toEqual(expected);
  });
});

describe('ReindexResultSchema', () => {
  it('accepts a whole, non-negative count of scheduled products', () => {
    expect(ReindexResultSchema.parse({ queued: 13 })).toEqual({ queued: 13 });
    expect(ReindexResultSchema.safeParse({ queued: -1 }).success).toBe(false);
    expect(ReindexResultSchema.safeParse({ queued: 1.5 }).success).toBe(false);
  });
});
