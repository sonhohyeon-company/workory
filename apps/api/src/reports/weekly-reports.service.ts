import { Injectable } from '@nestjs/common';
import { Prisma } from '@workory/database';
import {
  addDays,
  dateRange,
  dayOfWeek,
  dedupe,
  REPORT_STYLE_LABELS,
  toLocalDate,
  toManDays,
  toManHours,
  type GenerateWeeklyInput,
  type ReportStyle,
} from '@workory/shared';
import { AiService } from '../ai/ai.service';
import { AuditService } from '../common/audit.service';
import { canManageTeam, canViewTeamSummary, type OrgContext } from '../common/context';
import { badRequest, conflict, notFound } from '../common/errors';
import { PrismaService } from '../common/prisma.service';

interface AggRow {
  project_id: string | null;
  user_id: string;
  sec: bigint;
}

interface LogRow {
  id: string;
  user_id: string;
  project_id: string | null;
  local_date: Date;
  report_bullets: string[];
  issue: string | null;
  resolution: string | null;
}

export interface WeeklyReportData {
  period: { start: string; end: string };
  team: { id: string; name: string };
  style: ReportStyle;
  criteria: {
    statuses: string[];
    attribution: string;
    expectedDays: string;
    manHour: { hoursPerManDay: number; daysPerManMonth: number };
  };
  totals: { totalSec: number; manHours: number; manDays: number; prevTotalSec: number; diffSec: number };
  narrative: { overview: string; provider: string; model: string; fallback: boolean };
  projects: Array<{
    projectId: string | null;
    name: string;
    code: string | null;
    clientName: string | null;
    totalSec: number;
    manHours: number;
    manDays: number;
    plannedMinutes: number | null;
    prevSec: number;
    members: Array<{ userId: string; name: string; sec: number }>;
    highlights: string[];
    issues: Array<{ text: string; resolution: string | null; userName: string; date: string; workLogId: string }>;
    sourceLogIds: string[];
  }>;
  members: Array<{ userId: string; name: string; totalSec: number; submittedDays: number; projects: Array<{ name: string; sec: number }> }>;
  missingReports: Array<{ userId: string; name: string; date: string }>;
  openIssues: number;
  nextWeekPlan: string[];
  nextWeekPlanNote: string;
  generatedAt: string;
}

