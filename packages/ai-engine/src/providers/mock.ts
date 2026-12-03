import type { AIProvider, AIRequest, AIResponse } from '../types';

/**
 * API 키 없이 동작하는 결정적 Provider. 규칙 기반 결과를 반환한다.
 * 테스트와 로컬 개발, AI 장애 시 대체 경로로 사용된다.
 */
export class MockProvider implements AIProvider {
  readonly name = 'mock';
  readonly model = 'rule-based-v1';

  async generateStructured<T>(request: AIRequest<T>): Promise<AIResponse<T>> {
    const started = Date.now();
    const data = request.schema.parse(request.mock());
    return {
      data,
      provider: this.name,
      model: this.model,
      usage: { inputTokens: 0, outputTokens: 0 },
      latencyMs: Date.now() - started,
    };
  }
}

/** 테스트용: 지정한 결과(또는 오류)를 그대로 돌려주는 Provider */
export class ScriptedProvider implements AIProvider {
  readonly name = 'scripted';
  readonly model = 'scripted';
  calls = 0;
  constructor(private readonly outputs: Array<unknown | Error>) {}

  async generateStructured<T>(request: AIRequest<T>): Promise<AIResponse<T>> {
    const next = this.outputs[Math.min(this.calls, this.outputs.length - 1)];
    this.calls++;
    if (next instanceof Error) throw next;
    return {
      data: request.schema.parse(next),
      provider: this.name,
      model: this.model,
      usage: { inputTokens: 10, outputTokens: 10 },
      latencyMs: 1,
    };
  }
}
