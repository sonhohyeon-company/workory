/** Prisma enum 과 동일한 값. 클라이언트/서버 공통 사용. */
export const ORG_ROLES = ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const TEAM_ROLES = ['MANAGER', 'MEMBER'] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

export const PROJECT_STATUSES = ['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const WORK_LOG_KINDS = ['WORK', 'BREAK'] as const;
export type WorkLogKind = (typeof WORK_LOG_KINDS)[number];

export const WORK_LOG_SOURCES = ['TIMER', 'MANUAL', 'NATURAL_LANGUAGE', 'COPY'] as const;
export type WorkLogSource = (typeof WORK_LOG_SOURCES)[number];

export const DAILY_REPORT_STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'] as const;
export type DailyReportStatus = (typeof DAILY_REPORT_STATUSES)[number];

export const WEEKLY_REPORT_STATUSES = ['DRAFT', 'APPROVED'] as const;
export type WeeklyReportStatus = (typeof WEEKLY_REPORT_STATUSES)[number];

export const REPORT_STYLES = ['CONCISE', 'TECHNICAL', 'DETAILED', 'EXECUTIVE', 'CLIENT', 'BULLET'] as const;
export type ReportStyle = (typeof REPORT_STYLES)[number];

export const REPORT_STYLE_LABELS: Record<ReportStyle, string> = {
  CONCISE: '간결형',
  TECHNICAL: '기술형',
  DETAILED: '상세형',
  EXECUTIVE: '임원형',
  CLIENT: '고객사 제출형',
  BULLET: '개조식',
};

export const ORG_ROLE_LABELS: Record<OrgRole, string> = {
  OWNER: '조직 소유자',
  ADMIN: '조직 관리자',
  MEMBER: '구성원',
  VIEWER: '열람자',
};

export const TEAM_ROLE_LABELS: Record<TeamRole, string> = { MANAGER: '팀장', MEMBER: '팀원' };

export const DAILY_REPORT_STATUS_LABELS: Record<DailyReportStatus, string> = {
  DRAFT: '작성 중',
  SUBMITTED: '제출됨',
  APPROVED: '승인',
  REJECTED: '반려',
};

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  PLANNED: '예정',
  ACTIVE: '진행',
  ON_HOLD: '보류',
  COMPLETED: '완료',
  ARCHIVED: '보관',
};
