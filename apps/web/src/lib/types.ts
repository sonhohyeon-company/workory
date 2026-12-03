import type {
  DailySnapshot,
  OrgRole,
  RewriteOutput,
  SuggestedTag,
  TeamRole,
} from '@workory/shared';

export interface Me {
  user: { id: string; email: string; name: string; timezone: string | null };
  organizations: Array<{
    id: string;
    name: string;
    slug: string;
    timezone: string;
    role: OrgRole;
    teams: Array<{ id: string; name: string; role: TeamRole }>;
  }>;
}

export interface OrgDetail {
  organization: {
    id: string;
    name: string;
    timezone: string;
    hoursPerManDay: number;
    daysPerManMonth: number;
    allowOverlap: boolean;
    externalAiEnabled: boolean;
    monthlyAiLimit: number;
  };
  myRole: OrgRole;
  myTeamIds: string[];
  managedTeamIds: string[];
  teams: Array<{ id: string; name: string; department: string | null; memberCount: number }>;
}

export interface ProjectRef {
  id: string;
  name: string;
  code: string;
  clientName: string | null;
}

export interface Project extends ProjectRef {
  status: string;
  teamId: string | null;
  team: { id: string; name: string } | null;
  plannedMinutes: number | null;
  startDate: string | null;
  endDate: string | null;
  description: string | null;
  aliases: string[];
}

export interface WorkLog {
  id: string;
  kind: 'WORK' | 'BREAK';
  source: string;
  projectId: string | null;
  project: ProjectRef | null;
  startedAt: string;
  endedAt: string | null;
  durationSec: number | null;
  localDate: string;
  rawText: string;
  category: string | null;
  result: string | null;
  issue: string | null;
  resolution: string | null;
  reportTitle: string | null;
  reportBullets: string[];
  selectedTags: string[];
  reportEdited: boolean;
  reportConfirmedAt: string | null;
  running: boolean;
  elapsedSec: number;
}

export interface DaySummary {
  date: string;
  logs: WorkLog[];
  totalWorkSec: number;
  totalBreakSec: number;
  byProject: Array<{ projectId: string | null; name: string; sec: number }>;
  overlaps: Array<{ aId: string; bId: string; overlapSec: number }>;
  gaps: Array<{ start: string; end: string; durationSec: number }>;
  unconfirmedLogIds: string[];
  missingProjectLogIds: string[];
  running: WorkLog | null;
  report: {
    id: string;
    status: string;
    currentVersion: number;
    decisionComment: string | null;
    submittedAt: string | null;
    decidedAt: string | null;
  } | null;
  locked: boolean;
}

export interface RewriteResult {
  generationId: string;
  output: RewriteOutput & { suggestedTags: SuggestedTag[] };
  meta: {
    provider: string;
    model: string;
    cached: boolean;
    fallback: boolean;
    errorCode?: string | null;
    removedByGuard?: number;
    policy: string | null;
  };
}

export interface ParsedItem {
  startTime: string | null;
  endTime: string | null;
  timeConfidence: 'explicit' | 'inferred' | 'missing';
  content: string;
  kind: 'WORK' | 'BREAK';
  projectId: string | null;
  projectCandidates: Array<{ id: string; name: string; score: number }>;
  questions: string[];
  needsConfirmation: boolean;
  startedAt: string | null;
  endedAt: string | null;
}

export interface Problem {
  code: string;
  message: string;
  workLogIds?: string[];
}

export interface DailyReportDetail {
  id: string;
  date: string;
  status: string;
  currentVersion: number;
  note: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  decisionComment: string | null;
  user: { id: string; name: string; email: string };
  team: { id: string; name: string };
  snapshot: DailySnapshot | null;
  versions: Array<{ version: number; createdAt: string; totalSec: number }>;
  approvals: Array<{
    id: string;
    version: number;
    action: string;
    comment: string | null;
    createdAt: string;
    actorName: string | null;
  }>;
  canDecide: boolean;
}

export interface TeamDayStatus {
  date: string;
  members: Array<{
    user: { id: string; name: string };
    teamRole: TeamRole;
    reportId: string | null;
    status: string;
    totalSec: number;
    submittedAt: string | null;
    items: Array<{
      project: string | null;
      start: string;
      end: string;
      bullets: string[];
      rawText: string;
      issue: string | null;
    }>;
  }>;
}

export interface Dashboard {
  team: { id: string; name: string };
  date: string;
  week: { start: string; end: string };
  memberCount: number;
  submittedCount: number;
  notSubmitted: Array<{ id: string; name: string }>;
  pendingApprovalCount: number;
  dayTotalSec: number;
  weekTotalSec: number;
  activeProjects: number;
  byProject: Array<{ name: string; sec: number }>;
  byMember: Array<{ userId: string; name: string; sec: number }>;
  issues: Array<{
    text: string;
    resolution: string | null;
    userName: string;
    date: string;
    project: string | null;
  }>;
  recentReports: Array<{
    id: string;
    date: string;
    status: string;
    user: { id: string; name: string };
    totalSec: number;
    submittedAt: string | null;
  }>;
  latestWeekly: { id: string; periodStart: string; status: string; currentVersion: number } | null;
  dataNote: string;
}

export interface WeeklyData {
  period: { start: string; end: string };
  team: { id: string; name: string };
  style: string;
  criteria: {
    statuses: string[];
    attribution: string;
    expectedDays: string;
    manHour: { hoursPerManDay: number; daysPerManMonth: number };
  };
  totals: {
    totalSec: number;
    manHours: number;
    manDays: number;
    prevTotalSec: number;
    diffSec: number;
  };
  narrative: { overview: string; provider: string; model: string; fallback: boolean };
  projects: Array<{
    projectId: string | null;
    name: string;
    code: string | null;
    clientName: string | null;
    totalSec: number;
    manHours: number;
    manDays: number;
    plannedMinutes: number | null;
    prevSec: number;
    members: Array<{ userId: string; name: string; sec: number }>;
    highlights: string[];
    issues: Array<{
      text: string;
      resolution: string | null;
      userName: string;
      date: string;
      workLogId: string;
    }>;
    sourceLogIds: string[];
  }>;
  members: Array<{
    userId: string;
    name: string;
    totalSec: number;
    submittedDays: number;
    projects: Array<{ name: string; sec: number }>;
  }>;
  missingReports: Array<{ userId: string; name: string; date: string }>;
  openIssues: number;
  nextWeekPlan: string[];
  nextWeekPlanNote: string;
  generatedAt: string;
}

export interface WeeklyReport {
  id: string;
  team: { id: string; name: string };
  periodStart: string;
  periodEnd: string;
  status: string;
  currentVersion: number;
  approvedAt: string | null;
  version: number;
  styleLabel: string;
  data: WeeklyData;
  versions: Array<{ version: number; createdAt: string; style: string }>;
  canManage: boolean;
}

export interface Favorite {
  id: string;
  label: string;
  rawText: string;
  projectId: string | null;
  project: ProjectRef | null;
}

export interface RecentTask {
  projectId: string | null;
  project: ProjectRef | null;
  rawText: string;
  count: number;
}
