import type { Category, Me, ProductDetail, ProductPage, ProductSummary } from '@dukkan/shared';

export const adminUser: Me = {
  id: 'u-admin',
  name: 'Dukkan Admin',
  email: 'admin@dukkan.test',
  role: 'ADMIN',
};

export const shopperUser: Me = {
  id: 'u-shopper',
  name: 'Mona Shopper',
  email: 'shopper@dukkan.test',
  role: 'CUSTOMER',
};

/** The web app calls the API through its own origin (`/api/*`), which in jsdom is this origin. */
export const api = (path: string) => `${globalThis.location.origin}/api${path}`;

export const categories: Category[] = [
  { key: 'electronics', nameAr: 'إلكترونيات', nameEn: 'Electronics', productCount: 4 },
  { key: 'sports', nameAr: 'رياضة', nameEn: 'Sports', productCount: 3 },
  { key: 'fashion', nameAr: 'موضة', nameEn: 'Fashion', productCount: 1 },
  { key: 'home', nameAr: 'البيت', nameEn: 'Home', productCount: 2 },
];

/** A product summary; override any field. Defaults: discounted, in stock, a seed photo. */
export function productSummary(overrides: Partial<ProductSummary> = {}): ProductSummary {
  return {
    id: 'p-buds',
    slug: 'sport-buds-pro',
    nameAr: 'سماعة سبورت بودز برو',
    nameEn: 'Sport Buds Pro',
    categoryKey: 'electronics',
    priceEgp: 1299,
    compareAtPriceEgp: 1599,
    discountPercent: 19,
    imageUrl: '/seed/p1.jpg',
    stockState: 'in_stock',
    stockLeft: null,
    ...overrides,
  };
}

export function productDetail(overrides: Partial<ProductDetail> = {}): ProductDetail {
  return {
    ...productSummary(),
    descriptionAr: 'سماعة لاسلكية للجيم.',
    descriptionEn: 'Wireless earbuds for the gym.',
    category: { key: 'electronics', nameAr: 'إلكترونيات', nameEn: 'Electronics' },
    ...overrides,
  };
}

export function productPage(
  items: ProductSummary[],
  { page = 1, totalPages = 1, total = items.length } = {},
): ProductPage {
  return { items, page, pageSize: 12, total, totalPages };
}
