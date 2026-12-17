import { Inject, Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';
import { type PrismaClient } from '../generated/prisma/client';

/**
 * The daily housekeeping writes. Each one is a single bulk statement, so running it twice in a
 * row changes nothing the second time.
 */
@Injectable()
export class DailyCronRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaClient) {}

  /** PENDING assistant proposals whose time ran out become EXPIRED. */
  async expirePendingActions(now: Date): Promise<number> {
    const { count } = await this.prisma.pendingAssistantAction.updateMany({
      where: { status: 'PENDING', expiresAt: { lt: now } },
      data: { status: 'EXPIRED', resolvedAt: now },
    });
    return count;
  }

  /** Guest carts (no account) untouched since before `cutoff`; their items cascade. */
  async deleteIdleGuestCarts(cutoff: Date): Promise<number> {
    const { count } = await this.prisma.cart.deleteMany({
      where: { userId: null, updatedAt: { lt: cutoff } },
    });
    return count;
  }

  /** Conversations with no message since before `cutoff`; messages and tool calls cascade. */
  async deleteIdleConversations(cutoff: Date): Promise<number> {
    const { count } = await this.prisma.assistantConversation.deleteMany({
      where: { updatedAt: { lt: cutoff } },
    });
    return count;
  }

  async deleteSearchLogsBefore(cutoff: Date): Promise<number> {
    const { count } = await this.prisma.searchLog.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    return count;
  }
}
