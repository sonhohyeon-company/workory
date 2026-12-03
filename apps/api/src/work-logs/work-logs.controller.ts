import { Controller, Delete, Get, Headers, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { parseNaturalLanguage } from '@workory/ai-engine';
import {
  bulkCreateWorkLogsSchema,
  copyDaySchema,
  createWorkLogSchema,
  favoriteSchema,
  parseNaturalSchema,
  timerStartSchema,
  timerStopSchema,
  toLocalDate,
  updateWorkLogSchema,
  type CreateWorkLogInput,
  type TimerStartInput,
  type UpdateWorkLogInput,
} from '@workory/shared';
import { z } from 'zod';
import { Org, type OrgContext } from '../common/context';
import { badRequest, notFound } from '../common/errors';
import { IdempotencyService } from '../common/idempotency.service';
import { PrismaService } from '../common/prisma.service';
import { ApiZodBody, parseId, ZodBody } from '../common/zod';
import { OrgGuard } from '../orgs/org.guard';
import { WorkLogsService } from './work-logs.service';

const IdemHeader = () => ApiHeader({ name: 'Idempotency-Key', required: false, description: '중복 요청 방지 키' });

@ApiTags('work-logs')
@UseGuards(OrgGuard)
@Controller('orgs/:orgId')
export class WorkLogsController {
  constructor(
    private readonly service: WorkLogsService,
    private readonly prisma: PrismaService,
    private readonly idem: IdempotencyService,
  ) {}

  @Get('work-logs')
  list(@Org() ctx: OrgContext, @Query('date') date?: string, @Query('from') from?: string, @Query('to') to?: string) {
    if (from && to) return this.service.listRange(ctx, from, to);
    return this.service.listByDate(ctx, date ?? toLocalDate(new Date(), ctx.timezone));
  }

  @Get('me/day')
  day(@Org() ctx: OrgContext, @Query('date') date?: string) {
    return this.service.daySummary(ctx, date ?? toLocalDate(new Date(), ctx.timezone));
  }

  @Get('work-logs/recent')
  recent(@Org() ctx: OrgContext) {
    return this.service.recent(ctx);
  }

  @Get('work-logs/:id')
  async get(@Org() ctx: OrgContext, @Param('id') id: string) {
    const log = await this.service.getOwn(ctx, parseId(id));
    const revisions = await this.prisma.db.workLogRevision.findMany({ where: { workLogId: log.id }, orderBy: { createdAt: 'asc' } });
    return { ...log, revisions };
  }

  @Post('work-logs')
  @ApiZodBody(createWorkLogSchema)
  create(@Org() ctx: OrgContext, @ZodBody(createWorkLogSchema) body: CreateWorkLogInput) {
    return this.service.create(ctx, body);
  }

  @Post('work-logs/bulk')
  @IdemHeader()
  @ApiZodBody(bulkCreateWorkLogsSchema)
  bulk(@Org() ctx: OrgContext, @ZodBody(bulkCreateWorkLogsSchema) body: { items: CreateWorkLogInput[] }, @Headers('idempotency-key') key?: string) {
    return this.idem.run(ctx.userId, `bulk:${ctx.orgId}`, key, body, () => this.service.bulkCreate(ctx, body.items));
  }

  @Patch('work-logs/:id')
  @ApiZodBody(updateWorkLogSchema)
  update(@Org() ctx: OrgContext, @Param('id') id: string, @ZodBody(updateWorkLogSchema) body: UpdateWorkLogInput) {
    return this.service.update(ctx, parseId(id), body);
  }

  @Delete('work-logs/:id')
  remove(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.service.remove(ctx, parseId(id));
  }

  @Post('work-logs/copy')
  @IdemHeader()
  @ApiZodBody(copyDaySchema)
  copy(@Org() ctx: OrgContext, @ZodBody(copyDaySchema) body: { fromDate: string; toDate: string }, @Headers('idempotency-key') key?: string) {
    return this.idem.run(ctx.userId, `copy:${ctx.orgId}`, key, body, () => this.service.copyDay(ctx, body.fromDate, body.toDate));
  }

  /** 자연어 일괄 입력 → 구조화 초안 (저장하지 않음). 확인 후 /work-logs/bulk 로 저장 */
  @Post('work-logs/parse')
  @ApiZodBody(parseNaturalSchema)
  async parse(@Org() ctx: OrgContext, @ZodBody(parseNaturalSchema) body: { text: string; date: string }) {
    const projects = await this.prisma.db.project.findMany({
      where: { organizationId: ctx.orgId, status: { notIn: ['ARCHIVED', 'COMPLETED'] } },
      select: { id: true, name: true, code: true, clientName: true, aliases: true },
    });
    const result = parseNaturalLanguage(body.text, projects);
    return {
      date: body.date,
      ...result,
      items: result.items.map((it) => ({
        ...it,
        startedAt: it.startTime ? this.service.toIso(ctx, body.date, it.startTime) : null,
        endedAt: it.endTime ? this.service.toIso(ctx, body.date, it.endTime) : null,
      })),
    };
  }

  // ── 타이머 ───────────────────────────────────────────
  @Get('timer')
  current(@Org() ctx: OrgContext) {
    return this.service.current(ctx);
  }

  /** 시작 = 전환. 실행 중인 업무가 있으면 같은 트랜잭션에서 종료 */
  @Post('timer/start')
  @IdemHeader()
  @ApiZodBody(timerStartSchema)
  start(@Org() ctx: OrgContext, @ZodBody(timerStartSchema) body: TimerStartInput, @Headers('idempotency-key') key?: string) {
    return this.idem.run(ctx.userId, `timer:${ctx.orgId}`, key, body, () => this.service.startTimer(ctx, body));
  }

  @Post('timer/switch')
  @IdemHeader()
  @ApiZodBody(timerStartSchema)
  switch(@Org() ctx: OrgContext, @ZodBody(timerStartSchema) body: TimerStartInput, @Headers('idempotency-key') key?: string) {
    return this.idem.run(ctx.userId, `timer:${ctx.orgId}`, key, body, () => this.service.startTimer(ctx, body));
  }

  @Post('timer/stop')
  @IdemHeader()
  @ApiZodBody(timerStopSchema)
  stop(@Org() ctx: OrgContext, @ZodBody(timerStopSchema) body: { rawText?: string }, @Headers('idempotency-key') key?: string) {
    return this.idem.run(ctx.userId, `timer-stop:${ctx.orgId}`, key, body, () => this.service.stopTimer(ctx, body.rawText));
  }

  /** 휴식 시작 = BREAK 타이머로 전환 */
  @Post('timer/break')
  @IdemHeader()
  breakStart(@Org() ctx: OrgContext, @Headers('idempotency-key') key?: string) {
    return this.idem.run(ctx.userId, `timer:${ctx.orgId}`, key, { break: true }, () =>
      this.service.startTimer(ctx, { kind: 'BREAK', rawText: '휴식', projectId: null }),
    );
  }

  // ── 즐겨찾기 ─────────────────────────────────────────
  @Get('favorites')
  favorites(@Org() ctx: OrgContext) {
    return this.prisma.db.favoriteTask.findMany({
      where: { organizationId: ctx.orgId, userId: ctx.userId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: { project: { select: { id: true, name: true, code: true, clientName: true } } },
    });
  }

  @Post('favorites')
  @ApiZodBody(favoriteSchema)
  async addFavorite(@Org() ctx: OrgContext, @ZodBody(favoriteSchema) body: z.infer<typeof favoriteSchema>) {
    await this.service.assertProject(ctx, body.projectId);
    const count = await this.prisma.db.favoriteTask.count({ where: { organizationId: ctx.orgId, userId: ctx.userId } });
    if (count >= 20) throw badRequest('즐겨찾기는 최대 20개입니다.');
    return this.prisma.db.favoriteTask.create({
      data: { organizationId: ctx.orgId, userId: ctx.userId, projectId: body.projectId ?? null, label: body.label, rawText: body.rawText, sortOrder: count },
      include: { project: { select: { id: true, name: true, code: true, clientName: true } } },
    });
  }

  @Delete('favorites/:id')
  async removeFavorite(@Org() ctx: OrgContext, @Param('id') id: string) {
    const res = await this.prisma.db.favoriteTask.deleteMany({ where: { id: parseId(id), organizationId: ctx.orgId, userId: ctx.userId } });
    if (res.count === 0) throw notFound();
    return { ok: true };
  }
}
