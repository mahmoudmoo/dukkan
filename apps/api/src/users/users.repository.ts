import { Injectable } from '@nestjs/common';

import type { Role } from '@dukkan/shared';

import { isUniqueViolation } from '../database/prisma-errors';
import { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';

/** The fields auth and `/me` need about a user. `passwordHash` never leaves the auth service. */
export interface UserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string | null;
  role: Role;
}

export interface NewCustomer {
  name: string;
  /** Already normalised (trimmed, lower-cased). */
  email: string;
  /** argon2id; `null` for an account created by Google sign-in. */
  passwordHash: string | null;
}

/** Thrown by `createCustomer` when the email is already registered. */
export class EmailTakenError extends Error {
  constructor() {
    super('Email already registered');
    this.name = 'EmailTakenError';
  }
}

/** Columns of a `UserRecord`; shared with the auth-identity repository. */
export const USER_RECORD_SELECT = {
  id: true,
  email: true,
  name: true,
  passwordHash: true,
  role: true,
} satisfies Prisma.UserSelect;

/** Database access for users (module pattern: the only layer that touches Prisma). */
@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByEmail(email: string): Promise<UserRecord | null> {
    return this.prisma.user.findUnique({ where: { email }, select: USER_RECORD_SELECT });
  }

  findById(id: string): Promise<UserRecord | null> {
    return this.prisma.user.findUnique({ where: { id }, select: USER_RECORD_SELECT });
  }

  /**
   * Creates a `CUSTOMER` account. The role is hard-coded here, not passed in, so no caller can
   * ever create an admin through signup (privilege escalation, Standards §10).
   *
   * @throws EmailTakenError when the unique email constraint fires. Checking first and inserting
   * second would race two concurrent signups; the constraint is the source of truth.
   */
  async createCustomer(customer: NewCustomer): Promise<UserRecord> {
    try {
      return await this.prisma.user.create({
        data: { ...customer, role: 'CUSTOMER' },
        select: USER_RECORD_SELECT,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new EmailTakenError();
      }
      throw error;
    }
  }

  /** Replaces the password hash (forgot password). The caller has already proven who the user is. */
  async setPasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.prisma.user.update({ where: { id }, data: { passwordHash } });
  }

  /**
   * Makes the user an `ADMIN`. Only `AuthService` calls this, and only for an email listed in
   * `ADMIN_EMAILS` that has just proven it owns the account.
   */
  promoteToAdmin(id: string): Promise<UserRecord> {
    return this.prisma.user.update({
      where: { id },
      data: { role: 'ADMIN' },
      select: USER_RECORD_SELECT,
    });
  }
}
