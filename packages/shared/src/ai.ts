/** AI 엔진 입출력 스키마 (구조 검증용). 구조 검증만으로 사실성을 보장하지 않는다. */
import { z } from 'zod';

export const suggestedTagSchema = z.object({
  label: z.string().min(1).max(40),
  sentence: z.string().min(1).max(120),
  group: z.string().max(30).optional(),
  noun: z.string().max(30).optional(),
});

export const rewriteOutputSchema = z.object({
  title: z.string().min(1).max(80),
  category: z.string().min(1).max(30),
  subcategory: z.string().max(40).default(''),
  summary: z.string().min(1).max(200),
  bulletPoints: z.array(z.string().min(1).max(200)).min(1).max(5),
  suggestedTags: z.array(suggestedTagSchema).max(12).default([]),
  needsConfirmation: z.boolean(),
  confirmationQuestions: z.array(z.string().max(200)).max(5).default([]),
  sourceLogIds: z.array(z.string()).default([]),
});
export type RewriteOutput = z.infer<typeof rewriteOutputSchema>;

export const parsedItemSchema = z.object({
  startTime: z.string().nullable(),
  endTime: z.string().nullable(),
  timeConfidence: z.enum(['explicit', 'inferred', 'missing']),
  content: z.string(),
  kind: z.enum(['WORK', 'BREAK']),
  projectId: z.string().nullable(),
  projectCandidates: z.array(z.object({ id: z.string(), name: z.string(), score: z.number() })),
  questions: z.array(z.string()),
  needsConfirmation: z.boolean(),
});
export type ParsedItem = z.infer<typeof parsedItemSchema>;

export const parseOutputSchema = z.object({
  items: z.array(parsedItemSchema),
  warnings: z.array(z.string()),
});
export type ParseOutput = z.infer<typeof parseOutputSchema>;

export const weeklyNarrativeSchema = z.object({
  overview: z.string().max(600),
  projects: z.array(
    z.object({
      projectId: z.string(),
      highlights: z.array(z.string().max(200)).max(8),
    }),
  ),
});
export type WeeklyNarrative = z.infer<typeof weeklyNarrativeSchema>;
