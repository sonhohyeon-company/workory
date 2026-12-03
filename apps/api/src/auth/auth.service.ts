import { Inject, Injectable } from '@nestjs/common';
import { generateToken, hashPassword, sha256, signSessionToken, verifyPassword } from '@workory/auth';
import type { LoginInput, SignupInput } from '@workory/shared';
import { APP_CONFIG, type AppConfig } from '../config';
import { AuditService } from '../common/audit.service';
import { badRequest, conflict, unauthorized } from '../common/errors';
import { PrismaService } from '../common/prisma.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private ensureLocal() {
    if (this.config.AUTH_MODE !== 'local') {
      throw badRequest('이 서버는 외부 인증(Supabase)을 사용합니다.', undefined, 'AUTH_MODE');
    }
  }

  async signup(input: SignupInput, meta: { ip?: string; userAgent?: string }) {
    this.ensureLocal();
    if (!input.organizationName && !input.invitationToken) {
      throw badRequest('회사 이름 또는 초대 코드가 필요합니다.');
    }
    const exists = await this.prisma.db.user.findUnique({ where: { email: input.email } });
    if (exists) throw conflict('이미 가입된 이메일입니다.', undefined, 'EMAIL_TAKEN');

    const passwordHash = await hashPassword(input.password);
    const user = await this.prisma.db.$transaction(async (tx) => {
      const u = await tx.user.create({ data: { email: input.email, name: input.name, passwordHash } });
      if (input.invitationToken) {
        await this.acceptInvitationTx(tx, u.id, u.email, input.invitationToken);
      } else if (input.organizationName) {
        const slug = `${input.organizationName.replace(/[^a-zA-Z0-9가-힣]+/g, '-').toLowerCase().slice(0, 30)}-${generateToken(4).toLowerCase()}`;
        const org = await tx.organization.create({
          data: { name: input.organizationName, slug, members: { create: { userId: u.id, role: 'OWNER' } } },
        });
        // 바로 사용할 수 있도록 기본 팀을 만들고 소유자를 팀장으로 지정
        const team = await tx.team.create({ data: { organizationId: org.id, name: '기본팀' } });
        await tx.teamMember.create({ data: { organizationId: org.id, teamId: team.id, userId: u.id, role: 'MANAGER' } });
      }
      return u;
    });
    await this.audit.record({ actorId: user.id, action: 'auth.signup', entityType: 'user', entityId: user.id, ip: meta.ip });
    return this.issueSession(user.id, meta);
  }

  async login(input: LoginInput, meta: { ip?: string; userAgent?: string }) {
    this.ensureLocal();
    const user = await this.prisma.db.user.findUnique({ where: { email: input.email } });
    // 존재하지 않는 계정도 동일한 오류 메시지 (계정 열거 방지)
    const ok = user?.passwordHash ? await verifyPassword(input.password, user.passwordHash) : false;
    if (!user || !ok) {
      await this.audit.record({ action: 'auth.login_failed', entityType: 'user', entityId: user?.id ?? null, ip: meta.ip });
      throw unauthorized('이메일 또는 비밀번호가 올바르지 않습니다.');
    }
    await this.prisma.db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.record({ actorId: user.id, action: 'auth.login', entityType: 'user', entityId: user.id, ip: meta.ip });
    return this.issueSession(user.id, meta);
  }

  async logout(sessionId: string | null) {
    if (!sessionId) return;
    await this.prisma.db.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  private async issueSession(userId: string, meta: { userAgent?: string }) {
    const ttl = this.config.AUTH_SESSION_TTL_HOURS * 3600;
    const session = await this.prisma.db.session.create({
      data: { userId, userAgent: meta.userAgent?.slice(0, 300) ?? null, expiresAt: new Date(Date.now() + ttl * 1000) },
    });
    const token = await signSessionToken({ sub: userId, sid: session.id }, this.config.AUTH_JWT_SECRET, ttl);
    return { token, expiresAt: session.expiresAt, me: await this.me(userId) };
  }

  async me(userId: string) {
    const user = await this.prisma.db.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        timezone: true,
        memberships: {
          where: { status: 'ACTIVE' },
          select: { role: true, organization: { select: { id: true, name: true, slug: true, timezone: true } } },
          orderBy: { createdAt: 'asc' },
        },
        teamMembers: { select: { role: true, team: { select: { id: true, name: true, organizationId: true } } } },
      },
    });
    return {
      user: { id: user.id, email: user.email, name: user.name, timezone: user.timezone },
      organizations: user.memberships.map((m) => ({
        ...m.organization,
        role: m.role,
        teams: user.teamMembers
          .filter((t) => t.team.organizationId === m.organization.id)
          .map((t) => ({ id: t.team.id, name: t.team.name, role: t.role })),
      })),
    };
  }

  /** 초대 수락 (트랜잭션 내부) */
  async acceptInvitationTx(
    tx: Parameters<Parameters<PrismaService['db']['$transaction']>[0]>[0],
    userId: string,
    email: string,
    token: string,
  ) {
    const inv = await tx.invitation.findUnique({ where: { tokenHash: sha256(token) } });
    if (!inv || inv.acceptedAt || inv.revokedAt || inv.expiresAt < new Date()) {
      throw badRequest('초대가 유효하지 않거나 만료되었습니다.', undefined, 'INVITATION_INVALID');
    }
    if (inv.email !== email) throw badRequest('초대받은 이메일과 계정 이메일이 다릅니다.', undefined, 'INVITATION_EMAIL_MISMATCH');
    await tx.organizationMember.upsert({
      where: { organizationId_userId: { organizationId: inv.organizationId, userId } },
      update: {},
      create: { organizationId: inv.organizationId, userId, role: inv.role },
    });
    if (inv.teamId) {
      await tx.teamMember.upsert({
        where: { teamId_userId: { teamId: inv.teamId, userId } },
        update: {},
        create: { organizationId: inv.organizationId, teamId: inv.teamId, userId, role: inv.teamRole },
      });
    }
    await tx.invitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } });
    return inv.organizationId;
  }

  async acceptInvitation(userId: string, email: string, token: string) {
    const orgId = await this.prisma.db.$transaction((tx) => this.acceptInvitationTx(tx, userId, email, token));
    await this.audit.record({ organizationId: orgId, actorId: userId, action: 'invitation.accept', entityType: 'invitation' });
    return { organizationId: orgId };
  }
}
