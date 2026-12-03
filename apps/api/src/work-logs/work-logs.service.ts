import { Injectable } from '@nestjs/common';
import { Prisma } from '@workory/database';
import {
  addDays,
  durationSec,
  findGaps,
  findOverlaps,
  isValidDateString,
  localDayRange,
  toLocalDate,
  zonedToUtc,
  type CreateWorkLogInput,
  type TimerStartInput,
  type UpdateWorkLogInput,
} from '@workory/shared';
import type { OrgContext } from '../common/context';
import { badRequest, conflict, isUniqueViolation, notFound } from '../common/errors';
import { PrismaService } from '../common/prisma.service';

type Tx = Prisma.TransactionClient;
const MAX_LOG_SEC = 24 * 3600;
const LOCKED_STATUSES = ['SUBMITTED', 'APPROVED'] as const;

export const workLogInclude = {
  project: { select: { id: true, name: true, code: true, clientName: true } },
} as const;

/** 클라이언트로 내보내는 형태. 실행 중 타이머의 경과 시간은 서버 시각 기준으로 계산 */
export function serializeLog<T extends { startedAt: Date; endedAt: Date | null; durationSec: number | null; localDate: Date }>(log: T, now = new Date()) {
  return {
    ...log,
    localDate: log.localDate.toISOString().slice(0, 10),
    running: log.endedAt === null,
    elapsedSec: log.endedAt ? (log.durationSec ?? 0) : Math.max(0, Math.floor((now.getTime() - log.startedAt.getTime()) / 1000)),
  };
}

@Injectable()
export class WorkLogsService {
  constructor(private readonly prisma: PrismaService) {}

  // ── 조회 ─────────────────────────────────────────────
  async listByDate(ctx: OrgContext, date: string) {
    if (!isValidDateString(date)) throw badRequest('날짜 형식이 올바르지 않습니다.');
    const logs = await this.prisma.db.workLog.findMany({
      where: { organizationId: ctx.orgId, userId: ctx.userId, localDate: new Date(date) },
      orderBy: { startedAt: 'asc' },
      include: workLogInclude,
    });
    return logs.map((l) => serializeLog(l));
  }

  async listRange(ctx: OrgContext, from: string, to: string) {
    if (!isValidDateString(from) || !isValidDateString(to) || to < from) throw badRequest('기간이 올바르지 않습니다.');
    if (addDays(from, 62) < to) throw badRequest('조회 기간은 최대 62일입니다.');
    const logs = await this.prisma.db.workLog.findMany({
      where: { organizationId: ctx.orgId, userId: ctx.userId, localDate: { gte: new Date(from), lte: new Date(to) } },
      orderBy: { startedAt: 'asc' },
      include: workLogInclude,
    });
    return logs.map((l) => serializeLog(l));
  }

  /** 하루 요약: 기록, 합계, 겹침/빈 시간, 미확인 문장, 보고 상태 */
  async daySummary(ctx: OrgContext, date: string) {
    const logs = await this.listByDate(ctx, date);
    const report = await this.prisma.db.dailyReport.findUnique({
      where: { organizationId_userId_reportDate: { organizationId: ctx.orgId, userId: ctx.userId, reportDate: new Date(date) } },
      select: { id: true, status: true, currentVersion: true, decisionComment: true, submittedAt: true, decidedAt: true },
    });
    const ended = logs.filter((l) => l.endedAt);
    const intervals = ended.map((l) => ({ id: l.id, start: l.startedAt, end: l.endedAt as Date }));
    const work = logs.filter((l) => l.kind === 'WORK');
    const byProject = new Map<string, { projectId: string | null; name: string; sec: number }>();
    for (const l of work) {
      const key = l.projectId ?? 'none';
      const e = byProject.get(key) ?? { projectId: l.projectId, name: l.project?.name ?? '프로젝트 미지정', sec: 0 };
      e.sec += l.elapsedSec;
      byProject.set(key, e);
    }
    return {
      date,
      logs,
      totalWorkSec: work.reduce((s, l) => s + l.elapsedSec, 0),
      totalBreakSec: logs.filter((l) => l.kind === 'BREAK').reduce((s, l) => s + l.elapsedSec, 0),
      byProject: [...byProject.values()].sort((a, b) => b.sec - a.sec),
      overlaps: findOverlaps(intervals),
      gaps: findGaps(intervals).map((g) => ({ ...g, start: g.start.toISOString(), end: g.end.toISOString() })),
      unconfirmedLogIds: work.filter((l) => !l.reportConfirmedAt).map((l) => l.id),
      missingProjectLogIds: work.filter((l) => !l.projectId).map((l) => l.id),
      running: logs.find((l) => l.running) ?? null,
      report,
      locked: !!report && (LOCKED_STATUSES as readonly string[]).includes(report.status),
    };
  }

