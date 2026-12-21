import { Logger } from '@nestjs/common';

import { NoCacheStore } from './cache-store';
import { createCacheStore } from './cache.module';
import { UpstashCacheStore } from './upstash-cache.store';

describe('createCacheStore', () => {
  it('uses Upstash when both settings are present', () => {
    const store = createCacheStore({
      NODE_ENV: 'production',
      UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'token',
    });
    expect(store).toBeInstanceOf(UpstashCacheStore);
  });

  it('runs without a cache otherwise, and says so in production', () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    expect(createCacheStore({ NODE_ENV: 'test' })).toBeInstanceOf(NoCacheStore);
    expect(warn).not.toHaveBeenCalled();
    expect(createCacheStore({ NODE_ENV: 'production' })).toBeInstanceOf(NoCacheStore);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
