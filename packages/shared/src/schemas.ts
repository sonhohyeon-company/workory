/**
 * API 계약(요청 본문) Zod 스키마. 웹·모바일·API 가 공유한다.
 * 서버는 이 스키마로 다시 검증하며 클라이언트 값을 신뢰하지 않는다.
 */
import { z } from 'zod';
import {
  DAILY_REPORT_STATUSES,
  ORG_ROLES,
  PROJECT_STATUSES,
  REPORT_STYLES,
  TEAM_ROLES,
  WORK_LOG_KINDS,
} from './enums';
import { isValidDateString } from './time';

export const dateString = z
  .string()
  .refine(isValidDateString, { message: 'YYYY-MM-DD 형식의 날짜여야 합니다.' });
export const timeString = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:mm 형식이어야 합니다.');
export const isoDateTime = z.iso.datetime({ offset: true });
export const id = z.string().uuid();

const text = (max: number) => z.string().trim().max(max);

// ── 인증 ───────────────────────────────────────────────
export const signupSchema = z.object({
  email: z.email().max(254).transform((v) => v.toLowerCase()),
  password: z.string().min(8, '비밀번호는 8자 이상이어야 합니다.').max(128),
  name: text(50).min(1),
  organizationName: text(100).min(1).optional(),
  invitationToken: z.string().max(200).optional(),
});
export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({
  email: z.email().max(254).transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

// ── 조직/팀/초대 ───────────────────────────────────────
export const createOrganizationSchema = z.object({ name: text(100).min(1) });

export const createTeamSchema = z.object({
  name: text(100).min(1),
  departmentName: text(100).min(1).optional(),
});

export const addTeamMemberSchema = z.object({
  userId: id,
  role: z.enum(TEAM_ROLES).default('MEMBER'),
});

export const createInvitationSchema = z.object({
  email: z.email().max(254).transform((v) => v.toLowerCase()),
  role: z.enum(ORG_ROLES).exclude(['OWNER']).default('MEMBER'),
  teamId: id.optional(),
  teamRole: z.enum(TEAM_ROLES).default('MEMBER'),
});
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;

export const acceptInvitationSchema = z.object({ token: z.string().min(10).max(200) });

// ── 프로젝트 ───────────────────────────────────────────
export const createProjectSchema = z.object({
  name: text(100).min(1),
  code: text(40)
    .min(1)
    .regex(/^[A-Za-z0-9_-]+$/, '코드는 영문/숫자/-/_ 만 사용할 수 있습니다.'),
  clientName: text(100).optional(),
  teamId: id.optional(),
  status: z.enum(PROJECT_STATUSES).default('ACTIVE'),
  plannedHours: z.number().int().min(0).max(1_000_000).optional(),
  startDate: dateString.optional(),
  endDate: dateString.optional(),
  description: text(2000).optional(),
  aliases: z.array(text(50).min(1)).max(20).default([]),
});
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export const updateProjectSchema = createProjectSchema.partial();

// ── 업무 기록 ──────────────────────────────────────────
const workLogFields = {
  projectId: id.nullable().optional(),
  kind: z.enum(WORK_LOG_KINDS).default('WORK'),
  rawText: text(2000).default(''),
  category: text(50).optional(),
  result: text(2000).optional(),
  issue: text(2000).optional(),
  resolution: text(2000).optional(),
  link: z.url().max(2000).optional(),
};

export const createWorkLogSchema = z
  .object({
    ...workLogFields,
    startedAt: isoDateTime,
    endedAt: isoDateTime,
  })
  .refine((v) => new Date(v.endedAt) > new Date(v.startedAt), {
    message: '종료 시각은 시작 시각 이후여야 합니다.',
    path: ['endedAt'],
  });
export type CreateWorkLogInput = z.infer<typeof createWorkLogSchema>;

export const updateWorkLogSchema = z.object({
  projectId: id.nullable().optional(),
  kind: z.enum(WORK_LOG_KINDS).optional(),
  rawText: text(2000).optional(),
  category: text(50).nullable().optional(),
  result: text(2000).nullable().optional(),
  issue: text(2000).nullable().optional(),
  resolution: text(2000).nullable().optional(),
  startedAt: isoDateTime.optional(),
  endedAt: isoDateTime.optional(),
});
export type UpdateWorkLogInput = z.infer<typeof updateWorkLogSchema>;

export const bulkCreateWorkLogsSchema = z.object({
  items: z.array(createWorkLogSchema).min(1).max(30),
});

export const timerStartSchema = z.object({
  projectId: id.nullable().optional(),
  kind: z.enum(WORK_LOG_KINDS).default('WORK'),
  rawText: text(2000).default(''),
});
export type TimerStartInput = z.infer<typeof timerStartSchema>;

export const timerStopSchema = z.object({ rawText: text(2000).optional() });

export const copyDaySchema = z.object({ fromDate: dateString, toDate: dateString });

export const favoriteSchema = z.object({
  projectId: id.nullable().optional(),
  label: text(60).min(1),
  rawText: text(500).default(''),
});

export const parseNaturalSchema = z.object({
  text: text(2000).min(1),
  date: dateString,
});

// ── AI 보고 문장 ───────────────────────────────────────
export const rewriteRequestSchema = z.object({
  style: z.enum(REPORT_STYLES).default('CONCISE'),
});

export const confirmReportTextSchema = z.object({
  generationId: id.nullable().optional(),
  selectedTags: z.array(text(60).min(1)).max(20).default([]),
  bullets: z.array(text(300).min(1)).min(1).max(12),
});
export type ConfirmReportTextInput = z.infer<typeof confirmReportTextSchema>;

// ── 보고서 ─────────────────────────────────────────────
export const submitDailyReportSchema = z.object({
  date: dateString,
  teamId: id.optional(),
  note: text(2000).optional(),
});
export const approveReportSchema = z.object({ comment: text(1000).optional() });
export const rejectReportSchema = z.object({ reason: text(1000).min(1, '반려 사유를 입력하세요.') });

export const teamReportQuerySchema = z.object({
  date: dateString.optional(),
  from: dateString.optional(),
  to: dateString.optional(),
  status: z.enum(DAILY_REPORT_STATUSES).optional(),
  userId: id.optional(),
});

export const generateWeeklySchema = z.object({
  teamId: id,
  weekStart: dateString,
  style: z.enum(REPORT_STYLES).default('CONCISE'),
  includeSubmitted: z.boolean().default(true),
});
export type GenerateWeeklyInput = z.infer<typeof generateWeeklySchema>;

// ── 용어 사전 ──────────────────────────────────────────
export const glossarySchema = z.object({
  term: text(60).min(1),
  expression: text(200).min(1),
  synonyms: z.array(text(60).min(1)).max(20).default([]),
  teamId: id.nullable().optional(),
  projectId: id.nullable().optional(),
  isActive: z.boolean().default(true),
});
export type GlossaryInput = z.infer<typeof glossarySchema>;
export const updateGlossarySchema = glossarySchema.partial();
