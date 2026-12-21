import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import {
  ADMIN_PRODUCT_PAGE_SIZE,
  type AdminProduct,
  type AdminProductListQuery,
  type AdminProductPage,
  compareAtIsValid,
  ErrorCode,
  type ProductCreateInput,
  type ProductUpdateInput,
  type ReindexResult,
} from '@dukkan/shared';

import { CatalogCache } from '../cache/catalog-cache';
import { buildSearchText, normalizeText, slugify } from '../common/text/normalize';
import { CatalogRepository, type ProductWrite, SlugTakenError } from './catalog.repository';
import { PRODUCT_INDEXER, type ProductIndexer } from './product-indexer';
import { toAdminProduct, totalPagesOf } from './product-mappers';
import { baseSlug, firstFreeSlug } from './slug';

/** How many times a create picks a new slug after losing a race for one. */
const SLUG_ATTEMPTS = 3;

function validationError(path: string, message: string): BadRequestException {
  return new BadRequestException({
    code: ErrorCode.VALIDATION_ERROR,
    message: 'Invalid request',
    details: [{ path, message }],
  });
}

/**
 * Product management for admins. Every route that reaches this service carries
 * `@Roles('ADMIN')`; the service itself trusts its caller on authorization.
 */
@Injectable()
export class AdminProductsService {
  private readonly logger = new Logger(AdminProductsService.name);

  constructor(
    private readonly catalog: CatalogRepository,
    @Inject(PRODUCT_INDEXER) private readonly indexer: ProductIndexer,
    private readonly cache: CatalogCache,
  ) {}

  /** One page of every product (inactive ones too), optionally matched by name or slug. */
  async list(query: AdminProductListQuery): Promise<AdminProductPage> {
    const text = query.query === undefined ? '' : normalizeText(query.query);
    const search = text === '' ? undefined : { text, slug: slugify(query.query ?? '') || text };
    const page = {
      offset: (query.page - 1) * ADMIN_PRODUCT_PAGE_SIZE,
      limit: ADMIN_PRODUCT_PAGE_SIZE,
    };
    const { items, total } = await this.catalog.listAllProducts(search, page);
    return {
      items: items.map(toAdminProduct),
      page: query.page,
      pageSize: ADMIN_PRODUCT_PAGE_SIZE,
      total,
      totalPages: totalPagesOf(total, ADMIN_PRODUCT_PAGE_SIZE),
    };
  }

  /**
   * One product as the admin edit form shows it, inactive or not.
   *
   * @throws NotFoundException for an unknown id.
   */
  async get(id: string): Promise<AdminProduct> {
    const product = await this.catalog.findProductById(id);
    if (!product) {
      throw this.notFound();
    }
    return toAdminProduct(product);
  }

  /**
   * Creates a product with a unique slug derived from its English name (`power-bank`,
   * `power-bank-2`, …), then asks the indexer to embed it.
   *
   * @throws BadRequestException `VALIDATION_ERROR` for an unknown category.
   * @throws ConflictException `SLUG_TAKEN` if concurrent creates kept taking the slug.
   */
  async create(input: ProductCreateInput): Promise<AdminProduct> {
    const categoryId = await this.categoryIdOf(input.categoryKey);
    const data: ProductWrite = {
      nameAr: input.nameAr,
      nameEn: input.nameEn,
      descriptionAr: input.descriptionAr,
      descriptionEn: input.descriptionEn,
      categoryId,
      priceEgp: input.priceEgp,
      compareAtPriceEgp: input.compareAtPriceEgp,
      stock: input.stock,
      imageUrl: input.imageUrl,
      active: input.active,
      searchText: buildSearchText(input),
    };
    const base = baseSlug(input.nameEn);
    for (let attempt = 1; attempt <= SLUG_ATTEMPTS; attempt += 1) {
      const slug = firstFreeSlug(base, await this.catalog.slugsStartingWith(base));
      try {
        const created = await this.catalog.createProduct(slug, data);
        await this.cache.invalidate();
        await this.notifyIndexer(created.id);
        return toAdminProduct(created);
      } catch (error) {
        if (!(error instanceof SlugTakenError)) {
          throw error;
        }
      }
    }
    throw new ConflictException({
      code: ErrorCode.SLUG_TAKEN,
      message: 'Another product with this name was saved at the same time. Please try again.',
    });
  }

  /**
   * Applies a partial update. The slug never changes (links already shared keep working);
   * `searchText` is rebuilt from the merged texts, and the embedding goes back to PENDING.
   *
   * @throws NotFoundException for an unknown id.
   * @throws BadRequestException `VALIDATION_ERROR` for an unknown category, or when the merged
   * compare-at price would not be above the merged price.
   */
  async update(id: string, patch: ProductUpdateInput): Promise<AdminProduct> {
    const current = await this.catalog.findProductById(id);
    if (!current) {
      throw this.notFound();
    }
    const priceEgp = patch.priceEgp ?? current.priceEgp;
    const compareAtPriceEgp =
      patch.compareAtPriceEgp === undefined ? current.compareAtPriceEgp : patch.compareAtPriceEgp;
    // Checked against the stored values too: a PATCH of the price alone must not leave a
    // "compare at" price at or below it (the database CHECK would otherwise answer a 500).
    if (!compareAtIsValid(priceEgp, compareAtPriceEgp)) {
      throw validationError('compareAtPriceEgp', 'compareAtMustExceedPrice');
    }

    const { categoryKey, ...fields } = patch;
    // Only the fields the admin sent are written; Zod's partial type allows explicit undefineds.
    const data = Object.fromEntries(
      Object.entries(fields).filter(([, value]) => value !== undefined),
    ) as Partial<ProductWrite>;
    if (categoryKey !== undefined) {
      data.categoryId = await this.categoryIdOf(categoryKey);
    }
    data.searchText = buildSearchText({
      nameAr: patch.nameAr ?? current.nameAr,
      nameEn: patch.nameEn ?? current.nameEn,
      descriptionAr: patch.descriptionAr ?? current.descriptionAr,
      descriptionEn: patch.descriptionEn ?? current.descriptionEn,
    });

    const updated = await this.catalog.updateProduct(id, data);
    if (!updated) {
      throw this.notFound();
    }
    await this.cache.invalidate();
    await this.notifyIndexer(updated.id);
    return toAdminProduct(updated);
  }

  /**
   * Schedules a new search embedding for every PENDING or FAILED product (after a Gemini outage,
   * or once the API key is set). The work runs after the response.
   */
  async reindex(): Promise<ReindexResult> {
    return { queued: await this.indexer.reindexStale() };
  }

  private async categoryIdOf(key: string): Promise<string> {
    const category = await this.catalog.findCategoryIdByKey(key);
    if (!category) {
      throw validationError('categoryKey', 'categoryUnknown');
    }
    return category.id;
  }

  /**
   * The product is already saved as PENDING, so an indexer failure must not turn a successful
   * save into an error for the admin: it is logged and the daily job retries it (Standards §9).
   */
  private async notifyIndexer(productId: string): Promise<void> {
    try {
      await this.indexer.productChanged(productId);
    } catch (error) {
      this.logger.warn({ err: error, productId }, 'Product indexing failed; it stays PENDING');
    }
  }

  private notFound(): NotFoundException {
    return new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Product not found' });
  }
}
