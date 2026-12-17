import { NotFoundException } from '@nestjs/common';

import { similarBasisFor, SimilarProductsService } from './similar-products.service';

import type { ProductSummaryRecord } from '../catalog/catalog.repository';
import type { SimilarProductsRepository, SimilarSource } from './similar-products.repository';

const row: ProductSummaryRecord = {
  id: 'p2',
  slug: 'steel-water-bottle',
  nameAr: 'زمزمية',
  nameEn: 'Steel Water Bottle',
  categoryKey: 'sports',
  priceEgp: 320,
  compareAtPriceEgp: null,
  imageUrl: '/seed/bottle.jpg',
  stock: 20,
};

function setup(source: SimilarSource | null) {
  const repository = {
    findSource: jest.fn().mockResolvedValue(source),
    nearestNeighbours: jest.fn().mockResolvedValue([row]),
    sameCategoryNewest: jest.fn().mockResolvedValue([row]),
  };
  const service = new SimilarProductsService(repository as unknown as SimilarProductsRepository);
  return { service, repository };
}

describe('similarBasisFor', () => {
  it('uses meaning for a product with an up-to-date vector', () => {
    expect(similarBasisFor({ indexed: true })).toBe('meaning');
  });

  it('falls back to the category while the product waits for its vector', () => {
    expect(similarBasisFor({ indexed: false })).toBe('category');
  });
});

describe('SimilarProductsService', () => {
  it('returns the nearest neighbours of an indexed product as cards', async () => {
    const { service, repository } = setup({ id: 'p1', categoryKey: 'sports', indexed: true });

    const response = await service.similar('yoga-mat', 4);

    expect(response.basis).toBe('meaning');
    expect(response.items).toEqual([expect.objectContaining({ id: 'p2', slug: row.slug })]);
    expect(repository.nearestNeighbours).toHaveBeenCalledWith('p1', 4);
    expect(repository.sameCategoryNewest).not.toHaveBeenCalled();
  });

  it('lists the newest products of the category when the product is not indexed yet', async () => {
    const { service, repository } = setup({ id: 'p1', categoryKey: 'sports', indexed: false });

    const response = await service.similar('yoga-mat', 3);

    expect(response.basis).toBe('category');
    expect(repository.sameCategoryNewest).toHaveBeenCalledWith('p1', 'sports', 3);
    expect(repository.nearestNeighbours).not.toHaveBeenCalled();
  });

  it('is a 404 for an unknown or inactive product', async () => {
    const { service, repository } = setup(null);

    await expect(service.similar('missing', 4)).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.nearestNeighbours).not.toHaveBeenCalled();
    expect(repository.sameCategoryNewest).not.toHaveBeenCalled();
  });
});
