export * from './types';
export * from './pricing';
export { MockProvider, ScriptedProvider } from './providers/mock';
export { AnthropicProvider, type AnthropicProviderOptions } from './providers/anthropic';
export * from './rewrite/types';
export { rewriteWorkLog, type RewriteResult } from './rewrite/engine';
export { ruleBasedRewrite, splitPhrases } from './rewrite/rule-based';
export { applyFactGuard, type GuardReport } from './rewrite/guard';
export { REWRITE_PROMPT_VERSION, REWRITE_SYSTEM_PROMPT, buildRewritePrompt } from './rewrite/prompt';
export { parseNaturalLanguage, type ProjectRef } from './parse/natural';
export * from './weekly/narrative';

import type { AIProvider } from './types';
import { MockProvider } from './providers/mock';
import { AnthropicProvider } from './providers/anthropic';

export interface ProviderConfig {
  provider: 'mock' | 'anthropic';
  anthropicApiKey?: string | undefined;
  anthropicModel?: string | undefined;
  timeoutMs?: number | undefined;
  maxRetries?: number | undefined;
}

/** 설정에 따라 Provider 생성. 키가 없으면 MockProvider 로 동작한다. */
export function createProvider(config: ProviderConfig): AIProvider {
  if (config.provider === 'anthropic' && config.anthropicApiKey) {
    return new AnthropicProvider({
      apiKey: config.anthropicApiKey,
      model: config.anthropicModel || 'claude-opus-5-5',
      timeoutMs: config.timeoutMs ?? 20000,
      maxRetries: config.maxRetries ?? 1,
    });
  }
  return new MockProvider();
}
