/**
 * Demo Engineering 시드 데이터 (가상 회사, 3개 팀, 팀원 10명, 최근 4주 업무 기록).
 * 운영 환경(NODE_ENV=production)에서는 실행을 거부한다. 기본 비밀번호 테스트 계정은 로컬/데모 전용.
 */
import path from 'node:path';
import { config } from 'dotenv';
import { hashPassword } from '@workory/auth';
import { ruleBasedRewrite } from '@workory/ai-engine';
import {
  addDays,
  buildDailySnapshot,
  composeBullets,
  dateRange,
  dayOfWeek,
  durationSec,
  toLocalDate,
  weekStartOf,
  zonedToUtc,
} from '@workory/shared';
import { createPrismaClient, type DbClient } from '../src';

config({ path: path.resolve(__dirname, '../../../.env'), quiet: true });

if (process.env.NODE_ENV === 'production') {
  console.error('운영 환경에서는 데모 시드를 실행할 수 없습니다.');
  process.exit(1);
}

const TZ = 'Asia/Seoul';
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'workory-demo-1234';

/** 결정적 의사 난수 (mulberry32) */
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20261203);
const pick = <T>(arr: T[]): T => arr[Math.floor(rand() * arr.length)]!;

const PROJECTS = [
  { code: 'SEC-MES', name: '삼성전자 MES 유지보수', clientName: '삼성전자', team: '기술지원팀', plannedHours: 1200, aliases: ['MES'] },
  { code: 'SK-SF', name: 'SK 스마트팩토리 구축', clientName: 'SK', team: '개발팀', plannedHours: 2400, aliases: ['스마트팩토리'] },
  { code: 'HB-ERP', name: '한빛물산 ERP 연동', clientName: '한빛물산', team: '개발팀', plannedHours: 800, aliases: ['ERP'] },
  { code: 'NR-NET', name: '누리텔레콤 장비 설계', clientName: '누리텔레콤', team: '설계팀', plannedHours: 600, aliases: [] },
  { code: 'INTERNAL', name: '사내 업무', clientName: null, team: null, plannedHours: null, aliases: ['사내'] },
] as const;

const TEAMS = [
  {
    name: '기술지원팀',
    department: '기술본부',
    manager: { email: 'support.lead@demo.workory.dev', name: '김지원' },
    members: [
      { email: 'sujin.lee@demo.workory.dev', name: '이수진' },
      { email: 'minho.park@demo.workory.dev', name: '박민호' },
      { email: 'yuna.choi@demo.workory.dev', name: '최유나' },
    ],
    projects: ['SEC-MES', 'SEC-MES', 'HB-ERP'],
    tasks: ['패치 지원', '로그 확인', '고객 전화 대응', '히스토리 확인', '장애 대응', '셋업'],
  },
  {
    name: '개발팀',
    department: '기술본부',
    manager: { email: 'dev.lead@demo.workory.dev', name: '정도현' },
    members: [
      { email: 'doyun.han@demo.workory.dev', name: '한도윤' },
      { email: 'serin.oh@demo.workory.dev', name: '오세린' },
      { email: 'jaehyuk.yoon@demo.workory.dev', name: '윤재혁' },
    ],
    projects: ['SK-SF', 'SK-SF', 'HB-ERP'],
    tasks: ['개발', '버그 수정', '코드 정리', '리팩토링', '테스트'],
  },
  {
    name: '설계팀',
    department: '설계본부',
    manager: { email: 'design.lead@demo.workory.dev', name: '강서연' },
    members: [{ email: 'haneul.seo@demo.workory.dev', name: '서하늘' }],
    projects: ['NR-NET', 'SK-SF'],
    tasks: ['설계', '문서 작성', '장비 테스트'],
  },
];

const GLOSSARY = [
  { term: '패치', expression: 'SW 패치 관련 기술지원', synonyms: [] },
  { term: '히스토리', expression: '기존 이슈 및 대응 이력', synonyms: [] },
  { term: 'CS', expression: '고객사 기술지원', synonyms: [] },
  { term: '셋업', expression: '초기 환경 구성', synonyms: ['세팅'] },
  { term: '리팩토링', expression: '소스코드 구조 개선', synonyms: ['리팩터링'] },
];

const ISSUES = ['고객사 서버 재기동 일정 협의 필요', '테스트 장비 반입 지연', '요구사항 변경 여부 확인 중'];

