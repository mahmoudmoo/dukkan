import { PUBLIC_CACHE_CONTROL } from '../catalog/catalog.controller';
import { SearchQueryDto } from './dto/search.dto';
import { SEARCH_RATE_LIMIT, SearchController } from './search.controller';

import type { SearchService } from './search.service';
import type { Response } from 'express';

function setup(degraded: boolean) {
  const answer = { query: 'mat', results: [], tookMs: 3, degraded };
  const service = { search: jest.fn().mockResolvedValue(answer) };
  const res = { setHeader: jest.fn() };
  const controller = new SearchController(service as unknown as SearchService);
  return { controller, service, res, answer };
}

const query = Object.assign(new SearchQueryDto(), { q: 'mat', limit: 12 });

describe('SearchController', () => {
  it('passes the validated query to the service and returns its answer', async () => {
    const { controller, service, res, answer } = setup(false);

    await expect(controller.search(query, res as unknown as Response)).resolves.toBe(answer);
    expect(service.search).toHaveBeenCalledWith(query);
  });

  it('lets shared caches keep a full answer for a minute', async () => {
    const { controller, res } = setup(false);

    await controller.search(query, res as unknown as Response);

    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', PUBLIC_CACHE_CONTROL);
  });

  it('never caches a degraded answer', async () => {
    const { controller, res } = setup(true);

    await controller.search(query, res as unknown as Response);

    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });

  it('allows 30 searches a minute', () => {
    expect(SEARCH_RATE_LIMIT).toEqual({ limit: 30, ttl: 60_000 });
  });
});
