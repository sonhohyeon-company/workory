import { formatHm, koreanWeekday, toLocalTime } from '@workory/shared';

export function fmtTime(iso: string | null | undefined, tz: string) {
  return iso ? toLocalTime(new Date(iso), tz) : '--:--';
}

export function fmtDateKo(date: string) {
  const [, m, d] = date.split('-');
  return `${Number(m)}월 ${Number(d)}일 (${koreanWeekday(date)})`;
}

export function fmtHours(sec: number) {
  return `${(sec / 3600).toFixed(1)}h`;
}

export function fmtClock(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function fmtDateTime(iso: string | null | undefined, tz: string) {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: tz,
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

export { formatHm };