  async getOwn(ctx: OrgContext, id: string) {
    const log = await this.prisma.db.workLog.findFirst({ where: { id, organizationId: ctx.orgId, userId: ctx.userId }, include: workLogInclude });
    // 타인의 기록은 존재 여부도 노출하지 않음
    if (!log) throw notFound('업무 기록을 찾을 수 없습니다.');
    return log;
  }

  // ── 검증 ─────────────────────────────────────────────
  async assertProject(ctx: OrgContext, projectId: string | null | undefined, tx: Tx = this.prisma.db) {
    if (!projectId) return;
    const p = await tx.project.findFirst({ where: { id: projectId, organizationId: ctx.orgId }, select: { status: true } });
    if (!p) throw badRequest('프로젝트를 찾을 수 없습니다.', undefined, 'PROJECT_NOT_FOUND');
    if (p.status === 'ARCHIVED') throw badRequest('보관된 프로젝트에는 기록할 수 없습니다.');
  }

  /** 제출/승인된 날짜의 기록은 변경 불가 (반려 시 해제) */
  async assertUnlocked(ctx: OrgContext, date: string, tx: Tx = this.prisma.db) {
    const report = await tx.dailyReport.findUnique({
      where: { organizationId_userId_reportDate: { organizationId: ctx.orgId, userId: ctx.userId, reportDate: new Date(date) } },
      select: { status: true },
    });
    if (report && (LOCKED_STATUSES as readonly string[]).includes(report.status)) {
      throw conflict(`${date} 보고서가 이미 제출되어 기록을 변경할 수 없습니다. 제출을 취소하거나 반려 후 수정하세요.`, undefined, 'DAY_LOCKED');
    }
  }

  private validateRange(start: Date, end: Date) {
    const sec = durationSec(start, end);
    if (sec === 0) throw badRequest('업무 시간은 1초 이상이어야 합니다.');
    if (sec > MAX_LOG_SEC) throw badRequest('한 업무 기록은 24시간을 넘을 수 없습니다.');
    if (start.getTime() > Date.now() + 5 * 60_000) throw badRequest('미래 시각의 업무는 기록할 수 없습니다.');
    return sec;
  }

  // ── 직접 입력 ───────────────────────────────────────
  async create(ctx: OrgContext, input: CreateWorkLogInput, source: 'MANUAL' | 'NATURAL_LANGUAGE' | 'COPY' = 'MANUAL', tx?: Tx) {
    const run = async (t: Tx) => {
      const startedAt = new Date(input.startedAt);
      const endedAt = new Date(input.endedAt);
      const sec = this.validateRange(startedAt, endedAt);
      const localDate = toLocalDate(startedAt, ctx.timezone);
      await this.assertProject(ctx, input.projectId, t);
      await this.assertUnlocked(ctx, localDate, t);
      const log = await t.workLog.create({
        data: {
          organizationId: ctx.orgId,
          userId: ctx.userId,
          projectId: input.projectId ?? null,
          kind: input.kind,
          source,
          startedAt,
          endedAt,
          durationSec: sec,
          localDate: new Date(localDate),
          rawText: input.rawText,
          category: input.category ?? null,
          result: input.result ?? null,
          issue: input.issue ?? null,
          resolution: input.resolution ?? null,
          link: input.link ?? null,
        },
        include: workLogInclude,
      });
      await t.workLogRevision.create({
        data: { organizationId: ctx.orgId, workLogId: log.id, actorId: ctx.userId, changeType: 'CREATE', after: snapshotOf(log) },
      });
      return serializeLog(log);
    };
    return tx ? run(tx) : this.prisma.db.$transaction(run);
  }

  async bulkCreate(ctx: OrgContext, items: CreateWorkLogInput[]) {
    return this.prisma.db.$transaction(async (tx) => {
      const out = [];
      for (const item of items) out.push(await this.create(ctx, item, 'NATURAL_LANGUAGE', tx));
      return out;
    });
  }

