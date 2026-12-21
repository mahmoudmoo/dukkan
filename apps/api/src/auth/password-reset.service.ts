import { createHash, randomBytes } from 'node:crypto';

import { BadRequestException, Injectable, Logger } from '@nestjs/common';

import {
  ErrorCode,
  PASSWORD_RESET_TTL_MINUTES,
  type PasswordResetConfirmInput,
  type PasswordResetRequestInput,
} from '@dukkan/shared';

import { maskEmail } from '../common/logging/mask-email';
import { AppConfigService } from '../config/app-config.service';
import { Mailer, type MailMessage } from '../mail/mailer';
import { UsersRepository } from '../users/users.repository';
import { PasswordHasher } from './password-hasher';
import { PasswordResetRepository } from './password-reset.repository';
import { RefreshTokenRepository } from './refresh-token.repository';

/** SHA-256 of the token, as stored. A fast hash is fine: the token is 256 random bits. */
export function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** 32 random bytes in base64url (43 characters), safe in a URL as it is. */
export function newResetToken(): string {
  return randomBytes(32).toString('base64url');
}

function resetTokenInvalid(): BadRequestException {
  return new BadRequestException({
    code: ErrorCode.RESET_TOKEN_INVALID,
    message: 'This reset link is invalid or has expired. Ask for a new one.',
  });
}

/** The email, in the language the shopper used on the request page. */
export function resetEmail(to: string, link: string, locale: 'ar' | 'en'): MailMessage {
  if (locale === 'ar') {
    return {
      to,
      subject: 'دكّان: غيّر كلمة السر',
      text:
        `حد طلب تغيير كلمة السر لحسابك في دكّان. افتح الرابط ده واختار كلمة سر جديدة:\n\n${link}\n\n` +
        `الرابط شغال ${PASSWORD_RESET_TTL_MINUTES} دقيقة ومرة واحدة بس. ` +
        'لو مش إنت اللي طلبت، تجاهل الإيميل ده وكلمة السر هتفضل زي ما هي.',
    };
  }
  return {
    to,
    subject: 'Dukkan: reset your password',
    text:
      `Someone asked to reset the password of your Dukkan account. Open this link to choose a ` +
      `new one:\n\n${link}\n\nThe link works once, for ${PASSWORD_RESET_TTL_MINUTES} minutes. ` +
      'If it was not you, ignore this email and your password stays the same.',
  };
}

/**
 * Forgot password: an emailed single-use link, then a new password. The request never tells
 * whether an email has an account, and the new password signs every device out.
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly tokens: PasswordResetRepository,
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly passwords: PasswordHasher,
    private readonly mailer: Mailer,
    private readonly config: AppConfigService,
  ) {}

  /**
   * Emails a reset link when the address has an account. Unknown addresses and mail failures
   * end the same way for the caller (no account enumeration); both are logged with the email
   * masked, and the token never reaches a log.
   */
  async request(input: PasswordResetRequestInput, now = new Date()): Promise<void> {
    const user = await this.users.findByEmail(input.email);
    const emailMasked = maskEmail(input.email);
    if (user === null) {
      this.logger.log({ emailMasked }, 'Password reset asked for an unknown email');
      return;
    }
    if (!this.mailer.enabled) {
      this.logger.warn({ userId: user.id }, 'Password reset asked but no mailer is configured');
      return;
    }
    const token = newResetToken();
    const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MINUTES * 60_000);
    await this.tokens.replace(user.id, hashResetToken(token), expiresAt);
    try {
      await this.mailer.send(
        resetEmail(user.email, this.linkFor(token, input.locale), input.locale),
      );
      this.logger.log({ userId: user.id }, 'Password reset email sent');
    } catch (error) {
      const reason = error instanceof Error ? error.message.slice(0, 120) : 'unknown';
      this.logger.error({ userId: user.id, reason }, 'Password reset email failed');
    }
  }

  /**
   * Sets the new password, uses up the link and revokes every refresh token of the account.
   *
   * @throws BadRequestException `RESET_TOKEN_INVALID` for an unknown, used or expired link.
   */
  async confirm(input: PasswordResetConfirmInput, now = new Date()): Promise<void> {
    const userId = await this.tokens.consume(hashResetToken(input.token), now);
    if (userId === null) throw resetTokenInvalid();
    await this.users.setPasswordHash(userId, await this.passwords.hash(input.password));
    const revoked = await this.refreshTokens.revokeAllForUser(userId);
    this.logger.log({ userId, revoked }, 'Password reset; every session signed out');
  }

  /** The storefront page that reads the token from the URL. */
  linkFor(token: string, locale: 'ar' | 'en'): string {
    return `${this.config.get('WEB_APP_URL')}/${locale}/reset-password?token=${token}`;
  }
}
