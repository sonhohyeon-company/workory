import { describe, expect, it } from 'vitest';
import { ScriptedProvider } from '../providers/mock';
import { generateWeeklyNarrative, type WeeklyInput } from './narrative';

const input: WeeklyInput = {
  teamName: '기술지원팀',
  periodLabel: '2026-11-30 ~ 2026-12-06',
  totalSec: 10 * 3600,
  projects: [
    {
      projectId: 'p1',
      projectName: '삼성전자 MES 유지보수',
      clientName: '삼성전자',
      totalSec: 10 * 3600,
      confirmedBullets: [
        { text: '삼성전자 SW 패치 관련 기술지원 수행', count: 3 },
        { text: '기존 패치 및 이슈 대응 이력 검토', count: 1 },
      ],
      issues: [],
    },
  ],
};

describe('주간 서술', () => {
  it('확인된 문장에 없는 성과·수치는 제거하고, 누락 프로젝트를 보충한다', async () => {
    const provider = new ScriptedProvider([
      {
        overview: '전 프로젝트 100% 완료 달성',
        projects: [
          { projectId: 'p1', highlights: ['SW 패치 관련 기술지원 수행', '신규 고객 5곳 확보'] },
          { projectId: 'unknown', highlights: ['가짜'] },
        ],
      },
    ]);
    const r = await generateWeeklyNarrative(provider, input);
    expect(r.narrative.projects).toEqual([{ projectId: 'p1', highlights: ['SW 패치 관련 기술지원 수행'] }]);
    expect(r.narrative.overview).not.toContain('100%');
  });
});