  async update(ctx: OrgContext, id: string, input: UpdateWorkLogInput) {
    return this.prisma.db.$transaction(async (tx) => {
      const log = await tx.workLog.findFirst({ where: { id, organizationId: ctx.orgId, userId: ctx.userId } });
      if (!log) throw notFound('업무 기록을 찾을 수 없습니다.');
      const oldDate = log.localDate.toISOString().slice(0, 10);
      await this.assertUnlocked(ctx, oldDate, tx);
      if (input.projectId !== undefined) await this.assertProject(ctx, input.projectId, tx);

      const data: Prisma.WorkLogUpdateInput = {};
      if (log.endedAt === null && (input.startedAt || input.endedAt)) {
        if (input.endedAt) throw badRequest('실행 중인 타이머는 종료 버튼으로 종료하세요.');
      }
      if (input.startedAt || input.endedAt) {
        const startedAt = input.startedAt ? new Date(input.startedAt) : log.startedAt;
        const endedAt = input.endedAt ? new Date(input.endedAt) : log.endedAt;
        if (endedAt) {
          data.durationSec = this.validateRange(startedAt, endedAt);
          data.endedAt = endedAt;
        }
        data.startedAt = startedAt;
        const newDate = toLocalDate(startedAt, ctx.timezone);
        if (newDate !== oldDate) await this.assertUnlocked(ctx, newDate, tx);
        data.localDate = new Date(newDate);
      }
      if (input.projectId !== undefined) data.project = input.projectId ? { connect: { id: input.projectId } } : { disconnect: true };
      if (input.kind !== undefined) data.kind = input.kind;
      for (const f of ['category', 'result', 'issue', 'resolution'] as const) {
        if (input[f] !== undefined) data[f] = input[f];
      }
      const contentChanged =
        (input.rawText !== undefined && input.rawText !== log.rawText) ||
        (input.projectId !== undefined && input.projectId !== log.projectId);
      if (input.rawText !== undefined) data.rawText = input.rawText;
      if (contentChanged && log.reportConfirmedAt) {
        // 원본이 바뀌면 확인된 보고 문장은 재확인 필요
        data.reportConfirmedAt = null;
      }
      const updated = await tx.workLog.update({ where: { id }, data, include: workLogInclude });
      await tx.workLogRevision.create({
        data: { organizationId: ctx.orgId, workLogId: id, actorId: ctx.userId, changeType: 'UPDATE', before: snapshotOf(log), after: snapshotOf(updated) },
      });
      return serializeLog(updated);
    });
  }

  async remove(ctx: OrgContext, id: string) {
    return this.prisma.db.$transaction(async (tx) => {
      const log = await tx.workLog.findFirst({ where: { id, organizationId: ctx.orgId, userId: ctx.userId } });
      if (!log) throw notFound('업무 기록을 찾을 수 없습니다.');
      await this.assertUnlocked(ctx, log.localDate.toISOString().slice(0, 10), tx);
      await tx.workLog.delete({ where: { id } });
      return { ok: true };
    });
  }

  // ── 타이머 ───────────────────────────────────────────
  /** 사용자 단위 직렬화 (pg advisory lock). DB UNIQUE 제약이 최종 보장 */
  private async lockUser(tx: Tx, userId: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
  }

  private async closeRunning(tx: Tx, ctx: OrgContext, now: Date) {
    const running = await tx.workLog.findFirst({ where: { runningUserId: ctx.userId } });
    if (!running) return null;
    // 24시간 이상 방치된 타이머는 24시간으로 마감 (종료 누락)
    const cap = new Date(running.startedAt.getTime() + MAX_LOG_SEC * 1000);
    const endedAt = now > cap ? cap : now;
    const closed = await tx.workLog.update({
      where: { id: running.id },
      data: { endedAt, durationSec: durationSec(running.startedAt, endedAt), runningUserId: null },
      include: workLogInclude,
    });
    await tx.workLogRevision.create({
      data: {
        organizationId: running.organizationId,
        workLogId: running.id,
        actorId: ctx.userId,
        changeType: now > cap ? 'TIMER_AUTO_CAP' : 'TIMER_STOP',
        after: snapshotOf(closed),
      },
    });
    return closed;
  }

  /**
   * 업무 시작/전환. 기존 실행 중 업무를 같은 트랜잭션에서 종료한 뒤 새 타이머를 시작한다.
   * 다른 조직에서 실행 중인 타이머도 종료된다 (사용자당 활성 타이머 1개).
   */
  async startTimer(ctx: OrgContext, input: TimerStartInput) {
    const attempt = () =>
      this.prisma.db.$transaction(async (tx) => {
        await this.lockUser(tx, ctx.userId);
        const now = new Date();
        const localDate = toLocalDate(now, ctx.timezone);
        await this.assertProject(ctx, input.projectId, tx);
        await this.assertUnlocked(ctx, localDate, tx);
        const stopped = await this.closeRunning(tx, ctx, now);
        const log = await tx.workLog.create({
          data: {
            organizationId: ctx.orgId,
            userId: ctx.userId,
            projectId: input.projectId ?? null,
            kind: input.kind,
            source: 'TIMER',
            startedAt: now,
            localDate: new Date(localDate),
            runningUserId: ctx.userId,
            rawText: input.rawText,
          },
          include: workLogInclude,
        });
        await tx.workLogRevision.create({
          data: { organizationId: ctx.orgId, workLogId: log.id, actorId: ctx.userId, changeType: 'TIMER_START', after: snapshotOf(log) },
        });
        return { started: serializeLog(log, now), stopped: stopped ? serializeLog(stopped, now) : null };
      });
    try {
      return await attempt();
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict('다른 요청에서 타이머가 변경되었습니다. 다시 시도하세요.', undefined, 'TIMER_CONFLICT');
      throw e;
    }
  }

