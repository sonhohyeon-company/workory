/**
 * 사실성 가드. 모델 출력이 구조적으로 유효해도 입력에 근거 없는 내용은 제거한다.
 * - 입력에 없는 숫자/수치
 * - 입력에 없는 완료·해결·성과 등 단정 표현
 * - 입력·프로젝트·용어 사전·허용 표현 어디에도 근거 단어가 없는 문장
 * - 추천 태그 문장을 기본 문장에 끼워 넣은 경우 (태그는 사용자가 선택해야 함)
 */
import { dedupe, type RewriteOutput } from '@workory/shared';
import { ASSERTION_WORDS, GENERIC_WORDS, PHRASE_RULES } from './catalog';
import type { RewriteInput } from './types';

export interface GuardReport {
  removedBullets: Array<{ text: string; reason: string }>;
  removedTags: string[];
}

const PARTICLES = /(을|를|이|가|은|는|의|에|에서|으로|로|와|과|도|만|및)$/;

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^0-9a-z가-힣]+/)
    .map((t) => t.replace(PARTICLES, ''))
    .filter((t) => t.length >= 2 && !GENERIC_WORDS.has(t));
}

function numbersIn(text: string): string[] {
  return text.match(/\d+(?:[.,]\d+)?/g) ?? [];
}

/** 입력으로부터 허용되는 근거 텍스트 */
export function buildEvidence(input: RewriteInput): string {
  const parts = [input.rawText, input.project?.name ?? '', input.project?.clientName ?? '', input.project?.code ?? ''];
  const lower = input.rawText.toLowerCase();
  for (const g of input.glossary) {
    if ([g.term, ...g.synonyms].some((t) => t && lower.includes(t.toLowerCase()))) {
      parts.push(g.term, g.expression, ...g.synonyms);
    }
  }
  for (const rule of PHRASE_RULES) {
    if (rule.pattern.test(input.rawText)) parts.push(rule.expression);
  }
  return parts.join(' ');
}

function isGrounded(sentence: string, evidenceTokens: Set<string>): boolean {
  const tokens = tokenize(sentence);
  if (tokens.length === 0) return true; // 일반 어휘로만 구성된 문장 (예: '기술지원 수행')
  // 근거 단어가 하나 이상 있어야 하며, 근거 없는 내용어가 근거 단어보다 많으면 거부
  const hits = tokens.filter((t) => [...evidenceTokens].some((e) => e.includes(t) || t.includes(e)));
  return hits.length > 0 && hits.length * 2 >= tokens.length;
}

export function applyFactGuard(output: RewriteOutput, input: RewriteInput): { output: RewriteOutput; report: GuardReport } {
  const evidence = buildEvidence(input);
  const evidenceTokens = new Set(tokenize(evidence));
  const evidenceNumbers = new Set(numbersIn(input.rawText));
  const report: GuardReport = { removedBullets: [], removedTags: [] };
  const tagSentences = new Set(output.suggestedTags.map((t) => t.sentence.replace(/\s+/g, '')));

  const check = (text: string): string | null => {
    const unsupportedNumber = numbersIn(text).find((n) => !evidenceNumbers.has(n));
    if (unsupportedNumber) return `입력에 없는 수치(${unsupportedNumber})`;
    const assertion = ASSERTION_WORDS.find((w) => text.includes(w) && !input.rawText.includes(w));
    if (assertion) return `입력에 없는 단정 표현(${assertion})`;
    if (!isGrounded(text, evidenceTokens)) return '입력에 근거 없는 내용';
    return null;
  };

  const bullets: string[] = [];
  for (const b of output.bulletPoints) {
    const reason = check(b);
    if (reason) {
      report.removedBullets.push({ text: b, reason });
      continue;
    }
    if (tagSentences.has(b.replace(/\s+/g, '')) && !isGrounded(b, new Set(tokenize(input.rawText)))) {
      report.removedBullets.push({ text: b, reason: '추천 태그 내용은 사용자 선택 후에만 포함' });
      continue;
    }
    bullets.push(b);
  }

  // 태그 문장에도 수치·단정 표현은 금지 (근거 여부는 사용자가 선택으로 확인)
  const tags = output.suggestedTags.filter((t) => {
    const bad =
      numbersIn(t.sentence).some((n) => !evidenceNumbers.has(n)) ||
      ASSERTION_WORDS.some((w) => t.sentence.includes(w) && !input.rawText.includes(w));
    if (bad) report.removedTags.push(t.label);
    return !bad;
  });

  const summaryReason = check(output.summary);
  const titleReason = check(output.title);
  return {
    output: {
      ...output,
      title: titleReason ? output.title.replace(/\d+/g, '').trim() || '업무' : output.title,
      summary: summaryReason ? (bullets[0] ?? input.rawText) : output.summary,
      bulletPoints: dedupe(bullets),
      suggestedTags: tags,
      // sourceLogIds 는 모델 출력을 신뢰하지 않고 서버가 지정한다.
      sourceLogIds: input.workLogId ? [input.workLogId] : [],
    },
    report,
  };
}
