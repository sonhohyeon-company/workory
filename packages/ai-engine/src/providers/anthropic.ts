import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { AIProviderError, type AIProvider, type AIRequest, type AIResponse } from '../types';

export interface AnthropicProviderOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
  /** SDK 내부 재시도 횟수 (429/5xx/연결 오류) */
  maxRetries: number;
}

/**
 * Claude (Anthropic Messages API) Provider.
 * 구조화 출력(output_config.format + Zod)으로 JSON 을 받고, 결과는 엔진에서 다시 검증한다.
 * 키는 서버 환경변수에서만 주입된다.
 */
export class AnthropicProvider implements AIProvider {
  readonly name = 'anthropic';
  readonly model: string;
  private readonly client: Anthropic;

  constructor(options: AnthropicProviderOptions) {
    this.model = options.model;
    this.client = new Anthropic({
      apiKey: options.apiKey,
      timeout: options.timeoutMs,
      maxRetries: options.maxRetries,
    });
  }

  async generateStructured<T>(request: AIRequest<T>): Promise<AIResponse<T>> {
    const started = Date.now();
    try {
      const response = await this.client.messages.parse({
        model: this.model,
        max_tokens: request.maxOutputTokens ?? 4000,
        system: [{ type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: request.prompt }],
        output_config: {
          // 짧은 문장 변환 작업이므로 낮은 effort 로 충분하다.
          effort: 'low',
          format: zodOutputFormat(request.schema as never),
        },
      });
      if (response.stop_reason === 'refusal') {
        throw new AIProviderError('모델이 요청을 거절했습니다.', 'REFUSAL', false);
      }
      if (response.stop_reason === 'max_tokens') {
        throw new AIProviderError('출력이 잘렸습니다 (max_tokens).', 'INVALID_OUTPUT', true);
      }
      const parsed = request.schema.safeParse(response.parsed_output);
      if (!parsed.success) {
        throw new AIProviderError('구조 검증 실패', 'INVALID_OUTPUT', true);
      }
      return {
        data: parsed.data,
        provider: this.name,
        model: response.model,
        usage: {
          inputTokens:
            response.usage.input_tokens +
            (response.usage.cache_read_input_tokens ?? 0) +
            (response.usage.cache_creation_input_tokens ?? 0),
          outputTokens: response.usage.output_tokens,
        },
        latencyMs: Date.now() - started,
      };
    } catch (error) {
      throw mapAnthropicError(error);
    }
  }
}

function mapAnthropicError(error: unknown): AIProviderError {
  if (error instanceof AIProviderError) return error;
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return new AIProviderError('AI 인증 실패', 'AUTH', false);
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new AIProviderError('AI 요청 한도 초과', 'RATE_LIMIT', true);
  }
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return new AIProviderError('AI 응답 시간 초과', 'TIMEOUT', true);
  }
  if (error instanceof Anthropic.APIError) {
    // 오류 본문에는 입력 원문이 포함될 수 있으므로 상태 코드만 노출한다.
    return new AIProviderError(`AI 오류 (status ${error.status ?? 'unknown'})`, 'UPSTREAM', true);
  }
  return new AIProviderError('AI 호출 실패', 'UPSTREAM', true);
}
