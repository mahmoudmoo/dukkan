import { Injectable, NotFoundException } from '@nestjs/common';

import { ErrorCode, type SimilarBasis, type SimilarProductsResponse } from '@dukkan/shared';

import { toProductSummary } from '../catalog/product-mappers';
import { type SimilarSource, SimilarProductsRepository } from './similar-products.repository';

/**
 * Which way to find similar products: by meaning when the product has an up-to-date vector,
 * otherwise (a new or just edited product, still waiting for its embedding) by category.
 */
export function similarBasisFor(source: Pick<SimilarSource, 'indexed'>): SimilarBasis {
  return source.indexed ? 'meaning' : 'category';
}

/** "You might also like": a second use of the stored product vectors, with no AI call. */
@Injectable()
export class SimilarProductsService {
  constructor(private readonly repository: SimilarProductsRepository) {}

  /**
   * Up to `limit` other active products, closest in meaning first.
   *
   * @throws NotFoundException for an unknown or inactive product, like `GET /products/:slug`.
   */
  async similar(slug: string, limit: number): Promise<SimilarProductsResponse> {
    const source = await this.repository.findSource(slug);
    if (!source) {
      throw new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Product not found' });
    }
    const basis = similarBasisFor(source);
    const rows =
      basis === 'meaning'
        ? await this.repository.nearestNeighbours(source.id, limit)
        : await this.repository.sameCategoryNewest(source.id, source.categoryKey, limit);
    return { items: rows.map(toProductSummary), basis };
  }
}
