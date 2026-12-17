import { createHash } from 'node:crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';
import { type PrismaClient } from '../generated/prisma/client';
import { prepareQuery } from './search-query';

/**
 * The SHA-256 of a query's normalized words (the same folding search uses), so "Yoga Mat" and
 * "yoga  mat" count as one query. The query text itself is never stored.
 */
export function searchQueryHash(query: string): string {
  return createHash('sha256').update(prepareQuery(query).text).digest('hex');
}

/**
 * Counts storefront searches for the admin overview (DUK-21). A row holds the query's hash, the
 * number of results and the time: no query text, no shopper, no IP. Answers served from a shared
 * cache never reach the API, so the count is a floor.
 */
@Injectable()
export class SearchLog {
  private readonly logger = new Logger(SearchLog.name);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaClient) {}

  /** Records one search. Never throws: a failed write must not fail the shopper's search. */
  async record(query: string, resultCount: number): Promise<void> {
    try {
      await this.prisma.searchLog.create({
        data: { queryHash: searchQueryHash(query), resultCount },
      });
    } catch (error) {
      const code = error instanceof Error ? error.name : 'UnknownError';
      // Only the error's kind: never the query.
      this.logger.warn({ code }, 'Could not record a search');
    }
  }
}
