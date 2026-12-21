import { Injectable } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';

/** Persistence for forgot-password tokens. Only SHA-256 hashes are stored. */
@Injectable()
export class PasswordResetRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Stores a new token and deletes the user's unused ones, so only the newest link works. */
  async replace(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.deleteMany({ where: { userId, usedAt: null } }),
      this.prisma.passwordResetToken.create({ data: { userId, tokenHash, expiresAt } }),
    ]);
  }

  /**
   * Marks a live token used and returns its user. The `usedAt: null` and expiry conditions make
   * this a compare-and-set: two requests with the same link cannot both succeed.
   *
   * @returns the user id, or `null` for an unknown, used or expired token.
   */
  async consume(tokenHash: string, now: Date): Promise<string | null> {
    // Looked up by its hash through the unique index, so no secret is ever compared here.
    const row = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true },
    });
    if (row === null) return null;
    const { count } = await this.prisma.passwordResetToken.updateMany({
      where: { id: row.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    return count === 1 ? row.userId : null;
  }
}
