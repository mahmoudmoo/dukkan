/**
 * The demo catalog: the 4 categories and 13 products of the design prototype
 * (docs/design/prototype/Main.dc.html, `data()`), with its Egyptian Arabic and English copy,
 * prices, sale prices and search tags. Photos are docs/design/photos/pN.jpg, copied to
 * apps/web/public/seed/ (see docs/design/photos/CREDITS.md). Stock is not in the prototype;
 * the values here are chosen so the demo has one low-stock product.
 */

export interface DemoCategory {
  key: string;
  nameAr: string;
  nameEn: string;
  sortOrder: number;
}

export interface DemoProduct {
  /** Prototype product id; also the photo number (`/seed/p{n}.jpg`). */
  n: number;
  categoryKey: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  priceEgp: number;
  compareAtPriceEgp?: number;
  stock: number;
  /** Extra keyword-search words (both languages) folded into `searchText`. */
  tags: string;
}

export const DEMO_CATEGORIES: readonly DemoCategory[] = [
  { key: 'electronics', nameAr: 'إلكترونيات', nameEn: 'Electronics', sortOrder: 1 },
  { key: 'sports', nameAr: 'رياضة', nameEn: 'Sports', sortOrder: 2 },
  { key: 'fashion', nameAr: 'موضة', nameEn: 'Fashion', sortOrder: 3 },
  { key: 'home', nameAr: 'البيت', nameEn: 'Home', sortOrder: 4 },
];

export const DEMO_PRODUCTS: readonly DemoProduct[] = [
  {
    n: 1,
    categoryKey: 'electronics',
    nameAr: 'سماعة سبورت بودز برو',
    nameEn: 'Sport Buds Pro',
    descriptionAr: 'سماعة لاسلكية خفيفة ضد العرق، ثابتة في الودن وقت التمرين، وبطارية 8 ساعات.',
    descriptionEn:
      'Light, sweat-proof wireless earbuds that stay put during workouts. 8-hour battery.',
    priceEgp: 1299,
    compareAtPriceEgp: 1550,
    stock: 25,
    tags: 'sport earbuds wireless music gym workout running سماعة سماعات جيم رياضة تمرين جري مزيكا لاسلكي',
  },
  {
    n: 2,
    categoryKey: 'electronics',
    nameAr: 'سماعة عازلة للضوضاء',
    nameEn: 'Noise-Cancelling Headphones',
    descriptionAr: 'سماعة فوق الودن بعزل ضوضاء، مريحة للسفر والشغل.',
    descriptionEn: 'Over-ear headphones with active noise cancelling. Great for travel and focus.',
    priceEgp: 3450,
    stock: 12,
    tags: 'headphones noise cancelling music travel work focus سماعة عازلة سفر شغل مزيكا هدوء',
  },
  {
    n: 3,
    categoryKey: 'electronics',
    nameAr: 'ساعة ذكية فيت',
    nameEn: 'Fit Smart Watch',
    descriptionAr: 'بتعد الخطوات ونبض القلب والنوم، ومقاومة للمية.',
    descriptionEn: 'Tracks steps, heart rate and sleep. Water resistant.',
    priceEgp: 2199,
    stock: 18,
    tags: 'smart watch fitness gym heart steps gift ساعة ذكية جيم رياضة لياقة خطوات هدية',
  },
  {
    n: 4,
    categoryKey: 'sports',
    nameAr: 'جزمة جري إير',
    nameEn: 'Air Running Shoes',
    descriptionAr: 'كوتشي خفيف بنعل مريح للجري والمشي اليومي.',
    descriptionEn: 'Lightweight running shoes with a cushioned sole for daily runs.',
    priceEgp: 1850,
    compareAtPriceEgp: 2200,
    stock: 20,
    tags: 'running shoes sneakers gym jogging walk جزمة كوتشي جري جيم رياضة مشي',
  },
  {
    n: 5,
    categoryKey: 'sports',
    nameAr: 'مات يوجا',
    nameEn: 'Yoga Mat',
    descriptionAr: 'مات سميك ضد الانزلاق للتمرين في البيت.',
    descriptionEn: 'Thick non-slip mat for home workouts.',
    priceEgp: 450,
    stock: 40,
    tags: 'yoga mat exercise home workout gym مات يوجا تمرين جيم بيت رياضة',
  },
  {
    n: 6,
    categoryKey: 'sports',
    nameAr: 'زمزمية ستانلس',
    nameEn: 'Steel Water Bottle',
    descriptionAr: 'بتحافظ على المية ساقعة 24 ساعة.',
    descriptionEn: 'Keeps water cold for 24 hours.',
    priceEgp: 320,
    stock: 3,
    tags: 'water bottle steel gym sport زمزمية مية جيم رياضة',
  },
  {
    n: 7,
    categoryKey: 'fashion',
    nameAr: 'هودي قطن',
    nameEn: 'Cotton Hoodie',
    descriptionAr: 'هودي قطن تقيل ومريح للشتا.',
    descriptionEn: 'Heavy, comfy cotton hoodie for winter.',
    priceEgp: 899,
    compareAtPriceEgp: 1099,
    stock: 30,
    tags: 'hoodie cotton comfy warm winter casual clothes هودي قطن مريح دافي شتا كاجوال لبس',
  },
  {
    n: 8,
    categoryKey: 'fashion',
    nameAr: 'شنطة ضهر جلد',
    nameEn: 'Leather Backpack',
    descriptionAr: 'شنطة جلد فيها مكان للابتوب 15 بوصة.',
    descriptionEn: 'Leather backpack with a 15-inch laptop sleeve.',
    priceEgp: 1650,
    stock: 10,
    tags: 'backpack leather bag travel work laptop gift شنطة ضهر جلد سفر شغل لابتوب هدية',
  },
  {
    n: 9,
    categoryKey: 'home',
    nameAr: 'مطحنة قهوة',
    nameEn: 'Coffee Grinder',
    descriptionAr: 'مطحنة بن كهربا بدرجات طحن من التركي للإسبريسو.',
    descriptionEn: 'Electric burr grinder, from Turkish to espresso.',
    priceEgp: 1100,
    stock: 15,
    tags: 'coffee grinder beans espresso kitchen gift مطحنة قهوة بن مطبخ هدية',
  },
  {
    n: 10,
    categoryKey: 'home',
    nameAr: 'أباجورة مكتب LED',
    nameEn: 'LED Desk Lamp',
    descriptionAr: 'نور مريح للعين للمذاكرة والشغل.',
    descriptionEn: 'Eye-friendly light for study and work.',
    priceEgp: 680,
    stock: 22,
    tags: 'desk lamp led light study work أباجورة نور مكتب مذاكرة شغل',
  },
  {
    n: 11,
    categoryKey: 'electronics',
    nameAr: 'باور بانك 20 ألف',
    nameEn: 'Power Bank 20,000mAh',
    descriptionAr: 'بيشحن الموبايل 4 مرات، وشحن سريع.',
    descriptionEn: 'Charges a phone 4 times, with fast charging.',
    priceEgp: 950,
    stock: 35,
    tags: 'power bank charger battery phone travel باور بانك شاحن بطارية موبايل سفر',
  },
  {
    n: 12,
    categoryKey: 'fashion',
    nameAr: 'بلوزة كتان',
    nameEn: 'Linen Top',
    descriptionAr: 'بلوزة كتان خفيفة ومريحة للصيف.',
    descriptionEn: 'Light, breezy linen top for summer.',
    priceEgp: 750,
    stock: 16,
    tags: 'linen shirt summer casual clothes قميص كتان صيفي كاجوال لبس',
  },
  {
    n: 13,
    categoryKey: 'home',
    nameAr: 'طقم مجات سيراميك',
    nameEn: 'Ceramic Mug Set',
    descriptionAr: 'أربع مجات سيراميك للقهوة والشاي.',
    descriptionEn: 'Set of four ceramic mugs for coffee and tea.',
    priceEgp: 380,
    stock: 28,
    tags: 'mug cup coffee tea gift kitchen مج مجات قهوة شاي هدية مطبخ',
  },
];

