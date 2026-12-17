import { z } from 'zod';

/** Price bounds in whole Egyptian pounds (the store has no piastres). */
export const PRICE_MIN_EGP = 1;
export const PRICE_MAX_EGP = 1_000_000;
export const STOCK_MAX = 100_000;
/** `GET /products` page size: default and hard cap (bounds the work one request can ask for). */
export const PRODUCT_PAGE_SIZE_DEFAULT = 24;
export const PRODUCT_PAGE_SIZE_MAX = 48;
/** `GET /admin/products` page size. */
export const ADMIN_PRODUCT_PAGE_SIZE = 20;
/** At or below this many units a product shows "Only N left" instead of "In stock". */
export const LOW_STOCK_THRESHOLD = 5;
export const PRODUCT_NAME_MAX_LENGTH = 120;
export const PRODUCT_DESCRIPTION_MAX_LENGTH = 4000;
export const IMAGE_URL_MAX_LENGTH = 2048;
/** `POST /admin/uploads/product-image` limit (Standards §10). */
export const PRODUCT_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const PRODUCT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const ADMIN_QUERY_MAX_LENGTH = 100;

/** A category key or product slug: lower-case ASCII letters, digits and inner hyphens. */
export const SlugSchema = z
  .string()
  .max(160)
  .regex(/^[a-z0-9-]+$/)
  .refine((value) => !value.startsWith('-') && !value.endsWith('-') && !value.includes('--'));

export const PRODUCT_SORTS = ['featured', 'price_asc', 'price_desc', 'newest'] as const;
export const ProductSortSchema = z.enum(PRODUCT_SORTS);
export type ProductSort = z.infer<typeof ProductSortSchema>;

export const StockStateSchema = z.enum(['in_stock', 'low_stock', 'out_of_stock']);
export type StockState = z.infer<typeof StockStateSchema>;

export const EmbeddingStatusSchema = z.enum(['PENDING', 'INDEXED', 'FAILED']);
export type EmbeddingStatus = z.infer<typeof EmbeddingStatusSchema>;

/** A positive whole number from a query string (`?page=2`). */
export const queryInt = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

/** `GET /categories` item. `productCount` counts active products only. */
export const CategorySchema = z.object({
  key: z.string(),
  nameAr: z.string(),
  nameEn: z.string(),
  productCount: z.number().int().nonnegative(),
});
export type Category = z.infer<typeof CategorySchema>;

/** `GET /categories`. */
export const CategoryListSchema = z.array(CategorySchema);

/** Query of `GET /products`. Unknown keys are stripped; a bad value is a 400, never ignored. */
export const ProductListQuerySchema = z.object({
  category: SlugSchema.optional(),
  maxPrice: queryInt(PRICE_MIN_EGP, PRICE_MAX_EGP).optional(),
  sort: ProductSortSchema.default('featured'),
  page: queryInt(1, 10_000).default(1),
  pageSize: queryInt(1, PRODUCT_PAGE_SIZE_MAX).default(PRODUCT_PAGE_SIZE_DEFAULT),
});
export type ProductListQuery = z.infer<typeof ProductListQuerySchema>;

/** `GET /products/:slug` path parameters. */
export const ProductSlugParamsSchema = z.object({ slug: SlugSchema });

/** A product as the storefront lists it (cards, search results, the assistant). */
export const ProductSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  nameAr: z.string(),
  nameEn: z.string(),
  categoryKey: z.string(),
  priceEgp: z.number().int(),
  compareAtPriceEgp: z.number().int().nullable(),
  /** Whole percent off `compareAtPriceEgp`, or `null` when there is no discount. */
  discountPercent: z.number().int().nullable(),
  imageUrl: z.string(),
  stockState: StockStateSchema,
  /** Units left when `stockState` is `low_stock` ("Only 3 left"), otherwise `null`. */
  stockLeft: z.number().int().nullable(),
});
export type ProductSummary = z.infer<typeof ProductSummarySchema>;

/** `GET /products/:slug`. */
export const ProductDetailSchema = ProductSummarySchema.extend({
  descriptionAr: z.string(),
  descriptionEn: z.string(),
  category: z.object({ key: z.string(), nameAr: z.string(), nameEn: z.string() }),
});
export type ProductDetail = z.infer<typeof ProductDetailSchema>;

/** Paging envelope shared by the public and admin product lists. */
export const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    page: z.number().int(),
    pageSize: z.number().int(),
    total: z.number().int(),
    totalPages: z.number().int(),
  });

export const ProductPageSchema = pageOf(ProductSummarySchema);
export type ProductPage = z.infer<typeof ProductPageSchema>;

/**
 * An image the store can show: an `https://` URL (Vercel Blob) or a path on the web app itself
 * (`/seed/…`, `/uploads/…`). Anything else (`javascript:`, `data:`, `//evil.example`) is refused,
 * because the web app puts this value straight into `<img src>`.
 */
export const ImageUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(IMAGE_URL_MAX_LENGTH)
  .refine((value) => (value.startsWith('/') && !value.startsWith('//')) || isHttpsUrl(value), {
    error: 'imageUrlInvalid',
  });

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

