import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiAcceptedResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  type AdminProduct,
  type AdminProductPage,
  AdminProductPageSchema,
  AdminProductSchema,
  ProductCreateSchema,
  ProductUpdateSchema,
  type ReindexResult,
  ReindexResultSchema,
} from '@dukkan/shared';

import { Roles } from '../auth/decorators/roles.decorator';
import { UserThrottlerGuard } from '../common/throttler/user-throttler.guard';
import { AdminProductsService } from './admin-products.service';
import {
  AdminProductListQueryDto,
  ProductCreateDto,
  ProductIdParamsDto,
  ProductUpdateDto,
} from './dto/catalog.dto';

/** Reindexing calls a paid API for every stale product: once a minute per admin is plenty. */
export const REINDEX_RATE_LIMIT = { limit: 1, ttl: 60_000 } as const;

const responseSchema = (schema: z.ZodType) => z.toJSONSchema(schema) as Record<string, unknown>;
const bodySchema = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'input' }) as Record<string, unknown>;

/**
 * Product management. `@Roles('ADMIN')` on the class covers every route, so a new route here
 * cannot be added without the role check (a customer gets 403, a visitor 401).
 */
@ApiTags('admin')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('ADMIN')
@Controller('admin/products')
export class AdminProductsController {
  constructor(private readonly products: AdminProductsService) {}

  @Get()
  @ApiOperation({ summary: 'All products, inactive ones included, with their embedding status' })
  @ApiOkResponse({ schema: responseSchema(AdminProductPageSchema) })
  list(@Query() query: AdminProductListQueryDto): Promise<AdminProductPage> {
    return this.products.list(query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a product (the slug is generated from the English name)' })
  @ApiBody({ schema: bodySchema(ProductCreateSchema) })
  @ApiCreatedResponse({ schema: responseSchema(AdminProductSchema) })
  create(@Body() body: ProductCreateDto): Promise<AdminProduct> {
    return this.products.create(body);
  }

  @Post('reindex')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: REINDEX_RATE_LIMIT })
  @ApiOperation({
    summary: 'Re-embed every PENDING or FAILED product for search',
    description: 'Answers at once with how many were scheduled; indexing runs after the response.',
  })
  @ApiAcceptedResponse({ schema: responseSchema(ReindexResultSchema) })
  @ApiTooManyRequestsResponse({ description: 'More than one reindex a minute' })
  reindex(): Promise<ReindexResult> {
    return this.products.reindex();
  }

  @Get(':id')
  @ApiOperation({ summary: 'One product, inactive ones included, for the edit form' })
  @ApiOkResponse({ schema: responseSchema(AdminProductSchema) })
  @ApiNotFoundResponse({ description: 'No product with this id' })
  get(@Param() params: ProductIdParamsDto): Promise<AdminProduct> {
    return this.products.get(params.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update some fields of a product' })
  @ApiBody({ schema: bodySchema(ProductUpdateSchema) })
  @ApiOkResponse({ schema: responseSchema(AdminProductSchema) })
  update(
    @Param() params: ProductIdParamsDto,
    @Body() body: ProductUpdateDto,
  ): Promise<AdminProduct> {
    return this.products.update(params.id, body);
  }
}
