import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { type SimilarProductsResponse, SimilarProductsResponseSchema } from '@dukkan/shared';

import { Public } from '../auth/decorators/public.decorator';
import { ProductSlugParamsDto } from '../catalog/dto/catalog.dto';
import { SimilarProductsQueryDto } from './dto/similar.dto';
import { SimilarProductsService } from './similar-products.service';

/**
 * Neighbours only change when a product is added, edited or re-embedded, so shared caches may
 * keep the answer for five minutes. It holds no user data.
 */
export const SIMILAR_CACHE_CONTROL = 'public, s-maxage=300, stale-while-revalidate=600';

@ApiTags('search')
@Public()
@Controller('products')
export class SimilarProductsController {
  constructor(private readonly similarProducts: SimilarProductsService) {}

  @Get(':slug/similar')
  @Header('Cache-Control', SIMILAR_CACHE_CONTROL)
  @ApiOperation({
    summary: 'Products similar to this one, by their stored vectors',
    description:
      'Nearest active products by embedding distance, the product itself excluded. While the ' +
      'product has no indexed vector yet, the newest products of its category instead ' +
      '(`basis: "category"`). Never calls the embedding model.',
  })
  @ApiOkResponse({
    schema: z.toJSONSchema(SimilarProductsResponseSchema) as Record<string, unknown>,
  })
  @ApiNotFoundResponse({ description: 'Unknown or inactive product' })
  similar(
    @Param() params: ProductSlugParamsDto,
    @Query() query: SimilarProductsQueryDto,
  ): Promise<SimilarProductsResponse> {
    return this.similarProducts.similar(params.slug, query.limit);
  }
}
