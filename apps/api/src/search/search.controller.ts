import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { z } from 'zod';

import { type SearchResponse, SearchResponseSchema } from '@dukkan/shared';

import { Public } from '../auth/decorators/public.decorator';
import { PUBLIC_CACHE_CONTROL } from '../catalog/catalog.controller';
import { SearchQueryDto } from './dto/search.dto';
import { SearchLog } from './search-log';
import { SearchService } from './search.service';

import type { Response } from 'express';

/** Standards §10: public search is limited to 30 requests per minute per IP. */
export const SEARCH_RATE_LIMIT = { limit: 30, ttl: 60_000 };

/** Storefront search by meaning and by words. Public, and never shopper-specific. */
@ApiTags('search')
@Public()
@Controller('search')
export class SearchController {
  constructor(
    private readonly searchService: SearchService,
    private readonly searchLog: SearchLog,
  ) {}

  @Get()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: SEARCH_RATE_LIMIT })
  @ApiOperation({
    summary: 'Hybrid search of active products, in Arabic or English',
    description:
      'Merges a semantic (embedding) search and a keyword search. When the embedding provider ' +
      'is unavailable the answer has `degraded: true` and keyword results only.',
  })
  @ApiOkResponse({ schema: z.toJSONSchema(SearchResponseSchema) as Record<string, unknown> })
  @ApiBadRequestResponse({ description: '`VALIDATION_ERROR`: empty or over-long `q`, bad filter' })
  @ApiTooManyRequestsResponse({ description: '`RATE_LIMITED`: over 30 searches a minute' })
  async search(
    @Query() query: SearchQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SearchResponse> {
    const result = await this.searchService.search(query);
    // Counted for the admin overview: a hash of the query, never its text.
    await this.searchLog.record(query.q, result.results.length);
    // A degraded answer is not cached: the meaning results come back once the provider does.
    res.setHeader('Cache-Control', result.degraded ? 'no-store' : PUBLIC_CACHE_CONTROL);
    return result;
  }
}
