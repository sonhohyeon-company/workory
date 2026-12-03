import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  createProvider,
  estimateCostMicroUsd,
  generateWeeklyNarrative,
  MockProvider,
  REWRITE_PROMPT_VERSION,
  rewriteWorkLog,
  type AIProvider,
  type WeeklyInput,
} from '@workory/ai-engine';
import { sha256 } from '@workory/auth';
import {
  composeBullets,
  dedupe,
  rewriteOutputSchema,
  type ConfirmReportTextInput,
  type ReportStyle,
  type RewriteOutput,
} from '@workory/shared';
import { APP_CONFIG, type AppConfig } from '../config';
import type { OrgContext } from '../common/context';
import { badRequest } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { serializeLog, workLogInclude, WorkLogsService } from '../work-logs/work-logs.service';

const CACHE_DAYS = 30;

@Injectable()
export class AiService {
  private readonly logger = new Logger('AI');
  private readonly external: AIProvider | null;
  private readonly mock = new MockProvider();

  constructor(
    private readonly prisma: PrismaService,
    private readonly workLogs: WorkLogsService,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    const p = createProvider({
      provider: config.AI_PROVIDER,
      anthropicApiKey: config.ANTHROPIC_API_KEY,
      anthropicModel: config.ANTHROPIC_MODEL,
      timeoutMs: config.AI_TIMEOUT_MS,
      maxRetries: config.AI_MAX_RETRIES,
    });
    this.external = p.name === 'mock' ? null : p;
    this.logger.log(`AI provider: ${p.name} (${p.model})`);
  }

  /**
   * 조직 정책에 따른 Provider 선택.
   * - 조직이 외부 AI 전송을 허용하지 않으면 규칙 기반 엔진만 사용 (원문이 외부로 나가지 않음)
   * - 월간 한도 초과 시에도 규칙 기반 엔진으로 대체
   */
  async providerFor(ctx: OrgContext): Promise<{ provider: AIProvider; reason: string | null }> {
    if (!this.external) return { provider: this.mock, reason: 'NO_EXTERNAL_PROVIDER' };
    if (!ctx.externalAiEnabled) return { provider: this.mock, reason: 'ORG_POLICY_DISABLED' };
    if (ctx.monthlyAiLimit > 0) {
      const monthStart = new Date();
      monthStart.setUTCDate(1);
      monthStart.setUTCHours(0, 0, 0, 0);
      const used = await this.prisma.db.aiGeneration.count({
        where: { organizationId: ctx.orgId, createdAt: { gte: monthStart }, provider: { not: 'mock' } },
      });
      if (used >= ctx.monthlyAiLimit) return { provider: this.mock, reason: 'MONTHLY_LIMIT_REACHED' };
    }
    return { provider: this.external, reason: null };
  }

  private async glossaryFor(ctx: OrgContext, projectId: string | null) {
    const rows = await this.prisma.db.glossary.findMany({
      where: {
        organizationId: ctx.orgId,
        isActive: true,
        AND: [
          { OR: [{ teamId: null }, { teamId: { in: ctx.teamIds } }] },
          { OR: [{ projectId: null }, ...(projectId ? [{ projectId }] : [])] },
        ],
      },
      orderBy: [{ projectId: { sort: 'desc', nulls: 'last' } }, { teamId: { sort: 'desc', nulls: 'last' } }, { term: 'asc' }],
      select: { term: true, expression: true, synonyms: true },
      take: 200,
    });
    return rows;
  }

  /** 팀장이 승인한 보고 예시 (같은 조직, 문체 참고용). 회사 간 공유 금지 */
  private async styleExamples(ctx: OrgContext, projectId: string | null) {
    if (!projectId) return [];
    const rows = await this.prisma.db.workLog.findMany({
      where: { organizationId: ctx.orgId, projectId, reportConfirmedAt: { not: null }, reportEdited: true, rawText: { not: '' } },
      orderBy: { reportConfirmedAt: 'desc' },
      select: { rawText: true, reportBullets: true },
      take: 5,
    });
    return rows.map((r) => ({ input: r.rawText, output: r.reportBullets.join(' / ') }));
  }