export const DEMO_ADMIN = { email: 'admin@dukkan.test', name: 'Dukkan Admin' } as const;
export const DEMO_SHOPPER = { email: 'shopper@dukkan.test', name: 'Mona Adel' } as const;

/** Prototype rule (Main.dc.html): free shipping from EGP 1,500, otherwise EGP 50. */
export const FREE_SHIPPING_FROM_EGP = 1500;
export const SHIPPING_FEE_EGP = 50;

export interface DemoOrder {
  /** Fixed per order, so re-running the seed finds the order instead of adding it twice. */
  idempotencyKey: string;
  status: 'DELIVERED' | 'SHIPPED';
  daysAgo: number;
  items: readonly { n: number; quantity: number }[];
}

/** The shopper's two past orders, like the prototype's order history (one delivered, one shipped). */
export const DEMO_ORDERS: readonly DemoOrder[] = [
  {
    idempotencyKey: 'seed-demo-order-1',
    status: 'DELIVERED',
    daysAgo: 7,
    items: [{ n: 4, quantity: 1 }],
  },
  {
    idempotencyKey: 'seed-demo-order-2',
    status: 'SHIPPED',
    daysAgo: 2,
    // Under EGP 1,500, so it shows the shipping fee.
    items: [
      { n: 5, quantity: 1 },
      { n: 13, quantity: 1 },
    ],
  },
];

export const DEMO_DELIVERY = {
  fullName: 'منى عادل',
  phone: '+201000000000',
  city: 'القاهرة',
  address: '12 شارع النصر، مدينة نصر',
} as const;
