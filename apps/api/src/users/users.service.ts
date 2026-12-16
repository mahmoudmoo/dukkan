import { Injectable, UnauthorizedException } from '@nestjs/common';

import type { Me } from '@dukkan/shared';

import { toMe } from './to-me';
import { UsersRepository } from './users.repository';

import type { AuthPrincipal } from '../auth/principal';

/** The signed-in user's own profile (`GET /me`). */
@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

  /**
   * The current user, read fresh from the database.
   *
   * @throws UnauthorizedException when the user was deleted after the token was issued.
   */
  async me(principal: AuthPrincipal): Promise<Me> {
    const user = await this.users.findById(principal.userId);
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    return toMe(user);
  }
}