@Injectable()
export class WeeklyReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly audit: AuditService,
  ) {}

  private statuses(includeSubmitted: boolean) {
    return includeSubmitted ? ['SUBMITTED', 'APPROVED'] : ['APPROVED'];
  }

  /** SQL 집계: 제출/승인된 일일보고에 속한 업무 기록만 (제출 후 기록은 잠금 → 스냅샷과 일치) */
  private async aggregate(ctx: OrgContext, teamId: string, start: string, end: string, statuses: string[]) {
    return this.prisma.db.$queryRaw<AggRow[]>`
      SELECT wl.project_id, wl.user_id, SUM(wl.duration_sec)::bigint AS sec
      FROM work_logs wl
      JOIN daily_reports dr
        ON dr.organization_id = wl.organization_id AND dr.user_id = wl.user_id AND dr.report_date = wl.local_date
      WHERE wl.organization_id = ${ctx.orgId}::uuid
        AND dr.team_id = ${teamId}::uuid
        AND dr.status::text IN (${Prisma.join(statuses)})
        AND wl.local_date BETWEEN ${start}::date AND ${end}::date
        AND wl.kind = 'WORK'
        AND wl.ended_at IS NOT NULL
      GROUP BY wl.project_id, wl.user_id`;
  }

  async generate(ctx: OrgContext, input: GenerateWeeklyInput) {
    if (!canManageTeam(ctx, input.teamId)) throw notFound('팀을 찾을 수 없습니다.');
    if (dayOfWeek(input.weekStart) !== 1) throw badRequest('주 시작일은 월요일이어야 합니다.');
    const start = input.weekStart;
    const end = addDays(start, 6);
    const today = toLocalDate(new Date(), ctx.timezone);
    if (start > today) throw badRequest('미래 기간의 주간보고는 생성할 수 없습니다.');
    const team = await this.prisma.db.team.findFirstOrThrow({ where: { id: input.teamId, organizationId: ctx.orgId }, select: { id: true, name: true } });
    const statuses = this.statuses(input.includeSubmitted);

    const [rows, prevRows, logs, members, reports] = await Promise.all([
      this.aggregate(ctx, team.id, start, end, statuses),
      this.aggregate(ctx, team.id, addDays(start, -7), addDays(start, -1), statuses),
      this.prisma.db.$queryRaw<LogRow[]>`
        SELECT wl.id, wl.user_id, wl.project_id, wl.local_date, wl.report_bullets, wl.issue, wl.resolution
        FROM work_logs wl
        JOIN daily_reports dr
          ON dr.organization_id = wl.organization_id AND dr.user_id = wl.user_id AND dr.report_date = wl.local_date
        WHERE wl.organization_id = ${ctx.orgId}::uuid
          AND dr.team_id = ${team.id}::uuid
          AND dr.status::text IN (${Prisma.join(statuses)})
          AND wl.local_date BETWEEN ${start}::date AND ${end}::date
          AND wl.kind = 'WORK'
        ORDER BY wl.started_at`,
      this.prisma.db.teamMember.findMany({ where: { organizationId: ctx.orgId, teamId: team.id }, select: { user: { select: { id: true, name: true } } } }),
      this.prisma.db.dailyReport.findMany({
        where: { organizationId: ctx.orgId, teamId: team.id, reportDate: { gte: new Date(start), lte: new Date(end) }, status: { in: statuses as never } },
        select: { userId: true, reportDate: true },
      }),
    ]);

    const projectIds = [...new Set(rows.map((r) => r.project_id).filter((x): x is string => !!x))];
    const projects = await this.prisma.db.project.findMany({ where: { organizationId: ctx.orgId, id: { in: projectIds } }, select: { id: true, name: true, code: true, clientName: true, plannedMinutes: true } });
    const projectById = new Map(projects.map((p) => [p.id, p]));
    const userName = new Map(members.map((m) => [m.user.id, m.user.name]));
    const policy = { hoursPerManDay: ctx.hoursPerManDay, daysPerManMonth: ctx.daysPerManMonth };

    const totalSec = rows.reduce((s, r) => s + Number(r.sec), 0);
    const prevTotalSec = prevRows.reduce((s, r) => s + Number(r.sec), 0);

    const projectSections = new Map<string, WeeklyReportData['projects'][number]>();
    for (const r of rows) {
      const key = r.project_id ?? 'none';
      const p = r.project_id ? projectById.get(r.project_id) : undefined;
      const section = projectSections.get(key) ?? {
        projectId: r.project_id,
        name: p?.name ?? '프로젝트 미지정',
        code: p?.code ?? null,
        clientName: p?.clientName ?? null,
        totalSec: 0,
        manHours: 0,
        manDays: 0,
        plannedMinutes: p?.plannedMinutes ?? null,
        prevSec: 0,
        members: [],
        highlights: [],
        issues: [],
        sourceLogIds: [],
      };
      section.totalSec += Number(r.sec);
      section.members.push({ userId: r.user_id, name: userName.get(r.user_id) ?? '(탈퇴 사용자)', sec: Number(r.sec) });
      projectSections.set(key, section);
    }
    for (const r of prevRows) {
      const s = projectSections.get(r.project_id ?? 'none');
      if (s) s.prevSec += Number(r.sec);
    }
    const bulletCounts = new Map<string, Map<string, number>>();
    for (const l of logs) {
      const key = l.project_id ?? 'none';
      const s = projectSections.get(key);
      if (!s) continue;
      s.sourceLogIds.push(l.id);
      const counts = bulletCounts.get(key) ?? new Map<string, number>();
      for (const b of l.report_bullets) counts.set(b, (counts.get(b) ?? 0) + 1);
      bulletCounts.set(key, counts);
      if (l.issue) {
        s.issues.push({ text: l.issue, resolution: l.resolution, userName: userName.get(l.user_id) ?? '', date: l.local_date.toISOString().slice(0, 10), workLogId: l.id });
      }
    }
    for (const s of projectSections.values()) {
      s.manHours = toManHours(s.totalSec);
      s.manDays = toManDays(s.totalSec, policy);
      s.members.sort((a, b) => b.sec - a.sec);
    }

    // AI 는 확인된 문장으로 서술만 한다 (수치는 위에서 SQL 로 계산)
    const narrative = await this.ai.weeklyNarrative(ctx, {
      teamName: team.name,
      periodLabel: `${start} ~ ${end}`,
      totalSec,
      projects: [...projectSections.entries()].map(([key, s]) => ({
        projectId: key,
        projectName: s.name,
        clientName: s.clientName,
        totalSec: s.totalSec,
        confirmedBullets: [...(bulletCounts.get(key) ?? new Map()).entries()].map(([text, count]) => ({ text, count })).sort((a, b) => b.count - a.count),
        issues: dedupe(s.issues.map((i) => i.text)),
      })),
    });
    for (const p of narrative.narrative.projects) {
      const s = projectSections.get(p.projectId);
      if (s) s.highlights = p.highlights;
    }

    // 팀원별 요약 + 누락 보고 (평일 기준, 오늘 이후 제외)
    const submitted = new Set(reports.map((r) => `${r.userId}|${r.reportDate.toISOString().slice(0, 10)}`));
    const expectedDays = dateRange(start, end < today ? end : addDays(today, -1)).filter((d) => dayOfWeek(d) >= 1 && dayOfWeek(d) <= 5);
    const missingReports: WeeklyReportData['missingReports'] = [];
    const memberSummaries: WeeklyReportData['members'] = members.map((m) => {
      for (const d of expectedDays) {
        if (!submitted.has(`${m.user.id}|${d}`)) missingReports.push({ userId: m.user.id, name: m.user.name, date: d });
      }
      const mine = rows.filter((r) => r.user_id === m.user.id);
      return {
        userId: m.user.id,
        name: m.user.name,
        totalSec: mine.reduce((s, r) => s + Number(r.sec), 0),
        submittedDays: reports.filter((r) => r.userId === m.user.id).length,
        projects: mine
          .map((r) => ({ name: (r.project_id ? projectById.get(r.project_id)?.name : undefined) ?? '프로젝트 미지정', sec: Number(r.sec) }))
          .sort((a, b) => b.sec - a.sec),
      };
    });

    const data: WeeklyReportData = {
      period: { start, end },
      team,
      style: input.style,
      criteria: {
        statuses,
        attribution: '업무 기록은 시작 시각의 조직 시간대 날짜에 귀속됩니다. 휴식 기록은 공수에서 제외됩니다.',
        expectedDays: '평일(월~금) 중 오늘 이전 날짜를 제출 대상으로 봅니다.',
        manHour: policy,
      },
      totals: { totalSec, manHours: toManHours(totalSec), manDays: toManDays(totalSec, policy), prevTotalSec, diffSec: totalSec - prevTotalSec },
      narrative: { overview: narrative.narrative.overview, provider: narrative.meta.provider, model: narrative.meta.model, fallback: narrative.meta.fallback },
      projects: [...projectSections.values()].sort((a, b) => b.totalSec - a.totalSec),
      members: memberSummaries.sort((a, b) => b.totalSec - a.totalSec),
      missingReports,
      openIssues: [...projectSections.values()].reduce((s, p) => s + p.issues.filter((i) => !i.resolution).length, 0),
      nextWeekPlan: [],
      nextWeekPlanNote: '확인된 차주 계획 데이터가 없어 작성하지 않았습니다. 필요 시 직접 입력하세요.',
      generatedAt: new Date().toISOString(),
    };

    const saved = await this.prisma.db.$transaction(async (tx) => {
      const existing = await tx.weeklyReport.findUnique({
        where: { organizationId_teamId_periodStart: { organizationId: ctx.orgId, teamId: team.id, periodStart: new Date(start) } },
      });
      const version = (existing?.currentVersion ?? 0) + 1;
      const report = existing
        ? await tx.weeklyReport.update({ where: { id: existing.id }, data: { currentVersion: version, status: 'DRAFT', approvedAt: null, approvedById: null } })
        : await tx.weeklyReport.create({
            data: { organizationId: ctx.orgId, teamId: team.id, periodStart: new Date(start), periodEnd: new Date(end), currentVersion: version, createdById: ctx.userId },
          });
      await tx.weeklyReportVersion.create({
        data: { organizationId: ctx.orgId, weeklyReportId: report.id, version, style: input.style, data: data as object, generationId: narrative.generationId, createdById: ctx.userId },
      });
      return report;
    });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'weekly_report.generate', entityType: 'weekly_report', entityId: saved.id, metadata: { version: saved.currentVersion } });
    return this.get(ctx, saved.id);
  }

  async list(ctx: OrgContext, teamId: string) {
    if (!canViewTeamSummary(ctx, teamId)) throw notFound('팀을 찾을 수 없습니다.');
    return this.prisma.db.weeklyReport.findMany({
      where: { organizationId: ctx.orgId, teamId },
      orderBy: { periodStart: 'desc' },
      take: 26,
      select: { id: true, periodStart: true, periodEnd: true, status: true, currentVersion: true, updatedAt: true },
    });
  }

  async get(ctx: OrgContext, id: string, version?: number) {
    const report = await this.prisma.db.weeklyReport.findFirst({
      where: { id, organizationId: ctx.orgId },
      include: { team: { select: { id: true, name: true } }, versions: { orderBy: { version: 'desc' }, select: { version: true, createdAt: true, style: true } } },
    });
    if (!report || !canViewTeamSummary(ctx, report.teamId)) throw notFound('주간보고를 찾을 수 없습니다.');
    const v = await this.prisma.db.weeklyReportVersion.findFirst({ where: { weeklyReportId: id, organizationId: ctx.orgId, version: version ?? report.currentVersion } });
    if (!v) throw notFound('버전을 찾을 수 없습니다.');
    return {
      id: report.id,
      team: report.team,
      periodStart: report.periodStart.toISOString().slice(0, 10),
      periodEnd: report.periodEnd.toISOString().slice(0, 10),
      status: report.status,
      currentVersion: report.currentVersion,
      approvedAt: report.approvedAt,
      version: v.version,
      styleLabel: REPORT_STYLE_LABELS[v.style as ReportStyle] ?? v.style,
      data: v.data as unknown as WeeklyReportData,
      versions: report.versions,
      canManage: canManageTeam(ctx, report.teamId),
    };
  }

  async approve(ctx: OrgContext, id: string) {
    const report = await this.prisma.db.weeklyReport.findFirst({ where: { id, organizationId: ctx.orgId } });
    if (!report || !canManageTeam(ctx, report.teamId)) throw notFound('주간보고를 찾을 수 없습니다.');
    const res = await this.prisma.db.weeklyReport.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'APPROVED', approvedAt: new Date(), approvedById: ctx.userId } });
    if (res.count === 0) throw conflict('이미 승인된 주간보고입니다.');
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'weekly_report.approve', entityType: 'weekly_report', entityId: id, metadata: { version: report.currentVersion } });
    return this.get(ctx, id);
  }
}
