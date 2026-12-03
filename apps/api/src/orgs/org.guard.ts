import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { OrgRole } from '@workory/shared';
import { ORG_ROLES_KEY, type AppRequest } from '../common/context';
import { forbidden, notFound } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { parseId } from '../common/zod';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * /orgs/:orgId/* 요청의 조직 소속과 역할을 서버에서 검증한다.
 * 클라이언트가 보낸 orgId 는 인증된 사용자의 소속 확인 후에만 사용된다.
 * 소속이 아니면 존재 여부를 노출하지 않도록 404 를 반환한다.
 */
@Injectable()
export class OrgGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AppRequest>();
    const user = req.user;
    if (!user) throw forbidden();
    const orgId = parseId(req.params.orgId ?? '');
    const membership = await this.prisma.db.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: orgId, userId: user.id } },
      include: { organization: true },
    });
    if (!membership || membership.status !== 'ACTIVE') throw notFound('조직을 찾을 수 없습니다.');

    const teams = await this.prisma.db.teamMember.findMany({
      where: { organizationId: orgId, userId: user.id },
      select: { teamId: true, role: true },
    });
    const orgTeams = await this.prisma.db.team.findMany({ where: { organizationId: orgId }, select: { id: true } });
    const org = membership.organization;
    req.org = {
      orgId,
      userId: user.id,
      role: membership.role,
      timezone: org.timezone,
      allowOverlap: org.allowOverlap,
      externalAiEnabled: org.externalAiEnabled,
      monthlyAiLimit: org.monthlyAiLimit,
      hoursPerManDay: org.hoursPerManDay,
      daysPerManMonth: org.daysPerManMonth,
      teamIds: teams.map((t) => t.teamId),
      managedTeamIds: teams.filter((t) => t.role === 'MANAGER').map((t) => t.teamId),
      orgTeamIds: orgTeams.map((t) => t.id),
    };

    if (membership.role === 'VIEWER' && MUTATING.has(req.method)) {
      throw forbidden('열람자는 데이터를 변경할 수 없습니다.');
    }
    const roles = this.reflector.getAllAndOverride<OrgRole[] | undefined>(ORG_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (roles && !roles.includes(membership.role)) throw forbidden();
    return true;
  }
}
