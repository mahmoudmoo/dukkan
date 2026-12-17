import type {
  Cart,
  CartLine,
  Category,
  Me,
  ProductDetail,
  ProductPage,
  ProductSummary,
} from '@dukkan/shared';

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

/** A cart line; override any field. Defaults: 2 x 1,299 EGP, plenty in stock, available. */
export function cartLine(overrides: Partial<CartLine> = {}): CartLine {
  const line: CartLine = {
    productId: 'p-buds',
    slug: 'sport-buds-pro',
    nameAr: 'سماعة سبورت بودز برو',
    nameEn: 'Sport Buds Pro',
    imageUrl: '/seed/p1.jpg',
    unitPriceEgp: 1299,
    compareAtPriceEgp: 1599,
    quantity: 2,
    stock: 25,
    lineTotalEgp: 0,
    available: true,
    ...overrides,
  };
  return { ...line, lineTotalEgp: overrides.lineTotalEgp ?? line.unitPriceEgp * line.quantity };
}

/** A cart holding `items`, with the totals the API would send. */
export function cartWith(items: CartLine[]): Cart {
  return {
    items,
    subtotalEgp: items.reduce((sum, line) => (line.available ? sum + line.lineTotalEgp : sum), 0),
    itemCount: items.reduce((sum, line) => sum + line.quantity, 0),
  };
}
