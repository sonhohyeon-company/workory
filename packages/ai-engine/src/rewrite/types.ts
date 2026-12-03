import type { ReportStyle } from '@workory/shared';

export interface GlossaryEntry {
  term: string;
  expression: string;
  synonyms: string[];
}

export interface RewriteInput {
  workLogId?: string;
  rawText: string;
  project?: { name: string; code?: string | null; clientName?: string | null } | null;
  /** 서버에서 계산한 시간 정보 (문장에 넣지 않음, 맥락 제공용) */
  durationMinutes?: number;
  glossary: GlossaryEntry[];
  /** 팀장이 승인한 표현 예시 (문체 참고용, 사실 근거 아님) */
  styleExamples?: Array<{ input: string; output: string }>;
  style: ReportStyle;
}
