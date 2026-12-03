/** 일일보고 스냅샷 (제출 시점의 불변 데이터). API 와 seed 가 같은 함수를 사용한다. */
import { koreanWeekday, toLocalTime } from './time';

export interface SnapshotSourceLog {
  id: string;
  kind: 'WORK' | 'BREAK';
  startedAt: Date;
  endedAt: Date;
  durationSec: number;
  rawText: string;
  category: string | null;
  result: string | null;
  issue: string | null;
  resolution: string | null;
  reportTitle: string | null;
  reportBullets: string[];
  selectedTags: string[];
  reportConfirmedAt: Date | null;
  project: { id: string; name: string; code: string; clientName: string | null } | null;
}

export interface DailySnapshotItem {
  workLogId: string;
  kind: 'WORK' | 'BREAK';
  start: string;
  end: string;
  startedAt: string;
  endedAt: string;
  durationSec: number;
  project: { id: string; name: string; code: string; clientName: string | null } | null;
  rawText: string;
  title: string | null;
  bullets: string[];
  confirmed: boolean;
  category: string | null;
  result: string | null;
  issue: string | null;
  resolution: string | null;
}

export interface DailySnapshot {
  date: string;
  weekday: string;
  user: { id: string; name: string };
  team: { id: string; name: string };
  items: DailySnapshotItem[];
  totalWorkSec: number;
  totalBreakSec: number;
  byProject: Array<{ projectId: string | null; name: string; sec: number }>;
  note: string | null;
}

export function buildDailySnapshot(params: {
  date: string;
  timezone: string;
  user: { id: string; name: string };
  team: { id: string; name: string };
  logs: SnapshotSourceLog[];
  note?: string | null;
}): DailySnapshot {
  const sorted = [...params.logs].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  const items: DailySnapshotItem[] = sorted.map((l) => ({
    workLogId: l.id,
    kind: l.kind,
    start: toLocalTime(l.startedAt, params.timezone),
    end: toLocalTime(l.endedAt, params.timezone),
    startedAt: l.startedAt.toISOString(),
    endedAt: l.endedAt.toISOString(),
    durationSec: l.durationSec,
    project: l.project,
    rawText: l.rawText,
    title: l.reportTitle,
    bullets: l.reportBullets.length ? l.reportBullets : l.rawText ? [l.rawText] : [],
    confirmed: l.reportConfirmedAt !== null,
    category: l.category,
    result: l.result,
    issue: l.issue,
    resolution: l.resolution,
  }));
  const byProjectMap = new Map<string, { projectId: string | null; name: string; sec: number }>();
  let totalWorkSec = 0;
  let totalBreakSec = 0;
  for (const it of items) {
    if (it.kind === 'BREAK') {
      totalBreakSec += it.durationSec;
      continue;
    }
    totalWorkSec += it.durationSec;
    const key = it.project?.id ?? 'none';
    const entry = byProjectMap.get(key) ?? { projectId: it.project?.id ?? null, name: it.project?.name ?? '프로젝트 미지정', sec: 0 };
    entry.sec += it.durationSec;
    byProjectMap.set(key, entry);
  }
  return {
    date: params.date,
    weekday: koreanWeekday(params.date),
    user: params.user,
    team: params.team,
    items,
    totalWorkSec,
    totalBreakSec,
    byProject: [...byProjectMap.values()].sort((a, b) => b.sec - a.sec),
    note: params.note ?? null,
  };
}
