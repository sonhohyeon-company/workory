import { dedupe, type RewriteOutput, type SuggestedTag } from '@workory/shared';
import { PHRASE_RULES, TAG_SETS, type PhraseRule, type TagSetKey } from './catalog';
import type { RewriteInput } from './types';

/** 업무 메모를 구 단위로 분리 */
export function splitPhrases(raw: string): string[] {
  return raw
    .split(/[\n,，/·;]|\s+및\s+|\s+그리고\s+|(?<=[가-힣])하고\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function stripNames(phrase: string, names: string[]): string {
  let out = phrase;
  for (const n of names) {
    if (n && n.length >= 2) out = out.split(n).join(' ');
  }
  return out.replace(/\s+/g, ' ').trim();
}

const VERBAL_ENDING = /(수행|작업|검토|참석|대응|정리|구성|작성|분석|개선|지원 업무)$/;

function withEnding(expression: string, remainder = ''): string {
  const r = remainder.replace(/\s+/g, '');
  if (/^(확인|검토|조회|분석)$/.test(r)) return VERBAL_ENDING.test(expression) ? expression : `${expression} 검토`;
  if (VERBAL_ENDING.test(expression)) return expression;
  if (/(기술지원|지원)$/.test(expression)) return `${expression} 수행`;
  if (/^(지원|작업|진행|처리)$/.test(r)) return `${expression} 수행`;
  return `${expression} 대응`;
}

const GENERIC_REMAINDER = /^(지원|대응|작업|확인|검토|조회|진행|처리|분석)?$/;

interface GlossaryMatch {
  expression: string;
  term: string;
  remainder: string;
}

function findGlossary(phrase: string, glossary: RewriteInput['glossary']): GlossaryMatch | undefined {
  const lower = phrase.toLowerCase();
  for (const g of glossary) {
    for (const t of [g.term, ...g.synonyms]) {
      if (!t) continue;
      const idx = lower.indexOf(t.toLowerCase());
      if (idx < 0) continue;
      const remainder = (phrase.slice(0, idx) + phrase.slice(idx + t.length)).trim();
      return { expression: g.expression, term: phrase.slice(idx, idx + t.length), remainder };
    }
  }
  return undefined;
}

/**
 * 규칙 기반 변환 (MockProvider 및 AI 실패 시 대체 경로).
 * 사전에 없는 구는 원문을 그대로 유지한다.
 */
export function ruleBasedRewrite(input: RewriteInput): RewriteOutput {
  // 문장 앞머리에는 고객사명만 붙인다 (사내 프로젝트명을 붙이면 '사내 업무 업무 회의'처럼 어색해짐)
  const clientLabel = input.project?.clientName || '';
  const titleLabel = clientLabel || input.project?.name || '';
  const names = [input.project?.clientName ?? '', input.project?.name ?? '', input.project?.code ?? ''];
  const phrases = splitPhrases(input.rawText);
  const bullets: string[] = [];
  const questions: string[] = [];
  let primary: PhraseRule | undefined;
  const tagSets: TagSetKey[] = [];

  for (const original of phrases) {
    const phrase = stripNames(original, names);
    if (!phrase) continue;
    const glossary = findGlossary(phrase, input.glossary);
    const rule = PHRASE_RULES.find((r) => r.pattern.test(phrase));
    if (rule && !primary) primary = rule;
    if (rule?.tagSet && !tagSets.includes(rule.tagSet)) tagSets.push(rule.tagSet);

    if (glossary && GENERIC_REMAINDER.test(glossary.remainder.replace(/\s+/g, ''))) {
      // 회사 용어 사전 우선 (예: 패치 지원 → SW 패치 관련 기술지원 수행)
      bullets.push(withEnding(glossary.expression, glossary.remainder));
    } else if (rule) {
      bullets.push(rule.expression);
    } else if (glossary) {
      bullets.push(phrase.replace(glossary.term, glossary.expression));
    } else {
      // 사전에 없는 표현: 원문 유지 + 확인 요청
      bullets.push(phrase);
      questions.push(`‘${phrase}’ 업무 내용이 정확한지 확인해 주세요.`);
    }
  }

  if (bullets.length === 0) {
    bullets.push(input.rawText.trim() || '업무 내용 미입력');
    questions.push('업무 내용을 입력해 주세요.');
  }

  const finalBullets = dedupe(bullets).slice(0, 5);
  const summary = finalBullets[0]!;
  if (clientLabel && !finalBullets[0]!.includes(clientLabel)) {
    finalBullets[0] = `${clientLabel} ${finalBullets[0]}`;
  }

  const covered = new Set(finalBullets.map((b) => b.replace(/\s+/g, '')));
  const tags: SuggestedTag[] = [];
  for (const key of tagSets) {
    for (const t of TAG_SETS[key]) {
      if (tags.some((x) => x.label === t.label)) continue;
      if (covered.has(t.sentence.replace(/\s+/g, ''))) continue;
      tags.push(t);
    }
  }

  const category = primary?.category ?? '기타';
  const titleSuffix = primary?.titleSuffix ?? '업무';
  return {
    title: `${titleLabel ? `${titleLabel} ` : ''}${titleSuffix}`.slice(0, 80),
    category,
    subcategory: primary?.subcategory ?? '',
    summary: summary.replace(/^SW /, '소프트웨어 '),
    bulletPoints: finalBullets,
    suggestedTags: tags.slice(0, 12),
    needsConfirmation: tags.length > 0 || questions.length > 0,
    confirmationQuestions: questions.slice(0, 5),
    sourceLogIds: input.workLogId ? [input.workLogId] : [],
  };
}
