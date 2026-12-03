/**
 * 시간 유틸리티.
 * 규칙: DB 에는 UTC 타임스탬프를 저장하고, 표시·일자 귀속은 조직 시간대(기본 Asia/Seoul)를 사용한다.
 * 경과 시간은 저장하지 않고 시작/종료 시각으로부터 서버에서 정수 초로 계산한다.
 */
export const DEFAULT_TIMEZONE = 'Asia/Seoul';
export const KOREAN_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const formatterCache = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatterCache.set(timeZone, f);
  }
  return f;
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function zonedParts(instant: Date, timeZone: string): ZonedParts {
  const out: Record<string, number> = {};
  for (const p of formatter(timeZone).formatToParts(instant)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return {
    year: out.year ?? 0,
    month: out.month ?? 1,
    day: out.day ?? 1,
    hour: (out.hour ?? 0) % 24,
    minute: out.minute ?? 0,
    second: out.second ?? 0,
  };
}

const pad = (n: number, len = 2) => String(n).padStart(len, '0');

export function isValidDateString(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidTimeString(value: string): boolean {
  return TIME_RE.test(value);
}

/** 해당 시각의 시간대 오프셋(분). KST = +540 */
export function tzOffsetMinutes(instant: Date, timeZone: string): number {
  const p = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const truncated = instant.getTime() - instant.getUTCMilliseconds();
  return Math.round((asUtc - truncated) / 60000);
}

/** UTC 시각 → 조직 시간대의 날짜 'YYYY-MM-DD' */
export function toLocalDate(instant: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  const p = zonedParts(instant, timeZone);
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;
}

/** UTC 시각 → 조직 시간대의 'HH:mm' */
export function toLocalTime(instant: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  const p = zonedParts(instant, timeZone);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** 조직 시간대의 날짜 + 'HH:mm' → UTC Date */
export function zonedToUtc(date: string, time: string, timeZone: string = DEFAULT_TIMEZONE): Date {
  if (!isValidDateString(date)) throw new RangeError(`잘못된 날짜: ${date}`);
  if (!isValidTimeString(time)) throw new RangeError(`잘못된 시각: ${time}`);
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const naive = Date.UTC(y, m - 1, d, hh, mm);
  // 오프셋을 두 번 보정하여 DST 경계에서도 안정적으로 수렴
  let guess = naive - tzOffsetMinutes(new Date(naive), timeZone) * 60000;
  guess = naive - tzOffsetMinutes(new Date(guess), timeZone) * 60000;
  return new Date(guess);
}

export function addDays(date: string, days: number): string {
  if (!isValidDateString(date)) throw new RangeError(`잘못된 날짜: ${date}`);
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${pad(dt.getUTCFullYear(), 4)}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** 0=일 … 6=토 */
export function dayOfWeek(date: string): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function koreanWeekday(date: string): string {
  return KOREAN_WEEKDAYS[dayOfWeek(date)] ?? '';
}

/** 해당 날짜가 속한 주의 월요일 (주 단위 = 월~일) */
export function weekStartOf(date: string): string {
  const dow = dayOfWeek(date);
  return addDays(date, dow === 0 ? -6 : 1 - dow);
}

/** [start, endExclusive) 날짜 목록 */
export function dateRange(start: string, endInclusive: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= endInclusive; d = addDays(d, 1)) out.push(d);
  return out;
}

/** 조직 시간대 기준 하루의 UTC 구간 [start, end) */
export function localDayRange(date: string, timeZone: string = DEFAULT_TIMEZONE) {
  return { start: zonedToUtc(date, '00:00', timeZone), end: zonedToUtc(addDays(date, 1), '00:00', timeZone) };
}

/** 정수 초 단위 경과 시간. 음수 구간은 오류. */
export function durationSec(start: Date, end: Date): number {
  const ms = end.getTime() - start.getTime();
  if (ms < 0) throw new RangeError('종료 시각이 시작 시각보다 빠릅니다.');
  return Math.floor(ms / 1000);
}

export interface TimeInterval {
  id: string;
  start: Date;
  end: Date;
}

export interface Overlap {
  aId: string;
  bId: string;
  overlapSec: number;
}

/** 겹치는 구간 쌍 검출 (경계가 맞닿는 경우는 겹침 아님) */
export function findOverlaps(intervals: TimeInterval[]): Overlap[] {
  const sorted = [...intervals].sort((a, b) => a.start.getTime() - b.start.getTime());
  const result: Overlap[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]!;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]!;
      if (b.start.getTime() >= a.end.getTime()) break;
      const overlapEnd = Math.min(a.end.getTime(), b.end.getTime());
      const sec = Math.floor((overlapEnd - b.start.getTime()) / 1000);
      if (sec > 0) result.push({ aId: a.id, bId: b.id, overlapSec: sec });
    }
  }
  return result;
}

export interface Gap {
  start: Date;
  end: Date;
  durationSec: number;
}

/** 첫 구간 시작~마지막 구간 종료 사이의 빈 시간 (minGapSec 이상만) */
export function findGaps(intervals: TimeInterval[], minGapSec = 15 * 60): Gap[] {
  const sorted = [...intervals].sort((a, b) => a.start.getTime() - b.start.getTime());
  const gaps: Gap[] = [];
  let cursor: number | null = null;
  for (const it of sorted) {
    if (cursor !== null && it.start.getTime() > cursor) {
      const sec = Math.floor((it.start.getTime() - cursor) / 1000);
      if (sec >= minGapSec) gaps.push({ start: new Date(cursor), end: it.start, durationSec: sec });
    }
    cursor = cursor === null ? it.end.getTime() : Math.max(cursor, it.end.getTime());
  }
  return gaps;
}
