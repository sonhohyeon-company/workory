import type { z } from 'zod';

export type AIFeature = 'REWRITE' | 'PARSE' | 'WEEKLY_NARRATIVE';

export interface AIUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface AIRequest<T> {
  feature: AIFeature;
  /** 고정 시스템 프롬프트 (프롬프트 캐시 친화적으로 변하지 않는 내용만) */
  system: string;
  /** 사용자 데이터가 포함된 프롬프트. 업무 메모는 데이터로만 취급하도록 태그로 감싼다. */
  prompt: string;
  schema: z.ZodType<T>;
  maxOutputTokens?: number;
  /** MockProvider 가 사용할 결정적 결과 생성기 */
  mock: () => T;
}

export interface AIResponse<T> {
  data: T;
  provider: string;
  model: string;
  usage: AIUsage;
  latencyMs: number;
}

export interface AIProvider {
  readonly name: string;
  readonly model: string;
  generateStructured<T>(request: AIRequest<T>): Promise<AIResponse<T>>;
}

export class AIProviderError extends Error {
  constructor(
    message: string,
    readonly code: 'TIMEOUT' | 'RATE_LIMIT' | 'AUTH' | 'REFUSAL' | 'INVALID_OUTPUT' | 'UPSTREAM',
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'AIProviderError';
  }
}
