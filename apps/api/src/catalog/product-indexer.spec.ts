import { NoopProductIndexer, type ProductIndexer } from './product-indexer';

describe('NoopProductIndexer', () => {
  it('accepts a change and does nothing until search exists (DUK-14)', async () => {
    const indexer: ProductIndexer = new NoopProductIndexer();

    await expect(indexer.productChanged('p1')).resolves.toBeUndefined();
  });
});
