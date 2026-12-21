import { Logger } from '@nestjs/common';

import { CacheStore, MemoryCacheStore } from './cache-store';
import { CATALOG_CACHE_KEY, CATALOG_CACHE_TTL_SECONDS, CatalogCache } from './catalog-cache';

class BrokenStore extends CacheStore {
  readonly kind = 'broken';
  getField = jest.fn().mockRejectedValue(new Error('timeout'));
  setField = jest.fn().mockRejectedValue(new Error('timeout'));
  delete = jest.fn().mockRejectedValue(new Error('timeout'));
}

describe('CatalogCache', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('loads once, then answers from the store as JSON', async () => {
    const store = new MemoryCacheStore();
    const setField = jest.spyOn(store, 'setField');
    const cache = new CatalogCache(store);
    const load = jest.fn().mockResolvedValue({ items: [1, 2] });

    await expect(cache.remember('products:x', load)).resolves.toEqual({ items: [1, 2] });
    await expect(cache.remember('products:x', load)).resolves.toEqual({ items: [1, 2] });

    expect(load).toHaveBeenCalledTimes(1);
    expect(setField).toHaveBeenCalledWith(
      CATALOG_CACHE_KEY,
      'products:x',
      '{"items":[1,2]}',
      CATALOG_CACHE_TTL_SECONDS,
    );
  });

  it('stores nothing when the load fails', async () => {
    const store = new MemoryCacheStore();
    const cache = new CatalogCache(store);

    await expect(
      cache.remember('product:x', () => Promise.reject(new Error('404'))),
    ).rejects.toThrow('404');
    await expect(store.getField(CATALOG_CACHE_KEY, 'product:x')).resolves.toBeNull();
  });

  it('falls back to the database when Redis fails, and never throws for the cache', async () => {
    const cache = new CatalogCache(new BrokenStore());
    const load = jest.fn().mockResolvedValue(['a']);

    await expect(cache.remember('categories', load)).resolves.toEqual(['a']);
    await expect(cache.invalidate()).resolves.toBeUndefined();
    expect(load).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('treats a field that is not JSON as a miss', async () => {
    const store = new MemoryCacheStore();
    await store.setField(CATALOG_CACHE_KEY, 'categories', 'not json', 60);
    const cache = new CatalogCache(store);

    await expect(cache.remember('categories', () => Promise.resolve(['fresh']))).resolves.toEqual([
      'fresh',
    ]);
  });
});
