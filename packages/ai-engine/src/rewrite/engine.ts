import { rewriteOutputSchema, type RewriteOutput } from '@workory/shared';
import { AIProviderError, type AIProvider, type AIUsage } from '../types';
import { applyFactGuard, type GuardReport } from './guard';
import { buildRewritePrompt, REWRITE_PROMPT_VERSION, REWRITE_SYSTEM_PROMPT } from './prompt';
import { ruleBasedRewrite } from './rule-based';
import type { RewriteInput } from './types';

export interface RewriteResult {
  output: RewriteOutput;
  meta: {
    provider: string;
    model: string;
    promptVersion: string;
    usage: AIUsage;
    latencyMs: number;
    attempts: number;
    /** AI 실패로 규칙 기반 결과(원문 유지)를 사용했는지 */
    fallback: boolean;
    errorCode?: string;
    guard: GuardReport;
  };
}

export interface RewriteOptions {
  /** 구조 검증 실패 등 재시도 가능한 오류의 추가 시도 횟수 (제한적 재시도) */
  maxRetries?: number;
}

export async function rewriteWorkLog(
  provider: AIProvider,
  input: RewriteInput,
  options: RewriteOptions = {},
): Promise<RewriteResult> {
  const maxRetries = Math.min(options.maxRetries ?? 1, 2);
  const started = Date.now();
  let attempts = 0;
  let lastError: AIProviderError | undefined;
  const usage: AIUsage = { inputTokens: 0, outputTokens: 0 };

  while (attempts <= maxRetries) {
    attempts++;
    try {
      const res = await provider.generateStructured({
        feature: 'REWRITE',
        system: REWRITE_SYSTEM_PROMPT,
        prompt: buildRewritePrompt(input),
        schema: rewriteOutputSchema,
        maxOutputTokens: 2000,
        mock: () => ruleBasedRewrite(input),
      });
      usage.inputTokens += res.usage.inputTokens;
      usage.outputTokens += res.usage.outputTokens;
      const guarded = applyFactGuard(res.data, input);
      if (guarded.output.bulletPoints.length === 0) {
        // 근거 있는 문장이 하나도 없으면 원문 기반 결과로 대체
        lastError = new AIProviderError('근거 있는 문장이 없음', 'INVALID_OUTPUT', true);
        continue;
      }
      return {
        output: guarded.output,
        meta: {
          provider: res.provider,
          model: res.model,
          promptVersion: REWRITE_PROMPT_VERSION,
          usage,
          latencyMs: Date.now() - started,
          attempts,
          fallback: false,
          guard: guarded.report,
        },
      };
    } catch (error) {
      lastError =
        error instanceof AIProviderError
          ? error
          : new AIProviderError('구조 검증 실패', 'INVALID_OUTPUT', true);
      if (!lastError.retryable) break;
    }
  }

  // 실패 시: 규칙 기반 결과 (사전에 없는 구는 원문 그대로 유지)
  const fallback = applyFactGuard(ruleBasedRewrite(input), input);
  return {
    output: fallback.output,
    meta: {
      provider: provider.name,
      model: provider.model,
      promptVersion: REWRITE_PROMPT_VERSION,
      usage,
      latencyMs: Date.now() - started,
      attempts,
      fallback: true,
      errorCode: lastError?.code,
      guard: fallback.report,
    },
  };
}
