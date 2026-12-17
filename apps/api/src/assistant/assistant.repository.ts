import { Inject, Injectable } from '@nestjs/common';

import {
  activeProductConditions,
  PRODUCT_SUMMARY_COLUMNS,
  type ProductSummaryRecord,
} from '../catalog/catalog.repository';
import { PrismaService } from '../database/prisma.service';
import { Prisma, type PrismaClient } from '../generated/prisma/client';

export type ActionStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'EXPIRED';

export interface ConversationRecord {
  id: string;
  cartId: string | null;
  userId: string | null;
}

export interface HistoryMessage {
  role: 'USER' | 'ASSISTANT';
  content: string;
}

/** An active product with what the assistant may tell the model about it. */
export interface AssistantProductRecord extends ProductSummaryRecord {
  descriptionAr: string;
  descriptionEn: string;
}

export interface ActionRecord {
  id: string;
  cartId: string;
  productId: string;
  quantity: number;
  status: ActionStatus;
  expiresAt: Date;
}

export interface ToolCallAudit {
  conversationId: string;
  name: string;
  args: Prisma.InputJsonValue;
  resultSummary: string;
  latencyMs: number;
}

const ACTION_SELECT = {
  id: true,
  cartId: true,
  productId: true,
  quantity: true,
  status: true,
  expiresAt: true,
} as const;

/** Conversations, their audit log, pending actions and the product reads the assistant needs. */
@Injectable()
export class AssistantRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaClient) {}

  findConversation(id: string): Promise<ConversationRecord | null> {
    return this.prisma.assistantConversation.findUnique({
      where: { id },
      select: { id: true, cartId: true, userId: true },
    });
  }

  createConversation(cartId: string, userId: string | undefined): Promise<ConversationRecord> {
    return this.prisma.assistantConversation.create({
      data: { cartId, userId: userId ?? null },
      select: { id: true, cartId: true, userId: true },
    });
  }

  /** The newest `limit` messages, returned oldest first (the order the model reads them in). */
  async recentMessages(conversationId: string, limit: number): Promise<HistoryMessage[]> {
    const rows = await this.prisma.assistantMessage.findMany({
      where: { conversationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: { role: true, content: true },
    });
    return rows.reverse();
  }

  /**
   * Stores one exchange. The assistant's message is stamped 1 ms after the shopper's, so the
   * pair can never swap places when history is read back in time order.
   */
  async saveExchange(
    conversationId: string,
    shopperText: string,
    assistantText: string,
    at: Date,
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.assistantMessage.createMany({
        data: [
          { conversationId, role: 'USER', content: shopperText, createdAt: at },
          {
            conversationId,
            role: 'ASSISTANT',
            content: assistantText,
            createdAt: new Date(at.getTime() + 1),
          },
        ],
      }),
      this.prisma.assistantConversation.update({
        where: { id: conversationId },
        data: { updatedAt: at },
      }),
    ]);
  }

  async recordToolCall(audit: ToolCallAudit): Promise<void> {
    await this.prisma.assistantToolCall.create({ data: audit });
  }

  /** The active product with this slug, or `null` for an unknown or hidden one alike. */
  async findActiveProduct(slug: string): Promise<AssistantProductRecord | null> {
    const [row] = await this.prisma.$queryRaw<AssistantProductRecord[]>`
      SELECT ${PRODUCT_SUMMARY_COLUMNS}, p."descriptionAr", p."descriptionEn"
      FROM "Product" p
      JOIN "Category" c ON c."id" = p."categoryId"
      WHERE ${activeProductConditions({})} AND p."slug" = ${slug}`;
    return row ?? null;
  }

  /**
   * The active products among `slugs`, in the order given. Unknown and hidden slugs are left
   * out: this is how a product card the model named is checked against the catalog.
   */
  async findActiveSummaries(slugs: readonly string[]): Promise<ProductSummaryRecord[]> {
    if (slugs.length === 0) return [];
    const rows = await this.prisma.$queryRaw<ProductSummaryRecord[]>`
      SELECT ${PRODUCT_SUMMARY_COLUMNS}
      FROM "Product" p
      JOIN "Category" c ON c."id" = p."categoryId"
      WHERE ${activeProductConditions({})} AND p."slug" IN (${Prisma.join([...slugs])})`;
    const bySlug = new Map(rows.map((row) => [row.slug, row]));
    return slugs.flatMap((slug) => {
      const row = bySlug.get(slug);
      return row === undefined ? [] : [row];
    });
  }

  /** The active products with these ids (unordered); hidden ones are left out. */
  findActiveSummariesById(ids: readonly string[]): Promise<ProductSummaryRecord[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return this.prisma.$queryRaw<ProductSummaryRecord[]>`
      SELECT ${PRODUCT_SUMMARY_COLUMNS}
      FROM "Product" p
      JOIN "Category" c ON c."id" = p."categoryId"
      WHERE ${activeProductConditions({})} AND p."id" IN (${Prisma.join([...ids])})`;
  }

  createAddToCartAction(input: {
    cartId: string;
    conversationId: string;
    productId: string;
    quantity: number;
    expiresAt: Date;
  }): Promise<ActionRecord> {
    return this.prisma.pendingAssistantAction.create({
      data: { ...input, type: 'ADD_TO_CART' },
      select: ACTION_SELECT,
    });
  }

  findAction(id: string): Promise<ActionRecord | null> {
    return this.prisma.pendingAssistantAction.findUnique({ where: { id }, select: ACTION_SELECT });
  }

  /**
   * Moves a `PENDING`, unexpired action to `to` in one conditional update and says whether this
   * call did it. Two confirms racing each other: exactly one wins, so the cart is added to once.
   */
  async resolvePending(id: string, to: 'CONFIRMED' | 'REJECTED', now: Date): Promise<boolean> {
    const { count } = await this.prisma.pendingAssistantAction.updateMany({
      where: { id, status: 'PENDING', expiresAt: { gt: now } },
      data: { status: to, resolvedAt: now },
    });
    return count === 1;
  }

  /** Marks a `PENDING` action whose time ran out as `EXPIRED`. */
  async expire(id: string, now: Date): Promise<void> {
    await this.prisma.pendingAssistantAction.updateMany({
      where: { id, status: 'PENDING', expiresAt: { lte: now } },
      data: { status: 'EXPIRED', resolvedAt: now },
    });
  }

  /** Undoes a confirm whose cart write failed (e.g. sold out), so the shopper can try again. */
  async reopen(id: string): Promise<void> {
    await this.prisma.pendingAssistantAction.updateMany({
      where: { id, status: 'CONFIRMED' },
      data: { status: 'PENDING', resolvedAt: null },
    });
  }
}
