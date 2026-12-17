import type {
  Cart,
  CartLine,
  Category,
  Me,
  OrderDetail,
  OrderPage,
  OrderSummary,
  ProductDetail,
  ProductPage,
  ProductSummary,
  SearchResponse,
  SearchResult,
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

/** An order in "My orders"; override any field. Defaults: a new, paid order of 2 units. */
export function orderSummary(overrides: Partial<OrderSummary> = {}): OrderSummary {
  return {
    id: 'ordaaaaaaaaaaaaaaaaaaaa1',
    number: 'DK-100231',
    status: 'NEW',
    paymentStatus: 'PAID',
    totalEgp: 2598,
    itemCount: 2,
    createdAt: '2026-12-14T23:30:00.000Z',
    ...overrides,
  };
}

/** One order with its lines; override any field. */
export function orderDetail(overrides: Partial<OrderDetail> = {}): OrderDetail {
  return {
    ...orderSummary(),
    subtotalEgp: 2598,
    shippingEgp: 0,
    shipping: {
      fullName: 'Mona Shopper',
      phone: '01012345678',
      city: 'Cairo',
      addressLine: '12 Nile Street, flat 4',
    },
    payment: { status: 'PAID', cardBrand: 'visa', cardLast4: '4242' },
    items: [
      {
        productId: 'p-buds',
        nameAr: 'سماعة سبورت بودز برو',
        nameEn: 'Sport Buds Pro',
        imageUrl: '/seed/p1.jpg',
        unitPriceEgp: 1299,
        quantity: 2,
        lineTotalEgp: 2598,
      },
    ],
    ...overrides,
  };
}

export function orderPage(
  items: OrderSummary[],
  { page = 1, totalPages = 1, total = items.length } = {},
): OrderPage {
  return { items, page, pageSize: 10, total, totalPages };
}

/** A `GET /search` answer for these results; override `query`, `tookMs` or `degraded`. */
export function searchResponse(
  results: SearchResult[],
  overrides: Partial<Omit<SearchResponse, 'results'>> = {},
): SearchResponse {
  return { query: 'gym', results, tookMs: 42, degraded: false, ...overrides };
}
