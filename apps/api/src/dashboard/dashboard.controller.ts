import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { addDays, isValidDateString, toLocalDate, weekStartOf, type DailySnapshot } from '@workory/shared';
import { canViewTeamSummary, Org, type OrgContext } from '../common/context';
import { badRequest, notFound } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { parseId } from '../common/zod';
import { OrgGuard } from '../orgs/org.guard';

/**
 * 팀장 대시보드. 제출/승인된 보고 데이터만 사용한다 (작성 중 기록·실시간 타이머는 노출하지 않음).
 * 업무 시간을 능력·생산성 점수로 평가하지 않는다.
 */
@ApiTags('dashboard')
@UseGuards(OrgGuard)
@Controller('orgs/:orgId/teams/:teamId/dashboard')
export class DashboardController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async get(@Org() ctx: OrgContext, @Param('teamId') teamIdRaw: string, @Query('date') dateRaw?: string) {
    const teamId = parseId(teamIdRaw);
    if (!canViewTeamSummary(ctx, teamId)) throw notFound('팀을 찾을 수 없습니다.');
    const date = dateRaw ?? toLocalDate(new Date(), ctx.timezone);
    if (!isValidDateString(date)) throw badRequest('날짜 형식이 올바르지 않습니다.');
    const weekStart = weekStartOf(date);
    const weekEnd = addDays(weekStart, 6);
    const team = await this.prisma.db.team.findFirst({ where: { id: teamId, organizationId: ctx.orgId }, select: { id: true, name: true } });
    if (!team) throw notFound('팀을 찾을 수 없습니다.');

    const [members, dayReports, pendingCount, weekReports] = await Promise.all([
      this.prisma.db.teamMember.findMany({ where: { organizationId: ctx.orgId, teamId }, select: { role: true, user: { select: { id: true, name: true } } } }),
      this.prisma.db.dailyReport.findMany({
        where: { organizationId: ctx.orgId, teamId, reportDate: new Date(date), status: { in: ['SUBMITTED', 'APPROVED', 'REJECTED'] } },
        select: { id: true, userId: true, status: true },
      }),
      this.prisma.db.dailyReport.count({ where: { organizationId: ctx.orgId, teamId, status: 'SUBMITTED' } }),
      this.prisma.db.dailyReport.findMany({
        where: { organizationId: ctx.orgId, teamId, reportDate: { gte: new Date(weekStart), lte: new Date(weekEnd) }, status: { in: ['SUBMITTED', 'APPROVED'] } },
        orderBy: { reportDate: 'desc' },
        select: {
          id: true,
          reportDate: true,
          status: true,
          submittedAt: true,
          user: { select: { id: true, name: true } },
          currentVersion: true,
          versions: { orderBy: { version: 'desc' }, take: 1, select: { snapshot: true, totalSec: true } },
        },
      }),
    ]);

    const submittedIds = new Set(dayReports.filter((r) => r.status !== 'REJECTED').map((r) => r.userId));
    const byProject = new Map<string, { name: string; sec: number }>();
    const byMember = new Map<string, { name: string; sec: number }>();
    const issues: Array<{ text: string; resolution: string | null; userName: string; date: string; project: string | null }> = [];
    let weekTotalSec = 0;
    let dayTotalSec = 0;
    for (const r of weekReports) {
      const snap = r.versions[0]?.snapshot as DailySnapshot | undefined;
      if (!snap) continue;
      const d = r.reportDate.toISOString().slice(0, 10);
      weekTotalSec += snap.totalWorkSec;
      if (d === date) dayTotalSec += snap.totalWorkSec;
      for (const p of snap.byProject) {
        const e = byProject.get(p.projectId ?? 'none') ?? { name: p.name, sec: 0 };
        e.sec += p.sec;
        byProject.set(p.projectId ?? 'none', e);
      }
      const m = byMember.get(r.user.id) ?? { name: r.user.name, sec: 0 };
      m.sec += snap.totalWorkSec;
      byMember.set(r.user.id, m);
      for (const it of snap.items) {
        if (it.issue) issues.push({ text: it.issue, resolution: it.resolution, userName: r.user.name, date: d, project: it.project?.name ?? null });
      }
    }
    const activeProjects = await this.prisma.db.project.count({ where: { organizationId: ctx.orgId, status: 'ACTIVE', OR: [{ teamId }, { teamId: null }] } });
    const latestWeekly = await this.prisma.db.weeklyReport.findFirst({
      where: { organizationId: ctx.orgId, teamId },
      orderBy: { periodStart: 'desc' },
      select: { id: true, periodStart: true, status: true, currentVersion: true },
    });

    return {
      team,
      date,
      week: { start: weekStart, end: weekEnd },
      memberCount: members.length,
      submittedCount: submittedIds.size,
      notSubmitted: members.filter((m) => !submittedIds.has(m.user.id)).map((m) => m.user),
      pendingApprovalCount: pendingCount,
      dayTotalSec,
      weekTotalSec,
      activeProjects,
      byProject: [...byProject.values()].sort((a, b) => b.sec - a.sec),
      byMember: members.map((m) => ({ userId: m.user.id, name: m.user.name, sec: byMember.get(m.user.id)?.sec ?? 0 })).sort((a, b) => b.sec - a.sec),
      issues: issues.slice(0, 10),
      recentReports: weekReports.slice(0, 10).map((r) => ({
        id: r.id,
        date: r.reportDate.toISOString().slice(0, 10),
        status: r.status,
        user: r.user,
        totalSec: r.versions[0]?.totalSec ?? 0,
        submittedAt: r.submittedAt,
      })),
      latestWeekly: latestWeekly ? { ...latestWeekly, periodStart: latestWeekly.periodStart.toISOString().slice(0, 10) } : null,
      dataNote: '제출·승인된 일일보고 기준입니다. 작성 중인 기록은 포함되지 않습니다.',
    };
  }
}
