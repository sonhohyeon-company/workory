import { Controller, Get, Headers, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  addDays,
  approveReportSchema,
  generateWeeklySchema,
  isValidDateString,
  rejectReportSchema,
  submitDailyReportSchema,
  toLocalDate,
  type GenerateWeeklyInput,
} from '@workory/shared';
import type { Response } from 'express';
import { Org, type OrgContext } from '../common/context';
import { badRequest } from '../common/errors';
import { IdempotencyService } from '../common/idempotency.service';
import { ApiZodBody, parseId, ZodBody } from '../common/zod';
import { OrgGuard } from '../orgs/org.guard';
import { DailyReportsService } from './daily-reports.service';
import { ExportService } from './export.service';
import { WeeklyReportsService } from './weekly-reports.service';

@ApiTags('reports')
@UseGuards(OrgGuard)
@Controller('orgs/:orgId')
export class ReportsController {
  constructor(
    private readonly daily: DailyReportsService,
    private readonly weekly: WeeklyReportsService,
    private readonly exporter: ExportService,
    private readonly idem: IdempotencyService,
  ) {}

  // ── 일일보고 (본인) ──────────────────────────────────
  @Get('daily-reports/precheck')
  async precheck(@Org() ctx: OrgContext, @Query('date') date: string) {
    if (!isValidDateString(date ?? '')) throw badRequest('날짜 형식이 올바르지 않습니다.');
    const { problems } = await this.daily.precheck(ctx, date);
    return { date, ok: problems.length === 0, problems };
  }

  @Post('daily-reports/submit')
  @ApiZodBody(submitDailyReportSchema)
  submit(@Org() ctx: OrgContext, @ZodBody(submitDailyReportSchema) body: { date: string; teamId?: string; note?: string }, @Headers('idempotency-key') key?: string) {
    return this.idem.run(ctx.userId, `daily-submit:${ctx.orgId}`, key, body, () => this.daily.submit(ctx, body));
  }

  @Post('daily-reports/withdraw')
  withdraw(@Org() ctx: OrgContext, @ZodBody(submitDailyReportSchema.pick({ date: true })) body: { date: string }) {
    return this.daily.withdraw(ctx, body.date);
  }

  @Get('daily-reports/mine')
  mine(@Org() ctx: OrgContext, @Query('from') from?: string, @Query('to') to?: string) {
    const today = toLocalDate(new Date(), ctx.timezone);
    return this.daily.listMine(ctx, from ?? addDays(today, -30), to ?? today);
  }

  @Get('daily-reports/:id')
  detail(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.daily.detail(ctx, parseId(id));
  }

  @Get('daily-reports/:id/versions/:version')
  version(@Org() ctx: OrgContext, @Param('id') id: string, @Param('version') version: string) {
    const v = Number(version);
    if (!Number.isInteger(v) || v < 1) throw badRequest('버전이 올바르지 않습니다.');
    return this.daily.version(ctx, parseId(id), v);
  }

  // ── 일일보고 (팀장) ──────────────────────────────────
  @Post('daily-reports/:id/approve')
  @ApiZodBody(approveReportSchema)
  approve(@Org() ctx: OrgContext, @Param('id') id: string, @ZodBody(approveReportSchema) body: { comment?: string }) {
    return this.daily.decide(ctx, parseId(id), 'APPROVE', body.comment);
  }

  @Post('daily-reports/:id/reject')
  @ApiZodBody(rejectReportSchema)
  reject(@Org() ctx: OrgContext, @Param('id') id: string, @ZodBody(rejectReportSchema) body: { reason: string }) {
    return this.daily.decide(ctx, parseId(id), 'REJECT', body.reason);
  }

  @Get('teams/:teamId/daily-reports')
  teamStatus(@Org() ctx: OrgContext, @Param('teamId') teamId: string, @Query('date') date?: string) {
    return this.daily.teamStatus(ctx, parseId(teamId), date ?? toLocalDate(new Date(), ctx.timezone));
  }

  @Get('teams/:teamId/daily-reports/pending')
  pending(@Org() ctx: OrgContext, @Param('teamId') teamId: string) {
    return this.daily.pending(ctx, parseId(teamId));
  }

  // ── 주간보고 ─────────────────────────────────────────
  @Post('weekly-reports/generate')
  @ApiZodBody(generateWeeklySchema)
  generate(@Org() ctx: OrgContext, @ZodBody(generateWeeklySchema) body: GenerateWeeklyInput, @Headers('idempotency-key') key?: string) {
    return this.idem.run(ctx.userId, `weekly:${ctx.orgId}`, key, body, () => this.weekly.generate(ctx, body));
  }

  @Get('teams/:teamId/weekly-reports')
  weeklyList(@Org() ctx: OrgContext, @Param('teamId') teamId: string) {
    return this.weekly.list(ctx, parseId(teamId));
  }

  @Get('weekly-reports/:id')
  weeklyGet(@Org() ctx: OrgContext, @Param('id') id: string, @Query('version') version?: string) {
    return this.weekly.get(ctx, parseId(id), version ? Number(version) : undefined);
  }

  @Post('weekly-reports/:id/approve')
  weeklyApprove(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.weekly.approve(ctx, parseId(id));
  }

  @Get('weekly-reports/:id/export.xlsx')
  async weeklyExport(@Org() ctx: OrgContext, @Param('id') id: string, @Res() res: Response, @Query('version') version?: string) {
    const report = await this.weekly.get(ctx, parseId(id), version ? Number(version) : undefined);
    const buffer = await this.exporter.weeklyXlsx(report);
    const filename = encodeURIComponent(`주간보고_${report.team.name}_${report.periodStart}_v${report.version}.xlsx`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${filename}`);
    res.setHeader('Cache-Control', 'no-store');
    res.end(buffer);
  }
}
