import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { OrgRole } from '@workory/shared';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  sessionId: string | null;
}

export interface OrgContext {
  orgId: string;
  userId: string;
  role: OrgRole;
  timezone: string;
  allowOverlap: boolean;
  externalAiEnabled: boolean;
  monthlyAiLimit: number;
  hoursPerManDay: number;
  daysPerManMonth: number;
  /** 소속 팀 */
  teamIds: string[];
  /** 팀장으로 관리하는 팀 */
  managedTeamIds: string[];
  /** 조직의 전체 팀 ID (팀 ID 가 이 조직 소속인지 검증용) */
  orgTeamIds: string[];
}

export interface AppRequest {
  user?: AuthUser;
  org?: OrgContext;
  ip?: string;
  headers: Record<string, string | string[] | undefined>;
  method: string;
  cookies?: Record<string, string>;
  params: Record<string, string>;
}

export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ORG_ROLES_KEY = 'orgRoles';
/** 조직 역할 제한 (예: @OrgRoles('OWNER', 'ADMIN')) */
export const OrgRoles = (...roles: OrgRole[]) => SetMetadata(ORG_ROLES_KEY, roles);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest<AppRequest>().user as AuthUser;
});

export const Org = createParamDecorator((_: unknown, ctx: ExecutionContext): OrgContext => {
  return ctx.switchToHttp().getRequest<AppRequest>().org as OrgContext;
});

export const isOrgAdmin = (ctx: OrgContext) => ctx.role === 'OWNER' || ctx.role === 'ADMIN';
/** 팀 보고 조회·승인 권한: 조직 관리자 또는 해당 팀 팀장 */
export const canManageTeam = (ctx: OrgContext, teamId: string) =>
  ctx.orgTeamIds.includes(teamId) && (isOrgAdmin(ctx) || ctx.managedTeamIds.includes(teamId));
/** 팀 요약(주간보고·대시보드) 읽기: 관리 권한 또는 소속 팀의 Viewer */
export const canViewTeamSummary = (ctx: OrgContext, teamId: string) =>
  canManageTeam(ctx, teamId) || (ctx.role === 'VIEWER' && ctx.orgTeamIds.includes(teamId) && ctx.teamIds.includes(teamId));