  async rewrite(ctx: OrgContext, workLogId: string, style: ReportStyle) {
    const log = await this.workLogs.getOwn(ctx, workLogId);
    if (!log.rawText.trim()) throw badRequest('업무 내용을 먼저 입력하세요.', undefined, 'EMPTY_RAW_TEXT');
    const glossary = await this.glossaryFor(ctx, log.projectId);
    const { provider, reason } = await this.providerFor(ctx);
    const input = {
      workLogId: log.id,
      rawText: log.rawText,
      project: log.project ? { name: log.project.name, code: log.project.code, clientName: log.project.clientName } : null,
      durationMinutes: log.durationSec ? Math.round(log.durationSec / 60) : undefined,
      glossary,
      styleExamples: provider === this.mock ? [] : await this.styleExamples(ctx, log.projectId),
      style,
    };
    // 캐시 키: 조직·원본·프로젝트·용어사전·문체·프롬프트 버전·모델
    const inputHash = sha256(
      JSON.stringify({ raw: input.rawText, project: input.project, glossary, style, pv: REWRITE_PROMPT_VERSION, provider: provider.name, model: provider.model }),
    );
    const cached = await this.prisma.db.aiGeneration.findFirst({
      where: {
        organizationId: ctx.orgId,
        workLogId: log.id,
        feature: 'REWRITE',
        inputHash,
        status: 'SUCCESS',
        createdAt: { gte: new Date(Date.now() - CACHE_DAYS * 86400_000) },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (cached?.output) {
      return { generationId: cached.id, output: rewriteOutputSchema.parse(cached.output), meta: { provider: cached.provider, model: cached.model, cached: true, fallback: false, policy: reason } };
    }

    const result = await rewriteWorkLog(provider, input);
    const generation = await this.prisma.db.aiGeneration.create({
      data: {
        organizationId: ctx.orgId,
        userId: ctx.userId,
        workLogId: log.id,
        feature: 'REWRITE',
        provider: result.meta.provider,
        model: result.meta.model,
        promptVersion: result.meta.promptVersion,
        inputHash,
        output: result.output as object,
        guardReport: result.meta.guard as object,
        status: result.meta.fallback ? 'FALLBACK' : 'SUCCESS',
        errorCode: result.meta.errorCode ?? null,
        inputTokens: result.meta.usage.inputTokens,
        outputTokens: result.meta.usage.outputTokens,
        costMicroUsd: estimateCostMicroUsd(result.meta.model, result.meta.usage.inputTokens, result.meta.usage.outputTokens),
        latencyMs: result.meta.latencyMs,
      },
    });
    return {
      generationId: generation.id,
      output: result.output,
      meta: {
        provider: result.meta.provider,
        model: result.meta.model,
        cached: false,
        fallback: result.meta.fallback,
        errorCode: result.meta.errorCode ?? null,
        removedByGuard: result.meta.guard.removedBullets.length,
        policy: reason,
      },
    };
  }

  /**
   * 보고 문장 확정. AI 결과(generation)·선택 태그·최종 문장을 분리 저장하고 수정 이력을 남긴다.
   * 선택 태그는 해당 generation 이 제안한 태그만 허용한다.
   */
  async confirm(ctx: OrgContext, workLogId: string, input: ConfirmReportTextInput) {
    return this.prisma.db.$transaction(async (tx) => {
      const log = await tx.workLog.findFirst({ where: { id: workLogId, organizationId: ctx.orgId, userId: ctx.userId }, include: workLogInclude });
      if (!log) throw badRequest('업무 기록을 찾을 수 없습니다.');
      await this.workLogs.assertUnlocked(ctx, log.localDate.toISOString().slice(0, 10), tx);
      let output: RewriteOutput | null = null;
      if (input.generationId) {
        const gen = await tx.aiGeneration.findFirst({
          where: { id: input.generationId, organizationId: ctx.orgId, userId: ctx.userId, workLogId, feature: 'REWRITE' },
        });
        if (!gen?.output) throw badRequest('AI 생성 결과를 찾을 수 없습니다.', undefined, 'GENERATION_NOT_FOUND');
        output = rewriteOutputSchema.parse(gen.output);
        const known = new Set(output.suggestedTags.map((t) => t.label));
        const unknown = input.selectedTags.filter((t) => !known.has(t));
        if (unknown.length) throw badRequest('제안되지 않은 태그가 포함되어 있습니다.', { unknown }, 'UNKNOWN_TAG');
      } else if (input.selectedTags.length) {
        throw badRequest('태그 선택에는 AI 생성 결과가 필요합니다.');
      }
      const bullets = dedupe(input.bullets);
      const composed = output ? composeBullets(output.bulletPoints, output.suggestedTags, input.selectedTags) : [];
      const edited = !output || JSON.stringify(composed) !== JSON.stringify(bullets);
      const updated = await tx.workLog.update({
        where: { id: workLogId },
        data: {
          reportTitle: output?.title ?? log.reportTitle ?? null,
          category: log.category ?? output?.category ?? null,
          reportBullets: bullets,
          selectedTags: input.selectedTags,
          reportEdited: edited,
          reportConfirmedAt: new Date(),
          aiGenerationId: input.generationId ?? null,
        },
        include: workLogInclude,
      });
      await tx.workLogRevision.create({
        data: {
          organizationId: ctx.orgId,
          workLogId,
          actorId: ctx.userId,
          changeType: 'CONFIRM_REPORT_TEXT',
          before: { reportBullets: log.reportBullets, selectedTags: log.selectedTags },
          after: { reportBullets: bullets, selectedTags: input.selectedTags, generationId: input.generationId ?? null, edited, aiComposed: composed },
        },
      });
      return serializeLog(updated);
    });
  }

  async weeklyNarrative(ctx: OrgContext, input: WeeklyInput) {
    const { provider } = await this.providerFor(ctx);
    const result = await generateWeeklyNarrative(provider, input);
    const gen = await this.prisma.db.aiGeneration.create({
      data: {
        organizationId: ctx.orgId,
        userId: ctx.userId,
        feature: 'WEEKLY_NARRATIVE',
        provider: result.meta.provider,
        model: result.meta.model,
        promptVersion: result.meta.promptVersion,
        inputHash: sha256(JSON.stringify(input)),
        output: result.narrative as object,
        status: result.meta.fallback ? 'FALLBACK' : 'SUCCESS',
        errorCode: result.meta.errorCode ?? null,
        inputTokens: result.meta.usage.inputTokens,
        outputTokens: result.meta.usage.outputTokens,
        costMicroUsd: estimateCostMicroUsd(result.meta.model, result.meta.usage.inputTokens, result.meta.usage.outputTokens),
      },
    });
    return { generationId: gen.id, ...result };
  }

  async usage(ctx: OrgContext) {
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const rows = await this.prisma.db.aiGeneration.groupBy({
      by: ['provider', 'model', 'feature', 'status'],
      where: { organizationId: ctx.orgId, createdAt: { gte: monthStart } },
      _count: { _all: true },
      _sum: { inputTokens: true, outputTokens: true, costMicroUsd: true },
    });
    const external = rows.filter((r) => r.provider !== 'mock').reduce((s, r) => s + r._count._all, 0);
    return {
      since: monthStart,
      externalCalls: external,
      monthlyLimit: ctx.monthlyAiLimit,
      externalAiEnabled: ctx.externalAiEnabled,
      providerConfigured: this.external?.name ?? 'mock',
      rows: rows.map((r) => ({
        provider: r.provider,
        model: r.model,
        feature: r.feature,
        status: r.status,
        count: r._count._all,
        inputTokens: r._sum.inputTokens ?? 0,
        outputTokens: r._sum.outputTokens ?? 0,
        costUsd: (r._sum.costMicroUsd ?? 0) / 1_000_000,
      })),
    };
  }
}
