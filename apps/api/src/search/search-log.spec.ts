import { Logger } from '@nestjs/common';

import { SearchLog, searchQueryHash } from './search-log';

import type { PrismaClient } from '../generated/prisma/client';

function setup(create = jest.fn().mockResolvedValue({})) {
  const prisma = { searchLog: { create } };
  return { log: new SearchLog(prisma as unknown as PrismaClient), create };
}

describe('searchQueryHash', () => {
  it('is a SHA-256 hex digest, the same for the same words however they are typed', () => {
    expect(searchQueryHash('Yoga Mat')).toMatch(/^[0-9a-f]{64}$/);
    expect(searchQueryHash('  yoga   MAT ')).toBe(searchQueryHash('Yoga Mat'));
    expect(searchQueryHash('yoga mat')).not.toBe(searchQueryHash('running shoes'));
  });
});

describe('SearchLog', () => {
  it('stores the hash and the result count, never the query text', async () => {
    const { log, create } = setup();

    await log.record('سماعة بلوتوث رخيصة', 7);

    expect(create).toHaveBeenCalledTimes(1);
    const [{ data }] = create.mock.calls[0] as [{ data: Record<string, unknown> }];
    expect(data).toEqual({ queryHash: searchQueryHash('سماعة بلوتوث رخيصة'), resultCount: 7 });
    const stored = JSON.stringify(data);
    expect(stored).not.toContain('سماعة');
    expect(stored).not.toContain('بلوتوث');
  });

  it('swallows a failed write and logs no query text', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { log } = setup(jest.fn().mockRejectedValue(new Error('connection lost')));

    await expect(log.record('secret gift for mona', 0)).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('mona');
    warn.mockRestore();
  });
});
