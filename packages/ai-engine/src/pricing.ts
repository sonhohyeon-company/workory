/**
 * 모델별 토큰 단가 (USD / 1M tokens). 비용 추정용 설정값이며 실제 청구액과 다를 수 있다.
 * 출처: Anthropic 공개 가격표 (2026-11 기준 캐시). 변경 시 갱신 필요.
 */
const PRICES: Record<string, { input: number; output: number }> = {
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
};

/** 추정 비용 (마이크로 달러, 정수) */
export function estimateCostMicroUsd(model: string, inputTokens: number, outputTokens: number): number {
  const p = PRICES[model];
  if (!p) return 0;
  return Math.round(inputTokens * p.input + outputTokens * p.output);
}
