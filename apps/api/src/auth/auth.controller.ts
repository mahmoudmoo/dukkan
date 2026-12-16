import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { z } from 'zod';

import {
  CART_ID_COOKIE,
  GoogleSignInSchema,
  LoginSchema,
  type Session,
  SessionSchema,
  SignupSchema,
} from '@dukkan/shared';

import { CART_MERGE_SERVICE, type CartMergeService } from '../cart/cart-merge.service';
import { AuthCookies, readCookie } from './auth-cookies';
import { type AuthResult, AuthService } from './auth.service';
import { Public } from './decorators/public.decorator';
import { GoogleSignInDto } from './dto/google-sign-in.dto';
import { LoginDto } from './dto/login.dto';
import { SignupDto } from './dto/signup.dto';
import { GoogleAuthService } from './google-auth.service';

import type { Request, Response } from 'express';

/** OpenAPI views of the shared Zod schemas, so Swagger documents exactly what is validated. */
const schemaOf = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
const SESSION_DOC = {
  description: '`{ user }`; the tokens travel only as `HttpOnly` cookies.',
  schema: schemaOf(SessionSchema),
};

/**
 * Session endpoints. HTTP only: every decision lives in `AuthService`. Answers `{ user }` and
 * sets `HttpOnly` cookies; tokens never appear in a response body. Signup, login and Google
 * sign-in are rate limited per IP (brute force, credential stuffing), and every POST passes the
 * global `OriginGuard` (CSRF).
 */
@ApiTags('auth')
@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookies: AuthCookies,
    private readonly googleAuth: GoogleAuthService,
    @Inject(CART_MERGE_SERVICE) private readonly carts: CartMergeService,
  ) {}

  @Post('signup')
  @UseGuards(ThrottlerGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a customer account and start a session',
    description: '409 `EMAIL_TAKEN` when the email is already registered.',
  })
  @ApiBody({ schema: schemaOf(SignupSchema) })
  @ApiCreatedResponse(SESSION_DOC)
  async signup(
    @Body() body: SignupDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Session> {
    return this.signedIn(req, res, await this.auth.signup(body));
  }

  @Post('login')
  @UseGuards(ThrottlerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Sign in with email and password',
    description: '401 `INVALID_CREDENTIALS`, the same for an unknown email and a wrong password.',
  })
  @ApiBody({ schema: schemaOf(LoginSchema) })
  @ApiOkResponse(SESSION_DOC)
  async login(
    @Body() body: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Session> {
    return this.signedIn(req, res, await this.auth.login(body));
  }

  @Post('google')
  @UseGuards(ThrottlerGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Sign in (or sign up as a customer) with a Google ID token',
    description:
      '401 `GOOGLE_TOKEN_INVALID`, 403 `GOOGLE_EMAIL_UNVERIFIED`, 409 `CONFLICT` (email linked ' +
      'to another Google account), 503 `GOOGLE_SIGN_IN_DISABLED` (no client id configured).',
  })
  @ApiBody({ schema: schemaOf(GoogleSignInSchema) })
  @ApiOkResponse(SESSION_DOC)
  async googleSignIn(
    @Body() body: GoogleSignInDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Session> {
    return this.signedIn(req, res, await this.googleAuth.signIn(body));
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotate the refresh token and issue a new access token',
    description: '401 `SESSION_EXPIRED`; a reused refresh token revokes its whole session family.',
  })
  @ApiOkResponse(SESSION_DOC)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<Session> {
    try {
      return this.respond(res, await this.auth.refresh(this.cookies.readRefreshToken(req)));
    } catch (error) {
      // A dead session must not linger in the browser, or the web middleware would keep
      // treating the user as signed in and loop between sign-in and the page.
      this.cookies.clear(res);
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke the refresh token and clear the cookies' })
  @ApiNoContentResponse()
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(this.cookies.readRefreshToken(req));
    this.cookies.clear(res);
  }

  /** A fresh sign-in: the guest cart joins the account, then the cookies are set. */
  private async signedIn(req: Request, res: Response, result: AuthResult): Promise<Session> {
    await this.carts.mergeGuestCart(result.user.id, readCookie(req, CART_ID_COOKIE));
    return this.respond(res, result);
  }

  /** Tokens go to cookies only, never to the body. */
  private respond(res: Response, result: AuthResult): Session {
    this.cookies.set(res, result.tokens);
    return { user: result.user };
  }
}
