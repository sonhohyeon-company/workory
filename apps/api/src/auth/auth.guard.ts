import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createSupabaseVerifier, verifySessionToken } from '@workory/auth';
import { APP_CONFIG, type AppConfig } from '../config';
import { IS_PUBLIC, type AppRequest } from '../common/context';
import { forbidden, unauthorized } from '../common/errors';
import { PrismaService } from '../common/prisma.service';

export const SESSION_COOKIE = 'workory_session';
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

@Injectable()
export class AuthGuard implements CanActivate {
  private readonly supabaseVerify?: ReturnType<typeof createSupabaseVerifier>;

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    if (config.AUTH_MODE === 'supabase' && config.SUPABASE_URL) {
      this.supabaseVerify = createSupabaseVerifier(config.SUPABASE_URL, config.SUPABASE_JWT_AUDIENCE);
    }
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;
    const req = context.switchToHttp().getRequest<AppRequest>();

    const header = req.headers.authorization;
    const bearer = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : undefined;
    const cookie = req.cookies?.[SESSION_COOKIE];
    const token = bearer ?? cookie;
    if (!token) throw unauthorized();

    // 쿠키 인증의 상태 변경 요청은 커스텀 헤더를 요구 (CSRF 방어: 교차 출처 요청은 CORS 사전 요청에서 차단됨)
    if (!bearer && MUTATING.has(req.method) && req.headers['x-requested-with'] !== 'workory') {
      throw forbidden('요청 출처를 확인할 수 없습니다.');
    }

    if (this.config.AUTH_MODE === 'supabase') {
      req.user = await this.authenticateSupabase(token);
      return true;
    }

    let claims;
    try {
      claims = await verifySessionToken(token, this.config.AUTH_JWT_SECRET);
    } catch {
      throw unauthorized('세션이 만료되었거나 올바르지 않습니다.');
    }
    const session = await this.prisma.db.session.findUnique({
      where: { id: claims.sid },
      include: { user: { select: { id: true, email: true, name: true } } },
    });
    if (!session || session.userId !== claims.sub || session.revokedAt || session.expiresAt < new Date()) {
      throw unauthorized('세션이 만료되었습니다. 다시 로그인하세요.');
    }
    req.user = { ...session.user, sessionId: session.id };
    return true;
  }

  private async authenticateSupabase(token: string) {
    if (!this.supabaseVerify) throw unauthorized('Supabase 인증이 설정되지 않았습니다.');
    let payload;
    try {
      payload = await this.supabaseVerify(token);
    } catch {
      throw unauthorized('토큰 검증에 실패했습니다.');
    }
    const email = (payload.email ?? '').toLowerCase();
    let user = await this.prisma.db.user.findUnique({ where: { externalAuthId: payload.sub } });
    if (!user) {
      if (!email) throw unauthorized('이메일 정보가 없는 토큰입니다.');
      // 최초 로그인: 같은 이메일의 기존 로컬 계정은 자동 연결하지 않는다 (계정 탈취 방지)
      const existing = await this.prisma.db.user.findUnique({ where: { email } });
      if (existing) throw forbidden('이미 존재하는 계정입니다. 관리자에게 계정 연결을 요청하세요.');
      user = await this.prisma.db.user.create({
        data: { email, name: email.split('@')[0] ?? email, authProvider: 'SUPABASE', externalAuthId: payload.sub },
      });
    }
    return { id: user.id, email: user.email, name: user.name, sessionId: null };
  }
}
