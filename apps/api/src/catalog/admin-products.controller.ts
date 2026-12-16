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
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  type AdminProduct,
  type AdminProductPage,
  AdminProductPageSchema,
  AdminProductSchema,
  ProductCreateSchema,
  ProductUpdateSchema,
} from '@dukkan/shared';

import { Roles } from '../auth/decorators/roles.decorator';
import { AdminProductsService } from './admin-products.service';
import {
  AdminProductListQueryDto,
  ProductCreateDto,
  ProductIdParamsDto,
  ProductUpdateDto,
} from './dto/catalog.dto';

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
