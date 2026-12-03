import { describe, expect, it } from 'vitest';
import { parseNaturalLanguage, type ProjectRef } from './natural';

const projects: ProjectRef[] = [
  { id: 'p-sec', name: '삼성전자 MES 유지보수', code: 'SEC-MES', clientName: '삼성전자' },
  { id: 'p-sk', name: 'SK 스마트팩토리 구축', code: 'SK-SF', clientName: 'SK' },
];

describe('자연어 일괄 입력', () => {
  it('프롬프트 예시 문장을 구조화한다', () => {
    const r = parseNaturalLanguage(
      '9시부터 11시까지 삼성전자 패치 지원하고 12시까지 회의, 오후 1시부터 4시까지 SK 개발, 6시까지 테스트.',
      projects,
    );
    expect(r.items.map((i) => [i.startTime, i.endTime, i.content, i.projectId])).toEqual([
      ['09:00', '11:00', '패치 지원', 'p-sec'],
      ['11:00', '12:00', '회의', null],
      ['13:00', '16:00', '개발', 'p-sk'],
      ['16:00', '18:00', '테스트', null],
    ]);
    // 프로젝트 불명확 항목은 확인 필요
    expect(r.items[0]!.needsConfirmation).toBe(false);
    expect(r.items[1]!.needsConfirmation).toBe(true);
    expect(r.items[3]!.projectCandidates[0]!.id).toBe('p-sk');
    expect(r.items[3]!.needsConfirmation).toBe(true);
    expect(r.warnings).toContain('12:00~13:00 기록이 없습니다. (휴식 여부 확인)');
  });

  it('오전/오후가 불명확하면 확인을 요청한다', () => {
    const r = parseNaturalLanguage('3시부터 5시까지 삼성전자 로그 분석', projects);
    expect(r.items[0]!.startTime).toBe('15:00');
    expect(r.items[0]!.timeConfidence).toBe('inferred');
    expect(r.items[0]!.needsConfirmation).toBe(true);
  });

  it('종료 시각이 없으면 확정하지 않는다', () => {
    const r = parseNaturalLanguage('10시 SK 회의', projects);
    expect(r.items[0]!.endTime).toBeNull();
    expect(r.items[0]!.timeConfidence).toBe('missing');
    expect(r.items[0]!.needsConfirmation).toBe(true);
  });

  it('HH:mm, ~, 반 표기와 휴식을 인식한다', () => {
    const r = parseNaturalLanguage('9:30~11시 반 SK-SF 설계, 11시 반부터 12시 반까지 점심', projects);
    expect(r.items[0]).toMatchObject({ startTime: '09:30', endTime: '11:30', projectId: 'p-sk', kind: 'WORK' });
    expect(r.items[1]).toMatchObject({ startTime: '11:30', endTime: '12:30', kind: 'BREAK' });
  });

  it('같은 고객사의 프로젝트가 여럿이면 후보만 제시한다', () => {
    const r = parseNaturalLanguage('9시부터 10시까지 삼성전자 지원', [
      ...projects,
      { id: 'p-sec2', name: '삼성전자 ERP 연동', code: 'SEC-ERP', clientName: '삼성전자' },
    ]);
    expect(r.items[0]!.projectId).toBeNull();
    expect(r.items[0]!.projectCandidates.map((c) => c.id).sort()).toEqual(['p-sec', 'p-sec2']);
  });
});
