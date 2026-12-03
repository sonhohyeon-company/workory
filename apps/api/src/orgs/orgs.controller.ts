import { Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { generateToken, sha256 } from '@workory/auth';
import {
  addTeamMemberSchema,
  createInvitationSchema,
  createTeamSchema,
  type CreateInvitationInput,
} from '@workory/shared';
import { z } from 'zod';
import { AuditService } from '../common/audit.service';
import { canManageTeam, CurrentUser, isOrgAdmin, Org, OrgRoles, type AuthUser, type OrgContext } from '../common/context';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { ApiZodBody, parseId, ZodBody } from '../common/zod';
import { OrgGuard } from './org.guard';

const orgSettingsSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  timezone: z.string().max(60).optional(),
  hoursPerManDay: z.number().int().min(1).max(24).optional(),
  daysPerManMonth: z.number().int().min(1).max(31).optional(),
  allowOverlap: z.boolean().optional(),
  externalAiEnabled: z.boolean().optional(),
  monthlyAiLimit: z.number().int().min(0).max(1_000_000).optional(),
});

const updateMemberSchema = z.object({ role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']).optional(), status: z.enum(['ACTIVE', 'DISABLED']).optional() });

@ApiTags('organizations')
@UseGuards(OrgGuard)
@Controller('orgs/:orgId')
export class OrgsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async detail(@Org() ctx: OrgContext) {
    const org = await this.prisma.db.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
    const teams = await this.prisma.db.team.findMany({
      where: { organizationId: ctx.orgId },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, department: { select: { name: true } }, _count: { select: { members: true } } },
    });
    return {
      organization: org,
      myRole: ctx.role,
      myTeamIds: ctx.teamIds,
      managedTeamIds: ctx.managedTeamIds,
      teams: teams.map((t) => ({ id: t.id, name: t.name, department: t.department?.name ?? null, memberCount: t._count.members })),
    };
  }

  @Patch('settings')
  @OrgRoles('OWNER')
  @ApiZodBody(orgSettingsSchema)
  async updateSettings(@Org() ctx: OrgContext, @ZodBody(orgSettingsSchema) body: z.infer<typeof orgSettingsSchema>) {
    if (body.timezone) {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: body.timezone });
      } catch {
        throw badRequest('지원하지 않는 시간대입니다.');
      }
    }
    const org = await this.prisma.db.organization.update({ where: { id: ctx.orgId }, data: body });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'org.settings_update', entityType: 'organization', entityId: ctx.orgId, metadata: { fields: Object.keys(body), externalAiEnabled: body.externalAiEnabled } });
    return org;
  }

  @Get('members')
  async members(@Org() ctx: OrgContext) {
    if (ctx.role === 'MEMBER' && ctx.managedTeamIds.length === 0) {
      // 일반 팀원은 같은 팀 구성원만 조회
      const rows = await this.prisma.db.teamMember.findMany({
        where: { organizationId: ctx.orgId, teamId: { in: ctx.teamIds } },
        select: { role: true, team: { select: { id: true, name: true } }, user: { select: { id: true, name: true, email: true } } },
      });
      return rows.map((r) => ({ user: r.user, teams: [{ ...r.team, role: r.role }] }));
    }
    const members = await this.prisma.db.organizationMember.findMany({
      where: { organizationId: ctx.orgId },
      orderBy: { createdAt: 'asc' },
      select: { role: true, status: true, user: { select: { id: true, name: true, email: true } } },
    });
    const teamRows = await this.prisma.db.teamMember.findMany({
      where: { organizationId: ctx.orgId },
      select: { userId: true, role: true, team: { select: { id: true, name: true } } },
    });
    return members.map((m) => ({
      user: m.user,
      role: m.role,
      status: m.status,
      teams: teamRows.filter((t) => t.userId === m.user.id).map((t) => ({ ...t.team, role: t.role })),
    }));
  }

  @Patch('members/:userId')
  @OrgRoles('OWNER', 'ADMIN')
  @ApiZodBody(updateMemberSchema)
  async updateMember(@Org() ctx: OrgContext, @Param('userId') userIdRaw: string, @ZodBody(updateMemberSchema) body: z.infer<typeof updateMemberSchema>) {
    const userId = parseId(userIdRaw);
    const m = await this.prisma.db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: ctx.orgId, userId } } });
    if (!m) throw notFound();
    if (m.role === 'OWNER') throw forbidden('조직 소유자의 역할은 변경할 수 없습니다.');
    if (ctx.role === 'ADMIN' && body.role === 'ADMIN') throw forbidden('관리자 지정은 소유자만 가능합니다.');
    const updated = await this.prisma.db.organizationMember.update({ where: { id: m.id }, data: body });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'member.update', entityType: 'user', entityId: userId, metadata: body });
    return updated;
  }

  // ── 팀 ───────────────────────────────────────────────
  @Post('teams')
  @OrgRoles('OWNER', 'ADMIN')
  @ApiZodBody(createTeamSchema)
  async createTeam(@Org() ctx: OrgContext, @ZodBody(createTeamSchema) body: z.infer<typeof createTeamSchema>) {
    let departmentId: string | null = null;
    if (body.departmentName) {
      const dept = await this.prisma.db.department.upsert({
        where: { organizationId_name: { organizationId: ctx.orgId, name: body.departmentName } },
        update: {},
        create: { organizationId: ctx.orgId, name: body.departmentName },
      });
      departmentId = dept.id;
    }
    const team = await this.prisma.db.team.create({ data: { organizationId: ctx.orgId, name: body.name, departmentId } });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'team.create', entityType: 'team', entityId: team.id });
    return team;
  }

  @Get('teams/:teamId/members')
  async teamMembers(@Org() ctx: OrgContext, @Param('teamId') teamIdRaw: string) {
    const teamId = parseId(teamIdRaw);
    if (!canManageTeam(ctx, teamId) && !ctx.teamIds.includes(teamId)) throw notFound('팀을 찾을 수 없습니다.');
    return this.prisma.db.teamMember.findMany({
      where: { organizationId: ctx.orgId, teamId },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
      select: { role: true, user: { select: { id: true, name: true, email: true } } },
    });
  }

  @Post('teams/:teamId/members')
  @ApiZodBody(addTeamMemberSchema)
  async addTeamMember(@Org() ctx: OrgContext, @Param('teamId') teamIdRaw: string, @ZodBody(addTeamMemberSchema) body: z.infer<typeof addTeamMemberSchema>) {
    const teamId = parseId(teamIdRaw);
    if (!isOrgAdmin(ctx)) throw forbidden();
    const team = await this.prisma.db.team.findFirst({ where: { id: teamId, organizationId: ctx.orgId } });
    if (!team) throw notFound('팀을 찾을 수 없습니다.');
    const member = await this.prisma.db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: ctx.orgId, userId: body.userId } } });
    if (!member) throw badRequest('조직 구성원이 아닙니다.');
    const row = await this.prisma.db.teamMember.upsert({
      where: { teamId_userId: { teamId, userId: body.userId } },
      update: { role: body.role },
      create: { organizationId: ctx.orgId, teamId, userId: body.userId, role: body.role },
    });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'team.member_upsert', entityType: 'team', entityId: teamId, metadata: { userId: body.userId, role: body.role } });
    return row;
  }

  @Delete('teams/:teamId/members/:userId')
  @OrgRoles('OWNER', 'ADMIN')
  async removeTeamMember(@Org() ctx: OrgContext, @Param('teamId') teamIdRaw: string, @Param('userId') userIdRaw: string) {
    const teamId = parseId(teamIdRaw);
    const userId = parseId(userIdRaw);
    const res = await this.prisma.db.teamMember.deleteMany({ where: { organizationId: ctx.orgId, teamId, userId } });
    if (res.count === 0) throw notFound();
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'team.member_remove', entityType: 'team', entityId: teamId, metadata: { userId } });
    return { ok: true };
  }

  // ── 초대 ─────────────────────────────────────────────
  @Get('invitations')
  @OrgRoles('OWNER', 'ADMIN')
  invitations(@Org() ctx: OrgContext) {
    return this.prisma.db.invitation.findMany({
      where: { organizationId: ctx.orgId, acceptedAt: null, revokedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { id: true, email: true, role: true, teamId: true, teamRole: true, expiresAt: true, createdAt: true },
    });
  }

  /** 초대 생성. 토큰 원문은 응답으로 한 번만 반환 (이메일 발송은 후속 단계) */
  @Post('invitations')
  @OrgRoles('OWNER', 'ADMIN')
  @ApiZodBody(createInvitationSchema)
  async invite(@Org() ctx: OrgContext, @CurrentUser() user: AuthUser, @ZodBody(createInvitationSchema) body: CreateInvitationInput) {
    if (body.role === 'ADMIN' && ctx.role !== 'OWNER') throw forbidden('관리자 초대는 소유자만 가능합니다.');
    if (body.teamId) {
      const team = await this.prisma.db.team.findFirst({ where: { id: body.teamId, organizationId: ctx.orgId } });
      if (!team) throw badRequest('팀을 찾을 수 없습니다.');
    }
    const existingUser = await this.prisma.db.user.findUnique({ where: { email: body.email } });
    if (existingUser) {
      const m = await this.prisma.db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: ctx.orgId, userId: existingUser.id } } });
      if (m) throw conflict('이미 조직 구성원입니다.');
    }
    const token = generateToken();
    const inv = await this.prisma.db.invitation.create({
      data: {
        organizationId: ctx.orgId,
        email: body.email,
        role: body.role,
        teamId: body.teamId ?? null,
        teamRole: body.teamRole,
        tokenHash: sha256(token),
        invitedById: user.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      },
    });
    await this.audit.record({ organizationId: ctx.orgId, actorId: user.id, action: 'invitation.create', entityType: 'invitation', entityId: inv.id, metadata: { role: body.role } });
    return { id: inv.id, email: inv.email, expiresAt: inv.expiresAt, token, invitePath: `/invite/${token}` };
  }

  @Delete('invitations/:id')
  @OrgRoles('OWNER', 'ADMIN')
  async revokeInvitation(@Org() ctx: OrgContext, @Param('id') idRaw: string) {
    const id = parseId(idRaw);
    const res = await this.prisma.db.invitation.updateMany({ where: { id, organizationId: ctx.orgId, acceptedAt: null }, data: { revokedAt: new Date() } });
    if (res.count === 0) throw notFound();
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'invitation.revoke', entityType: 'invitation', entityId: id });
    return { ok: true };
  }

  @Get('audit-logs')
  @OrgRoles('OWNER', 'ADMIN')
  auditLogs(@Org() ctx: OrgContext) {
    return this.prisma.db.auditLog.findMany({ where: { organizationId: ctx.orgId }, orderBy: { createdAt: 'desc' }, take: 100 });
  }
}
