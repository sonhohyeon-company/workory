import { describe, expect, it } from 'vitest';
import {
  addDays,
  dateRange,
  durationSec,
  findGaps,
  findOverlaps,
  koreanWeekday,
  localDayRange,
  toLocalDate,
  toLocalTime,
  weekStartOf,
  zonedToUtc,
} from './time';
import { formatDuration, toManDays, toManHours, toManMonths } from './manhour';
import { composeBullets } from './tags';

describe('time (Asia/Seoul)', () => {
  it('KST 날짜/시각을 UTC 로 변환한다', () => {
    expect(zonedToUtc('2026-12-01', '09:00').toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(zonedToUtc('2026-12-01', '00:30').toISOString()).toBe('2026-11-30T15:30:00.000Z');
  });

  it('UTC → KST 날짜 귀속 (자정 경계)', () => {
    const t = new Date('2026-11-30T15:30:00.000Z');
    expect(toLocalDate(t)).toBe('2026-12-01');
    expect(toLocalTime(t)).toBe('00:30');
    expect(toLocalDate(new Date('2026-11-30T14:59:59.000Z'))).toBe('2026-11-30');
  });

  it('DST 가 있는 시간대에서도 왕복 변환이 일치한다', () => {
    const utc = zonedToUtc('2026-03-08', '10:00', 'America/New_York');
    expect(toLocalTime(utc, 'America/New_York')).toBe('10:00');
    expect(utc.toISOString()).toBe('2026-03-08T14:00:00.000Z');
  });

  it('하루 구간은 [00:00, 다음날 00:00)', () => {
    const r = localDayRange('2026-12-01');
    expect(r.start.toISOString()).toBe('2026-11-30T15:00:00.000Z');
    expect(r.end.toISOString()).toBe('2026-12-01T15:00:00.000Z');
  });

  it('주 시작은 월요일', () => {
    expect(weekStartOf('2026-12-03')).toBe('2026-11-30'); // 목 → 월
    expect(weekStartOf('2026-12-06')).toBe('2026-11-30'); // 일 → 월
    expect(weekStartOf('2026-11-30')).toBe('2026-11-30');
    expect(koreanWeekday('2026-12-03')).toBe('목');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(dateRange('2026-11-30', '2026-12-06')).toHaveLength(7);
  });

  it('경과 시간은 정수 초이며 음수는 오류', () => {
    expect(durationSec(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-01T02:30:00.900Z'))).toBe(9000);
    expect(() => durationSec(new Date('2026-12-01T01:00:00Z'), new Date('2026-12-01T00:00:00Z'))).toThrow();
  });

  it('겹침과 빈 시간을 찾는다 (맞닿은 경계는 겹침 아님)', () => {
    const d = (h: number, m = 0) => zonedToUtc('2026-12-01', `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    const logs = [
      { id: 'a', start: d(9), end: d(11) },
      { id: 'b', start: d(11), end: d(12) },
      { id: 'c', start: d(11, 30), end: d(12, 30) },
      { id: 'd', start: d(13), end: d(16) },
    ];
    expect(findOverlaps(logs)).toEqual([{ aId: 'b', bId: 'c', overlapSec: 1800 }]);
    const gaps = findGaps(logs);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]!.durationSec).toBe(1800);
  });
});

describe('manhour', () => {
  it('M/H, M/D, M/M 환산', () => {
    expect(toManHours(9000)).toBe(2.5);
    expect(toManDays(8 * 3600)).toBe(1);
    expect(toManMonths(160 * 3600)).toBe(1);
    expect(formatDuration(9000)).toBe('2시간 30분');
    expect(formatDuration(1800)).toBe('30분');
  });
});

describe('composeBullets', () => {
  const tags = [
    { label: '패치 이력 확인', sentence: '기존 패치 및 이슈 대응 이력 검토' },
    { label: '버그 대응', sentence: '소프트웨어 버그 관련 기술지원', group: 'defect', noun: '버그' },
    { label: '장애 대응', sentence: '장애 관련 기술지원', group: 'defect', noun: '장애' },
    { label: '로그 분석', sentence: '시스템 로그 분석' },
  ];
  const base = ['삼성전자 SW 패치 관련 기술지원 수행'];

  it('선택하지 않은 태그는 문장에 포함되지 않는다', () => {
    expect(composeBullets(base, tags, [])).toEqual(base);
  });

  it('같은 그룹 태그는 하나의 문장으로 합친다', () => {
    expect(composeBullets(base, tags, ['패치 이력 확인', '버그 대응', '장애 대응'])).toEqual([
      '삼성전자 SW 패치 관련 기술지원 수행',
      '기존 패치 및 이슈 대응 이력 검토',
      '소프트웨어 버그 및 장애 관련 기술지원',
    ]);
  });

  it('그룹 태그가 하나만 선택되면 해당 문장을 사용한다', () => {
    expect(composeBullets(base, tags, ['장애 대응'])).toEqual([...base, '장애 관련 기술지원']);
  });

  it('존재하지 않는 태그 라벨은 무시한다', () => {
    expect(composeBullets(base, tags, ['고객 요청 처리 완료'])).toEqual(base);
  });
});
