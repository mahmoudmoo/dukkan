import { UpstashCacheStore } from './upstash-cache.store';

function fakeRedis() {
  const pipeline = {
    hset: jest.fn().mockReturnThis(),
    expire: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue([1, 1]),
  };
  const redis = {
    hget: jest.fn().mockResolvedValue(null),
    del: jest.fn().mockResolvedValue(1),
    pipeline: jest.fn(() => pipeline),
  };
  return { redis, pipeline, store: new UpstashCacheStore(redis) };
}

describe('UpstashCacheStore', () => {
  it('reads one field of the hash, and only strings count as a hit', async () => {
    const { redis, store } = fakeRedis();
    redis.hget.mockResolvedValueOnce('{"a":1}').mockResolvedValueOnce(42);

    await expect(store.getField('dukkan:catalog:v1', 'categories')).resolves.toBe('{"a":1}');
    await expect(store.getField('dukkan:catalog:v1', 'categories')).resolves.toBeNull();
    expect(redis.hget).toHaveBeenCalledWith('dukkan:catalog:v1', 'categories');
  });

  it('writes the field and sets the TTL only if the hash has none, in one request', async () => {
    const { redis, pipeline, store } = fakeRedis();

    await store.setField('dukkan:catalog:v1', 'categories', '[]', 300);

    expect(redis.pipeline).toHaveBeenCalledTimes(1);
    expect(pipeline.hset).toHaveBeenCalledWith('dukkan:catalog:v1', { categories: '[]' });
    expect(pipeline.expire).toHaveBeenCalledWith('dukkan:catalog:v1', 300, 'NX');
    expect(pipeline.exec).toHaveBeenCalledTimes(1);
  });

  it('drops the whole hash with one DEL', async () => {
    const { redis, store } = fakeRedis();
    await store.delete('dukkan:catalog:v1');
    expect(redis.del).toHaveBeenCalledWith('dukkan:catalog:v1');
  });

  it('builds a real client without touching the network', () => {
    expect(UpstashCacheStore.connect('https://example.upstash.io', 'token').kind).toBe('upstash');
  });
});
