import { Injectable } from '@nestjs/common';

import { isUniqueViolation } from '../database/prisma-errors';
import { PrismaService } from '../database/prisma.service';
import { USER_RECORD_SELECT, type UserRecord } from '../users/users.repository';

export interface NewGoogleCustomer {
  name: string;
  /** Verified by Google and already lower-cased. */
  email: string;
  /** Google `sub`. */
  subject: string;
}

/**
 * A unique constraint fired: another request created the same identity or email first (two
 * taps on "Continue with Google"). The caller re-reads instead of failing.
 */
export class IdentityConflictError extends Error {
  constructor() {
    super('Identity or email already exists');
    this.name = 'IdentityConflictError';
  }
}

/**
 * External sign-in identities (`AuthIdentity`). Only Google exists today, so the methods name it;
 * the `(provider, subject)` unique key is what makes one Google account map to one Dukkan user.
 */
@Injectable()
export class AuthIdentityRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The user a Google account (`sub`) is linked to, if any. */
  async findUserByGoogleSubject(subject: string): Promise<UserRecord | null> {
    const identity = await this.prisma.authIdentity.findUnique({
      where: { provider_subject: { provider: 'GOOGLE', subject } },
      select: { user: { select: USER_RECORD_SELECT } },
    });
    return identity?.user ?? null;
  }

  /** Whether the user already has a Google account linked (any `sub`). */
  async hasGoogleIdentity(userId: string): Promise<boolean> {
    const count = await this.prisma.authIdentity.count({ where: { userId, provider: 'GOOGLE' } });
    return count > 0;
  }

  /**
   * Links a Google account to an existing user. The password (if any) keeps working.
   *
   * @throws IdentityConflictError when this `sub` was linked concurrently.
   */
  async linkGoogle(userId: string, subject: string): Promise<void> {
    try {
      await this.prisma.authIdentity.create({ data: { userId, provider: 'GOOGLE', subject } });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new IdentityConflictError();
      }
      throw error;
    }
  }

  /**
   * Creates a password-less `CUSTOMER` and its Google identity in one statement, so there is never
   * a user without a way to sign in. The role is hard-coded: Google never grants admin rights.
   *
   * @throws IdentityConflictError when the email or `sub` was registered concurrently.
   */
  async createGoogleCustomer(customer: NewGoogleCustomer): Promise<UserRecord> {
    try {
      return await this.prisma.user.create({
        data: {
          name: customer.name,
          email: customer.email,
          passwordHash: null,
          role: 'CUSTOMER',
          identities: { create: { provider: 'GOOGLE', subject: customer.subject } },
        },
        select: USER_RECORD_SELECT,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new IdentityConflictError();
      }
      throw error;
    }
  }
}
