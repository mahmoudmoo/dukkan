import { MemoryCacheStore, NoCacheStore } from './cache-store';

describe('MemoryCacheStore', () => {
  it('keeps fields of one hash and drops the whole hash at once', async () => {
    const store = new MemoryCacheStore();

    await store.setField('h', 'a', '1', 60);
    await store.setField('h', 'b', '2', 60);

    await expect(store.getField('h', 'a')).resolves.toBe('1');
    await expect(store.getField('h', 'b')).resolves.toBe('2');
    await expect(store.getField('h', 'c')).resolves.toBeNull();

    await store.delete('h');
    await expect(store.getField('h', 'a')).resolves.toBeNull();
  });

  it('expires the whole hash TTL seconds after its first write, like EXPIRE NX', async () => {
    let now = 0;
    const store = new MemoryCacheStore(() => now);

    await store.setField('h', 'a', '1', 60);
    now = 50_000;
    // A later write does not push the expiry back.
    await store.setField('h', 'b', '2', 60);
    now = 60_000;

    await expect(store.getField('h', 'a')).resolves.toBeNull();
    await expect(store.getField('h', 'b')).resolves.toBeNull();
  });
});

describe('NoCacheStore', () => {
  it('always misses', async () => {
    const store = new NoCacheStore();
    await store.setField();
    await expect(store.getField()).resolves.toBeNull();
  });
});