  async stopTimer(ctx: OrgContext, rawText?: string) {
    return this.prisma.db.$transaction(async (tx) => {
      await this.lockUser(tx, ctx.userId);
      if (rawText !== undefined) {
        await tx.workLog.updateMany({ where: { runningUserId: ctx.userId }, data: { rawText } });
      }
      const stopped = await this.closeRunning(tx, ctx, new Date());
      return { stopped: stopped ? serializeLog(stopped) : null };
    });
  }

  async current(ctx: OrgContext) {
    const log = await this.prisma.db.workLog.findFirst({ where: { runningUserId: ctx.userId }, include: workLogInclude });
    if (!log) return { running: null };
    // 다른 조직에서 실행 중이면 조직 정보만 알려준다 (내용 노출 없음)
    if (log.organizationId !== ctx.orgId) return { running: null, runningInOtherOrg: true };
    return { running: serializeLog(log) };
  }

  // ── 반복 업무 ───────────────────────────────────────
  /** 최근 업무 (빈도·최근순). 과거 업무는 추천용이며 오늘 수행 사실이 아니다. */
  async recent(ctx: OrgContext) {
    const since = new Date(Date.now() - 21 * 24 * 3600 * 1000);
    const rows = await this.prisma.db.workLog.groupBy({
      by: ['projectId', 'rawText', 'kind'],
      where: { organizationId: ctx.orgId, userId: ctx.userId, startedAt: { gte: since }, rawText: { not: '' }, kind: 'WORK' },
      _count: { _all: true },
      _max: { startedAt: true },
      orderBy: [{ _max: { startedAt: 'desc' } }],
      take: 30,
    });
    const projectIds = [...new Set(rows.map((r) => r.projectId).filter((x): x is string => !!x))];
    const projects = await this.prisma.db.project.findMany({ where: { id: { in: projectIds }, organizationId: ctx.orgId }, select: { id: true, name: true, code: true, clientName: true } });
    const byId = new Map(projects.map((p) => [p.id, p]));
    return rows
      .map((r) => ({
        projectId: r.projectId,
        project: r.projectId ? (byId.get(r.projectId) ?? null) : null,
        rawText: r.rawText,
        count: r._count._all,
        lastUsedAt: r._max.startedAt,
      }))
      .sort((a, b) => b.count - a.count || (b.lastUsedAt?.getTime() ?? 0) - (a.lastUsedAt?.getTime() ?? 0))
      .slice(0, 10);
  }

  /** 다른 날의 기록을 복사. 보고 문장은 복사하지 않으며 실제 수행 여부 재확인이 필요하다. */
  async copyDay(ctx: OrgContext, fromDate: string, toDate: string) {
    if (fromDate === toDate) throw badRequest('같은 날짜로는 복사할 수 없습니다.');
    const source = await this.prisma.db.workLog.findMany({
      where: { organizationId: ctx.orgId, userId: ctx.userId, localDate: new Date(fromDate), endedAt: { not: null } },
      orderBy: { startedAt: 'asc' },
    });
    if (source.length === 0) throw badRequest('복사할 기록이 없습니다.');
    const { start: fromStart } = localDayRange(fromDate, ctx.timezone);
    const { start: toStart } = localDayRange(toDate, ctx.timezone);
    const shift = toStart.getTime() - fromStart.getTime();
    return this.prisma.db.$transaction(async (tx) => {
      const out = [];
      for (const s of source) {
        out.push(
          await this.create(
            ctx,
            {
              projectId: s.projectId,
              kind: s.kind,
              rawText: s.rawText,
              startedAt: new Date(s.startedAt.getTime() + shift).toISOString(),
              endedAt: new Date((s.endedAt as Date).getTime() + shift).toISOString(),
            },
            'COPY',
            tx,
          ),
        );
      }
      return out;
    });
  }

  /** 조직 시간대 날짜+시각 → ISO (자연어 확인 화면에서 사용) */
  toIso(ctx: OrgContext, date: string, time: string) {
    return zonedToUtc(date, time, ctx.timezone).toISOString();
  }
}

function snapshotOf(log: {
  projectId: string | null;
  kind: string;
  startedAt: Date;
  endedAt: Date | null;
  rawText: string;
  reportBullets?: string[];
  reportConfirmedAt?: Date | null;
}) {
  return {
    projectId: log.projectId,
    kind: log.kind,
    startedAt: log.startedAt.toISOString(),
    endedAt: log.endedAt?.toISOString() ?? null,
    rawText: log.rawText,
    reportBullets: log.reportBullets ?? [],
    reportConfirmedAt: log.reportConfirmedAt?.toISOString() ?? null,
  };
}
