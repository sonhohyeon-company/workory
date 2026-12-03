import { Injectable } from '@nestjs/common';
import {
  addDays,
  buildDailySnapshot,
  findOverlaps,
  isValidDateString,
  toLocalDate,
  type DailySnapshot,
} from '@workory/shared';
import { AuditService } from '../common/audit.service';
import { canManageTeam, type OrgContext } from '../common/context';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { workLogInclude } from '../work-logs/work-logs.service';

@Injectable()
export class DailyReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** 제출 전 점검: 실행 중 타이머, 프로젝트 누락, 미확인 문장, 시간 중복 */
  async precheck(ctx: OrgContext, date: string) {
    const logs = await this.prisma.db.workLog.findMany({
      where: { organizationId: ctx.orgId, userId: ctx.userId, localDate: new Date(date) },
      orderBy: { startedAt: 'asc' },
      include: workLogInclude,
    });
    const problems: Array<{ code: string; message: string; workLogIds?: string[] }> = [];
    const running = logs.filter((l) => !l.endedAt);
    if (running.length) problems.push({ code: 'TIMER_RUNNING', message: '실행 중인 타이머를 먼저 종료하세요.', workLogIds: running.map((l) => l.id) });
    const work = logs.filter((l) => l.kind === 'WORK' && l.endedAt);
    if (work.length === 0) problems.push({ code: 'NO_WORK', message: '제출할 업무 기록이 없습니다.' });
    const noProject = work.filter((l) => !l.projectId);
    if (noProject.length) problems.push({ code: 'MISSING_PROJECT', message: '프로젝트가 지정되지 않은 업무가 있습니다.', workLogIds: noProject.map((l) => l.id) });
    const unconfirmed = work.filter((l) => !l.reportConfirmedAt);
    if (unconfirmed.length) problems.push({ code: 'UNCONFIRMED_TEXT', message: '보고 문장을 확인하지 않은 업무가 있습니다.', workLogIds: unconfirmed.map((l) => l.id) });
    const overlaps = findOverlaps(logs.filter((l) => l.endedAt).map((l) => ({ id: l.id, start: l.startedAt, end: l.endedAt as Date })));
    if (overlaps.length && !ctx.allowOverlap) {
      problems.push({ code: 'OVERLAP', message: '시간이 겹치는 업무가 있습니다.', workLogIds: [...new Set(overlaps.flatMap((o) => [o.aId, o.bId]))] });
    }
    return { logs, problems };
  }

  async submit(ctx: OrgContext, input: { date: string; teamId?: string; note?: string }) {
    const today = toLocalDate(new Date(), ctx.timezone);
    if (input.date > today) throw badRequest('미래 날짜의 보고는 제출할 수 없습니다.');
    const teamId = input.teamId ?? ctx.teamIds[0];
    if (!teamId || !ctx.teamIds.includes(teamId)) throw badRequest('소속 팀이 없어 제출할 수 없습니다. 관리자에게 팀 배정을 요청하세요.', undefined, 'NO_TEAM');

    const { logs, problems } = await this.precheck(ctx, input.date);
    if (problems.length) throw badRequest('제출 전 점검에서 문제가 발견되었습니다.', problems, 'PRECHECK_FAILED');

    const [user, team] = await Promise.all([
      this.prisma.db.user.findUniqueOrThrow({ where: { id: ctx.userId }, select: { id: true, name: true } }),
      this.prisma.db.team.findFirstOrThrow({ where: { id: teamId, organizationId: ctx.orgId }, select: { id: true, name: true } }),
    ]);
    const snapshot = buildDailySnapshot({
      date: input.date,
      timezone: ctx.timezone,
      user,
      team,
      note: input.note ?? null,
      logs: logs.map((l) => ({ ...l, endedAt: l.endedAt as Date, durationSec: l.durationSec ?? 0 })),
    });

    const report = await this.prisma.db.$transaction(async (tx) => {
      const existing = await tx.dailyReport.findUnique({
        where: { organizationId_userId_reportDate: { organizationId: ctx.orgId, userId: ctx.userId, reportDate: new Date(input.date) } },
      });
      if (existing && (existing.status === 'SUBMITTED' || existing.status === 'APPROVED')) {
        throw conflict('이미 제출된 보고서입니다.', { status: existing.status }, 'ALREADY_SUBMITTED');
      }
      const version = (existing?.currentVersion ?? 0) + 1;
      const now = new Date();
      const r = existing
        ? await tx.dailyReport.update({
            where: { id: existing.id },
            data: { status: 'SUBMITTED', currentVersion: version, teamId, note: input.note ?? null, submittedAt: now, decidedAt: null, decidedById: null },
          })
        : await tx.dailyReport.create({
            data: {
              organizationId: ctx.orgId,
              userId: ctx.userId,
              teamId,
              reportDate: new Date(input.date),
              status: 'SUBMITTED',
              currentVersion: version,
              note: input.note ?? null,
              submittedAt: now,
            },
          });
      await tx.dailyReportVersion.create({
        data: {
          organizationId: ctx.orgId,
          dailyReportId: r.id,
          version,
          snapshot: snapshot as object,
          totalSec: snapshot.totalWorkSec,
          submittedById: ctx.userId,
        },
      });
      return r;
    });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'daily_report.submit', entityType: 'daily_report', entityId: report.id, metadata: { version: report.currentVersion } });
    return this.detail(ctx, report.id);
  }

  /** 승인 전 제출 취소 → 작성 중으로 되돌림 (제출 버전은 보존) */
  async withdraw(ctx: OrgContext, date: string) {
    const res = await this.prisma.db.dailyReport.updateMany({
      where: { organizationId: ctx.orgId, userId: ctx.userId, reportDate: new Date(date), status: 'SUBMITTED' },
      data: { status: 'DRAFT', submittedAt: null },
    });
    if (res.count === 0) throw conflict('제출 취소할 수 있는 보고서가 없습니다. (승인 전 제출 상태만 가능)');
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'daily_report.withdraw', entityType: 'daily_report', metadata: { date } });
    return { ok: true };
  }

  async listMine(ctx: OrgContext, from: string, to: string) {
    return this.prisma.db.dailyReport.findMany({
      where: { organizationId: ctx.orgId, userId: ctx.userId, reportDate: { gte: new Date(from), lte: new Date(to) } },
      orderBy: { reportDate: 'desc' },
      select: { id: true, reportDate: true, status: true, currentVersion: true, submittedAt: true, decidedAt: true, decisionComment: true, team: { select: { id: true, name: true } } },
    });
  }

  async detail(ctx: OrgContext, id: string) {
    const report = await this.prisma.db.dailyReport.findFirst({
      where: { id, organizationId: ctx.orgId },
      include: {
        user: { select: { id: true, name: true, email: true } },
        team: { select: { id: true, name: true } },
        versions: { orderBy: { version: 'desc' }, select: { version: true, createdAt: true, totalSec: true, snapshot: true } },
        approvals: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!report) throw notFound('보고서를 찾을 수 없습니다.');
    const own = report.userId === ctx.userId;
    if (!own && !canManageTeam(ctx, report.teamId)) throw notFound('보고서를 찾을 수 없습니다.');
    // 팀장은 작성 중(DRAFT) 보고의 과거 버전만 볼 수 있다 (작성 중 데이터는 비공개)
    const current = report.versions.find((v) => v.version === report.currentVersion) ?? report.versions[0] ?? null;
    const approvers = await this.prisma.db.user.findMany({ where: { id: { in: report.approvals.map((a) => a.actorId) } }, select: { id: true, name: true } });
    const names = new Map(approvers.map((a) => [a.id, a.name]));
    return {
      id: report.id,
      date: report.reportDate.toISOString().slice(0, 10),
      status: report.status,
      currentVersion: report.currentVersion,
      note: report.note,
      submittedAt: report.submittedAt,
      decidedAt: report.decidedAt,
      decisionComment: report.decisionComment,
      user: report.user,
      team: report.team,
      snapshot: (current?.snapshot ?? null) as DailySnapshot | null,
      versions: report.versions.map((v) => ({ version: v.version, createdAt: v.createdAt, totalSec: v.totalSec })),
      approvals: report.approvals.map((a) => ({ ...a, actorName: names.get(a.actorId) ?? null })),
      canDecide: !own && canManageTeam(ctx, report.teamId) && report.status === 'SUBMITTED',
    };
  }

  async version(ctx: OrgContext, id: string, version: number) {
    await this.detail(ctx, id); // 권한 확인
    const v = await this.prisma.db.dailyReportVersion.findFirst({ where: { dailyReportId: id, organizationId: ctx.orgId, version } });
    if (!v) throw notFound();
    return v;
  }

  async decide(ctx: OrgContext, id: string, action: 'APPROVE' | 'REJECT', comment?: string) {
    const report = await this.prisma.db.dailyReport.findFirst({ where: { id, organizationId: ctx.orgId } });
    if (!report) throw notFound('보고서를 찾을 수 없습니다.');
    if (!canManageTeam(ctx, report.teamId)) throw notFound('보고서를 찾을 수 없습니다.');
    if (report.userId === ctx.userId) throw forbidden('본인 보고서는 승인/반려할 수 없습니다.');
    const result = await this.prisma.db.$transaction(async (tx) => {
      // 상태 조건부 갱신으로 동시 승인/반려 경합 방지
      const updated = await tx.dailyReport.updateMany({
        where: { id, status: 'SUBMITTED', currentVersion: report.currentVersion },
        data: {
          status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
          decidedAt: new Date(),
          decidedById: ctx.userId,
          decisionComment: comment ?? null,
        },
      });
      if (updated.count === 0) throw conflict('제출 상태의 보고서만 승인/반려할 수 있습니다.', undefined, 'INVALID_STATUS');
      await tx.reportApproval.create({
        data: { organizationId: ctx.orgId, dailyReportId: id, version: report.currentVersion, action, comment: comment ?? null, actorId: ctx.userId },
      });
      return updated;
    });
    void result;
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: action === 'APPROVE' ? 'daily_report.approve' : 'daily_report.reject', entityType: 'daily_report', entityId: id, metadata: { version: report.currentVersion } });
    return this.detail(ctx, id);
  }

  /** 팀 일일 현황: 팀원별 제출 상태 (미제출 포함) */
  async teamStatus(ctx: OrgContext, teamId: string, date: string) {
    if (!isValidDateString(date)) throw badRequest('날짜 형식이 올바르지 않습니다.');
    if (!canManageTeam(ctx, teamId)) throw notFound('팀을 찾을 수 없습니다.');
    const members = await this.prisma.db.teamMember.findMany({
      where: { organizationId: ctx.orgId, teamId },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
      select: { role: true, user: { select: { id: true, name: true } } },
    });
    const reports = await this.prisma.db.dailyReport.findMany({
      where: { organizationId: ctx.orgId, reportDate: new Date(date), userId: { in: members.map((m) => m.user.id) } },
      include: { versions: { orderBy: { version: 'desc' }, take: 1, select: { totalSec: true, snapshot: true } } },
    });
    const byUser = new Map(reports.map((r) => [r.userId, r]));
    return {
      date,
      members: members.map((m) => {
        const r = byUser.get(m.user.id);
        const visible = r && r.status !== 'DRAFT' && r.teamId === teamId;
        const snap = visible ? (r.versions[0]?.snapshot as DailySnapshot | undefined) : undefined;
        return {
          user: m.user,
          teamRole: m.role,
          reportId: visible ? r.id : null,
          status: visible ? r.status : 'NOT_SUBMITTED',
          totalSec: visible ? (r.versions[0]?.totalSec ?? 0) : 0,
          submittedAt: visible ? r.submittedAt : null,
          items: snap?.items.filter((i) => i.kind === 'WORK').map((i) => ({ project: i.project?.name ?? null, start: i.start, end: i.end, bullets: i.bullets, rawText: i.rawText, issue: i.issue })) ?? [],
        };
      }),
    };
  }

  /** 팀 승인 대기 목록 */
  async pending(ctx: OrgContext, teamId: string) {
    if (!canManageTeam(ctx, teamId)) throw notFound('팀을 찾을 수 없습니다.');
    return this.prisma.db.dailyReport.findMany({
      where: { organizationId: ctx.orgId, teamId, status: 'SUBMITTED', reportDate: { gte: new Date(addDays(toLocalDate(new Date(), ctx.timezone), -60)) } },
      orderBy: [{ reportDate: 'desc' }, { submittedAt: 'asc' }],
      select: { id: true, reportDate: true, submittedAt: true, currentVersion: true, user: { select: { id: true, name: true } }, versions: { orderBy: { version: 'desc' }, take: 1, select: { totalSec: true } } },
    });
  }
}
