import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  type Category,
  CategorySchema,
  type ProductDetail,
  ProductDetailSchema,
  type ProductPage,
  ProductPageSchema,
} from '@dukkan/shared';

import { Public } from '../auth/decorators/public.decorator';
import { CatalogService } from './catalog.service';
import { ProductListQueryDto, ProductSlugParamsDto } from './dto/catalog.dto';

/**
 * Shared caches (Vercel's CDN) may keep a public catalog response for a minute and serve it
 * stale while refreshing. The responses hold no user data, so caching them cannot leak anything.
 */
export const PUBLIC_CACHE_CONTROL = 'public, s-maxage=60, stale-while-revalidate=300';

const jsonSchema = (schema: z.ZodType) => z.toJSONSchema(schema) as Record<string, unknown>;

/** The storefront's read-only catalog. Public: no session needed, never shopper-specific. */
@ApiTags('catalog')
@Public()
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('categories')
  @Header('Cache-Control', PUBLIC_CACHE_CONTROL)
  @ApiOperation({ summary: 'Categories with their number of active products' })
  @ApiOkResponse({ schema: jsonSchema(z.array(CategorySchema)) })
  categories(): Promise<Category[]> {
    return this.catalog.categories();
  }

  @Get('products')
  @Header('Cache-Control', PUBLIC_CACHE_CONTROL)
  @ApiOperation({ summary: 'Active products, filtered, sorted and paginated' })
  @ApiOkResponse({ schema: jsonSchema(ProductPageSchema) })
  products(@Query() query: ProductListQueryDto): Promise<ProductPage> {
    return this.catalog.products(query);
  }

  @Get('products/:slug')
  @Header('Cache-Control', PUBLIC_CACHE_CONTROL)
  @ApiOperation({ summary: 'One active product by slug' })
  @ApiOkResponse({ schema: jsonSchema(ProductDetailSchema) })
  @ApiNotFoundResponse({ description: 'Unknown or inactive product' })
  product(@Param() params: ProductSlugParamsDto): Promise<ProductDetail> {
    return this.catalog.product(params.slug);
  }
}