const productFields = {
  nameAr: z.string().trim().min(1).max(PRODUCT_NAME_MAX_LENGTH),
  nameEn: z.string().trim().min(1).max(PRODUCT_NAME_MAX_LENGTH),
  descriptionAr: z.string().trim().min(1).max(PRODUCT_DESCRIPTION_MAX_LENGTH),
  descriptionEn: z.string().trim().min(1).max(PRODUCT_DESCRIPTION_MAX_LENGTH),
  categoryKey: SlugSchema,
  priceEgp: z.number().int().min(PRICE_MIN_EGP).max(PRICE_MAX_EGP),
  /** The struck-through "before" price; must be above `priceEgp`. `null` removes it. */
  compareAtPriceEgp: z.number().int().min(PRICE_MIN_EGP).max(PRICE_MAX_EGP).nullable(),
  stock: z.number().int().min(0).max(STOCK_MAX),
  imageUrl: ImageUrlSchema,
  active: z.boolean(),
};

/** The "compare at" price is a discount only when it is above the selling price. */
export function compareAtIsValid(priceEgp: number, compareAtPriceEgp: number | null): boolean {
  return compareAtPriceEgp === null || compareAtPriceEgp > priceEgp;
}

const COMPARE_AT_ERROR = 'compareAtMustExceedPrice';

/**
 * Body of `POST /admin/products`. There is no `slug`, `embeddingStatus` or `searchText`: the
 * server derives them, and Zod strips them if a client sends them anyway.
 */
export const ProductCreateSchema = z
  .object({
    ...productFields,
    compareAtPriceEgp: productFields.compareAtPriceEgp.optional().default(null),
    active: productFields.active.optional().default(true),
  })
  .refine((product) => compareAtIsValid(product.priceEgp, product.compareAtPriceEgp), {
    path: ['compareAtPriceEgp'],
    error: COMPARE_AT_ERROR,
  });
export type ProductCreateInput = z.infer<typeof ProductCreateSchema>;

/**
 * Body of `PATCH /admin/products/:id`: any subset of the create fields, at least one. When only
 * one of the two prices is sent, the server checks it against the stored other one.
 */
export const ProductUpdateSchema = z
  .object(productFields)
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, { error: 'emptyUpdate' })
  .refine(
    (patch) =>
      patch.priceEgp === undefined ||
      patch.compareAtPriceEgp === undefined ||
      compareAtIsValid(patch.priceEgp, patch.compareAtPriceEgp),
    { path: ['compareAtPriceEgp'], error: COMPARE_AT_ERROR },
  );
export type ProductUpdateInput = z.infer<typeof ProductUpdateSchema>;

/** A product id (Prisma cuid2). */
export const ProductIdSchema = z.string().regex(/^[a-z0-9]{20,40}$/);

/** `PATCH /admin/products/:id` path parameters. */
export const ProductIdParamsSchema = z.object({ id: ProductIdSchema });

/** Query of `GET /admin/products`: matched against names (both languages) and the slug. */
export const AdminProductListQuerySchema = z.object({
  query: z.string().trim().max(ADMIN_QUERY_MAX_LENGTH).optional(),
  page: queryInt(1, 10_000).default(1),
});
export type AdminProductListQuery = z.infer<typeof AdminProductListQuerySchema>;

/** A product as the admin dashboard sees it, inactive ones included. */
export const AdminProductSchema = z.object({
  id: z.string(),
  slug: z.string(),
  nameAr: z.string(),
  nameEn: z.string(),
  descriptionAr: z.string(),
  descriptionEn: z.string(),
  categoryKey: z.string(),
  priceEgp: z.number().int(),
  compareAtPriceEgp: z.number().int().nullable(),
  discountPercent: z.number().int().nullable(),
  stock: z.number().int(),
  imageUrl: z.string(),
  active: z.boolean(),
  embeddingStatus: EmbeddingStatusSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type AdminProduct = z.infer<typeof AdminProductSchema>;

export const AdminProductPageSchema = pageOf(AdminProductSchema);
export type AdminProductPage = z.infer<typeof AdminProductPageSchema>;

/**
 * `POST /admin/products/reindex` response: how many PENDING or FAILED products were scheduled
 * for a new search embedding (it runs after the response).
 */
export const ReindexResultSchema = z.object({ queued: z.number().int().nonnegative() });
export type ReindexResult = z.infer<typeof ReindexResultSchema>;

/** `POST /admin/uploads/product-image` response: where the stored image is served from. */
export const UploadedImageSchema = z.object({ url: z.string() });
export type UploadedImage = z.infer<typeof UploadedImageSchema>;

/** Whole percent saved against the "compare at" price; `null` when there is no discount. */
export function discountPercent(priceEgp: number, compareAtPriceEgp: number | null): number | null {
  if (compareAtPriceEgp === null || compareAtPriceEgp <= priceEgp) {
    return null;
  }
  // Kept within 1–99 so a tiny discount never shows "0%" and a huge one never "100%" (free).
  const percent = Math.round(((compareAtPriceEgp - priceEgp) / compareAtPriceEgp) * 100);
  return Math.min(99, Math.max(1, percent));
}

/** What a shopper is told about availability; the exact count only when it is low. */
export function stockStateOf(stock: number): { stockState: StockState; stockLeft: number | null } {
  if (stock <= 0) {
    return { stockState: 'out_of_stock', stockLeft: null };
  }
  if (stock <= LOW_STOCK_THRESHOLD) {
    return { stockState: 'low_stock', stockLeft: stock };
  }
  return { stockState: 'in_stock', stockLeft: null };
}
