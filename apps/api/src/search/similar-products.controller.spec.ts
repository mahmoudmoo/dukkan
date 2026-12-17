import { HEADERS_METADATA } from '@nestjs/common/constants';

import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
import { ProductSlugParamsDto } from '../catalog/dto/catalog.dto';
import { SimilarProductsQueryDto } from './dto/similar.dto';
import { SIMILAR_CACHE_CONTROL, SimilarProductsController } from './similar-products.controller';

import type { SimilarProductsService } from './similar-products.service';

describe('SimilarProductsController', () => {
  it('passes the slug and limit to the service and returns its answer', async () => {
    const answer = { items: [], basis: 'meaning' as const };
    const service = { similar: jest.fn().mockResolvedValue(answer) };
    const controller = new SimilarProductsController(service as unknown as SimilarProductsService);
    const params = Object.assign(new ProductSlugParamsDto(), { slug: 'yoga-mat' });
    const query = Object.assign(new SimilarProductsQueryDto(), { limit: 4 });

    await expect(controller.similar(params, query)).resolves.toBe(answer);
    expect(service.similar).toHaveBeenCalledWith('yoga-mat', 4);
  });

  it('is public and lets shared caches keep the answer for five minutes', () => {
    const handler = Object.getOwnPropertyDescriptor(SimilarProductsController.prototype, 'similar')
      ?.value as object;

    expect(Reflect.getMetadata(IS_PUBLIC_KEY, SimilarProductsController)).toBe(true);
    expect(Reflect.getMetadata(HEADERS_METADATA, handler)).toEqual([
      { name: 'Cache-Control', value: SIMILAR_CACHE_CONTROL },
    ]);
    expect(SIMILAR_CACHE_CONTROL).toContain('s-maxage=300');
  });
});
