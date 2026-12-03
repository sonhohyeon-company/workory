import { Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { acceptInvitationSchema, loginSchema, signupSchema, type LoginInput, type SignupInput } from '@workory/shared';
import type { Request, Response } from 'express';
import { APP_CONFIG, type AppConfig } from '../config';
import { CurrentUser, Public, type AuthUser } from '../common/context';
import { ApiZodBody, ZodBody } from '../common/zod';
import { SESSION_COOKIE } from './auth.guard';
import { AuthService } from './auth.service';

/** 로그인·가입 시도 제한 (IP당 분당). 기본 10, E2E 등 반복 테스트에서만 AUTH_RATE_LIMIT 로 상향 */
const AUTH_LIMIT = Math.max(1, Number(process.env.AUTH_RATE_LIMIT ?? 10) || 10);

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private setCookie(res: Response, token: string, expiresAt: Date) {
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.NODE_ENV === 'production',
      path: '/',
      expires: expiresAt,
    });
  }

  /** 모바일 앱은 x-workory-client: mobile 헤더로 토큰을 본문으로 받는다 (SecureStore 저장). 웹은 httpOnly 쿠키만 사용. */
  private respond(req: Request, res: Response, result: { token: string; expiresAt: Date; me: unknown }) {
    this.setCookie(res, result.token, result.expiresAt);
    const mobile = req.headers['x-workory-client'] === 'mobile';
    return { ...(result.me as object), ...(mobile ? { accessToken: result.token, expiresAt: result.expiresAt } : {}) };
  }

  @Public()
  @Throttle({ default: { limit: AUTH_LIMIT, ttl: 60_000 } })
  @Post('signup')
  @ApiZodBody(signupSchema)
  async signup(@ZodBody(signupSchema) body: SignupInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.signup(body, { ip: req.ip, userAgent: req.headers['user-agent'] });
    return this.respond(req, res, result);
  }

  @Public()
  @Throttle({ default: { limit: AUTH_LIMIT, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  @ApiZodBody(loginSchema)
  async login(@ZodBody(loginSchema) body: LoginInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(body, { ip: req.ip, userAgent: req.headers['user-agent'] });
    return this.respond(req, res, result);
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(user.sessionId);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  @Post('invitations/accept')
  @HttpCode(200)
  @ApiZodBody(acceptInvitationSchema)
  accept(@CurrentUser() user: AuthUser, @ZodBody(acceptInvitationSchema) body: { token: string }) {
    return this.auth.acceptInvitation(user.id, user.email, body.token);
  }
}