async function resetDemo(db: DbClient) {
  const org = await db.organization.findUnique({ where: { slug: 'demo-engineering' } });
  if (org) await db.organization.delete({ where: { id: org.id } });
  await db.user.deleteMany({ where: { email: { endsWith: '@demo.workory.dev' } } });
}

async function main() {
  const db = createPrismaClient();
  await resetDemo(db);
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  const owner = await db.user.create({ data: { email: 'owner@demo.workory.dev', name: '대표 관리자', passwordHash } });
  const org = await db.organization.create({
    data: {
      name: 'Demo Engineering',
      slug: 'demo-engineering',
      timezone: TZ,
      members: { create: { userId: owner.id, role: 'OWNER' } },
    },
  });

  const projectByCode = new Map<string, { id: string; name: string; code: string; clientName: string | null }>();
  const teamsCreated: Array<{ id: string; name: string; def: (typeof TEAMS)[number]; users: Array<{ id: string; name: string; manager: boolean }> }> = [];

  for (const t of TEAMS) {
    const dept = await db.department.upsert({
      where: { organizationId_name: { organizationId: org.id, name: t.department } },
      update: {},
      create: { organizationId: org.id, name: t.department },
    });
    const team = await db.team.create({ data: { organizationId: org.id, name: t.name, departmentId: dept.id } });
    const users: Array<{ id: string; name: string; manager: boolean }> = [];
    for (const [i, m] of [t.manager, ...t.members].entries()) {
      const user = await db.user.create({ data: { email: m.email, name: m.name, passwordHash } });
      await db.organizationMember.create({ data: { organizationId: org.id, userId: user.id, role: i === 0 ? 'ADMIN' : 'MEMBER' } });
      await db.teamMember.create({ data: { organizationId: org.id, teamId: team.id, userId: user.id, role: i === 0 ? 'MANAGER' : 'MEMBER' } });
      users.push({ id: user.id, name: user.name, manager: i === 0 });
    }
    teamsCreated.push({ id: team.id, name: team.name, def: t, users });
  }

  for (const p of PROJECTS) {
    const team = teamsCreated.find((t) => t.name === p.team);
    const created = await db.project.create({
      data: {
        organizationId: org.id,
        code: p.code,
        name: p.name,
        clientName: p.clientName,
        teamId: team?.id ?? null,
        plannedMinutes: p.plannedHours ? p.plannedHours * 60 : null,
        aliases: [...p.aliases],
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-03-31'),
      },
    });
    projectByCode.set(p.code, { id: created.id, name: created.name, code: created.code, clientName: created.clientName });
  }

  for (const g of GLOSSARY) {
    await db.glossary.create({ data: { organizationId: org.id, ...g, createdById: owner.id, updatedById: owner.id } });
  }

  // 최근 4주 (오늘 제외) 평일
  const today = toLocalDate(new Date(), TZ);
  const from = addDays(weekStartOf(today), -28);
  const days = dateRange(from, addDays(today, -1)).filter((d) => dayOfWeek(d) >= 1 && dayOfWeek(d) <= 5);
  const lastWeekStart = addDays(weekStartOf(today), -7);
  let logCount = 0;
  let reportCount = 0;
  let rejectedOnce = false;

  for (const team of teamsCreated) {
    for (const user of team.users) {
      for (const date of days) {
        const recent = date >= lastWeekStart;
        // 일부 날짜는 미제출 (누락 표시 검증용)
        const missing = rand() < (recent ? 0.12 : 0.04);
        if (missing && rand() < 0.5) continue; // 기록 자체가 없는 날

        const blocks: Array<{ start: string; end: string; kind: 'WORK' | 'BREAK'; code: string | null; task: string }> = [];
        const am = rand() < 0.5 ? ['09:00', '12:00'] : ['09:00', pick(['10:00', '10:30', '11:00']), '12:00'];
        for (let i = 0; i < am.length - 1; i++) {
          blocks.push({ start: am[i]!, end: am[i + 1]!, kind: 'WORK', code: pick([...team.def.projects]), task: pick(team.def.tasks) });
        }
        blocks.push({ start: '12:00', end: '13:00', kind: 'BREAK', code: null, task: '점심' });
        const pm = ['13:00', pick(['14:00', '14:30', '15:00']), pick(['16:00', '16:30', '17:00']), '18:00'];
        for (let i = 0; i < pm.length - 1; i++) {
          const meeting = rand() < 0.15;
          blocks.push({
            start: pm[i]!,
            end: pm[i + 1]!,
            kind: 'WORK',
            code: meeting ? 'INTERNAL' : pick([...team.def.projects]),
            task: meeting ? '회의' : pick(team.def.tasks),
          });
        }

        const logs = [];
        for (const b of blocks) {
          const startedAt = zonedToUtc(date, b.start, TZ);
          const endedAt = zonedToUtc(date, b.end, TZ);
          const project = b.code ? projectByCode.get(b.code)! : null;
          let reportTitle: string | null = null;
          let reportBullets: string[] = [];
          let selectedTags: string[] = [];
          if (b.kind === 'WORK') {
            const out = ruleBasedRewrite({ rawText: b.task, project, glossary: GLOSSARY, style: 'CONCISE' });
            selectedTags = out.suggestedTags.filter(() => rand() < 0.25).slice(0, 2).map((t) => t.label);
            reportBullets = composeBullets(out.bulletPoints, out.suggestedTags, selectedTags);
            reportTitle = out.title;
          }
          const issue = b.kind === 'WORK' && rand() < 0.05 ? pick(ISSUES) : null;
          const log = await db.workLog.create({
            data: {
              organizationId: org.id,
              userId: user.id,
              projectId: project?.id ?? null,
              kind: b.kind,
              source: rand() < 0.6 ? 'TIMER' : 'MANUAL',
              startedAt,
              endedAt,
              durationSec: durationSec(startedAt, endedAt),
              localDate: new Date(date),
              rawText: b.task,
              issue,
              reportTitle,
              reportBullets,
              selectedTags,
              reportConfirmedAt: b.kind === 'WORK' ? endedAt : null,
            },
            include: { project: true },
          });
          logs.push(log);
          logCount++;
        }

        if (missing) continue; // 기록은 있으나 보고 미제출
        let status: 'SUBMITTED' | 'APPROVED' | 'REJECTED' = 'APPROVED';
        if (recent && !user.manager) {
          const r = rand();
          status = r < 0.35 ? 'SUBMITTED' : 'APPROVED';
          if (!rejectedOnce && team.name === '개발팀') {
            status = 'REJECTED';
            rejectedOnce = true;
          }
        }
        const snapshot = buildDailySnapshot({
          date,
          timezone: TZ,
          user: { id: user.id, name: user.name },
          team: { id: team.id, name: team.name },
          logs: logs.map((l) => ({
            ...l,
            endedAt: l.endedAt!,
            durationSec: l.durationSec!,
            project: l.project ? { id: l.project.id, name: l.project.name, code: l.project.code, clientName: l.project.clientName } : null,
          })),
        });
        const manager = team.users.find((u) => u.manager)!;
        const submittedAt = zonedToUtc(date, '18:05', TZ);
        const decidedAt = status === 'SUBMITTED' ? null : zonedToUtc(addDays(date, 1), '09:30', TZ);
        await db.dailyReport.create({
          data: {
            organizationId: org.id,
            userId: user.id,
            teamId: team.id,
            reportDate: new Date(date),
            status,
            currentVersion: 1,
            submittedAt,
            decidedAt,
            decidedById: decidedAt ? manager.id : null,
            decisionComment: status === 'REJECTED' ? '오후 업무 내용을 구체적으로 보완해 주세요.' : null,
            versions: {
              create: {
                version: 1,
                snapshot: snapshot as object,
                totalSec: snapshot.totalWorkSec,
                submittedById: user.id,
              },
            },
            approvals: decidedAt
              ? {
                  create: {
                    version: 1,
                    action: status === 'REJECTED' ? 'REJECT' : 'APPROVE',
                    comment: status === 'REJECTED' ? '오후 업무 내용을 구체적으로 보완해 주세요.' : null,
                    actorId: manager.id,
                    createdAt: decidedAt,
                  },
                }
              : undefined,
          },
        });
        reportCount++;
      }
    }
  }

  console.log(`✔ Demo Engineering 시드 완료: 사용자 11명, 프로젝트 ${PROJECTS.length}개, 업무 기록 ${logCount}건, 일일보고 ${reportCount}건`);
  console.log(`  로그인: owner@demo.workory.dev / support.lead@demo.workory.dev / sujin.lee@demo.workory.dev (비밀번호: SEED_DEMO_PASSWORD 또는 기본 데모 비밀번호)`);
  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
