import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { at, createProject, createTestApp, inviteMember, lastWeek, resetDb, signupOwner, type Actor } from './helpers';

let app: INestApplication;
let a: Actor; // 회사 A 소유자
let b: Actor; // 회사 B 소유자
let aMember: Actor;
let aMember2: Actor;
let bProject: { id: string };
let bLogId: string;

beforeAll(async () => {
  app = await createTestApp();
  await resetDb(app);
  a = await signupOwner(app, '회사A');
  b = await signupOwner(app, '회사B');
  aMember = await inviteMember(app, a, '에이팀원');
  aMember2 = await inviteMember(app, a, '에이팀원2');
  bProject = await createProject(b, 'B-1', 'B 프로젝트', 'B고객');
  const { day } = lastWeek();
  const log = await b.post(b.org('/work-logs'), { projectId: bProject.id, rawText: '회사 B 기밀 업무', startedAt: at(day(0), '09:00'), endedAt: at(day(0), '10:00') }).expect(201);
  bLogId = log.body.id;
});

afterAll(async () => {
  await app.close();
});

describe('인증', () => {
  it('잘못된 비밀번호는 401, 존재하지 않는 계정도 같은 메시지', async () => {
    const r1 = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email: a.email, password: 'wrong-pass' }).expect(401);
    const r2 = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email: 'nobody@test.dev', password: 'wrong-pass' }).expect(401);
    expect(r1.body.error.message).toBe(r2.body.error.message);
  });

  it('토큰 없이 401, 로그아웃 후 세션 폐기', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').set('x-workory-client', 'mobile').send({ email: a.email, password: 'password-1234' }).expect(200);
    const token = login.body.accessToken;
    await request(app.getHttpServer()).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
    await request(app.getHttpServer()).post('/api/v1/auth/logout').set('Authorization', `Bearer ${token}`).expect(200);
    await request(app.getHttpServer()).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
  });

  it('쿠키 인증의 상태 변경 요청은 X-Requested-With 헤더가 없으면 거부 (CSRF)', async () => {
    const agent = request.agent(app.getHttpServer());
    const login = await agent.post('/api/v1/auth/login').send({ email: a.email, password: 'password-1234' }).expect(200);
    expect(login.body.accessToken).toBeUndefined(); // 웹은 토큰을 본문으로 받지 않음
    expect(String(login.headers['set-cookie'])).toContain('HttpOnly');
    await agent.get('/api/v1/auth/me').expect(200);
    await agent.post(`/api/v1/orgs/${a.orgId}/timer/stop`).send({}).expect(403);
    await agent.post(`/api/v1/orgs/${a.orgId}/timer/stop`).set('X-Requested-With', 'workory').send({}).expect(201);
  });

  it('가입: 회사 이름 또는 초대 코드 필수, 중복 이메일 409', async () => {
    await request(app.getHttpServer()).post('/api/v1/auth/signup').send({ email: 'x@test.dev', password: 'password-1234', name: 'x' }).expect(400);
    await request(app.getHttpServer()).post('/api/v1/auth/signup').send({ email: a.email, password: 'password-1234', name: 'x', organizationName: 'y' }).expect(409);
  });
});

describe('조직 간 데이터 격리 (회사 A → 회사 B)', () => {
  it('B 조직 경로 접근 불가 (404, 존재 노출 없음)', async () => {
    await a.get(`/api/v1/orgs/${b.orgId}`).expect(404);
    await a.get(`/api/v1/orgs/${b.orgId}/projects`).expect(404);
    await a.get(`/api/v1/orgs/${b.orgId}/work-logs`).expect(404);
    await a.post(`/api/v1/orgs/${b.orgId}/timer/start`, {}).expect(404);
    await a.get(`/api/v1/orgs/${b.orgId}/teams/${b.teamId}/dashboard`).expect(404);
  });

  it('A 조직 경로로 B 의 리소스 ID 를 넣어도 접근 불가', async () => {
    await a.get(a.org(`/work-logs/${bLogId}`)).expect(404);
    await a.patch(a.org(`/work-logs/${bLogId}`), { rawText: '변조' }).expect(404);
    await a.del(a.org(`/work-logs/${bLogId}`)).expect(404);
    await a.post(a.org(`/work-logs/${bLogId}/rewrite`), {}).expect(404);
    await a.get(a.org(`/projects/${bProject.id}`)).expect(404);
    await a.get(a.org(`/teams/${b.teamId}/dashboard`)).expect(404);
    await a.get(a.org(`/teams/${b.teamId}/daily-reports`)).expect(404);
    await a.post(a.org('/weekly-reports/generate'), { teamId: b.teamId, weekStart: lastWeek().monday }).expect(404);
  });

  it('B 의 프로젝트로 A 에 기록·타이머·즐겨찾기 생성 불가', async () => {
    const { day } = lastWeek();
    const r = await a.post(a.org('/work-logs'), { projectId: bProject.id, rawText: 'x', startedAt: at(day(1), '09:00'), endedAt: at(day(1), '10:00') }).expect(400);
    expect(r.body.error.code).toBe('PROJECT_NOT_FOUND');
    await a.post(a.org('/timer/start'), { projectId: bProject.id }).expect(400);
    await a.post(a.org('/favorites'), { projectId: bProject.id, label: 'x' }).expect(400);
  });

  it('B 의 주간보고·내보내기·일일보고 접근 불가', async () => {
    const { monday, day } = lastWeek();
    // B 가 보고서를 만든다
    const gen = await b.post(b.org(`/work-logs/${bLogId}/rewrite`), {}).expect(201);
    await b.put(b.org(`/work-logs/${bLogId}/report-text`), { generationId: gen.body.generationId, bullets: gen.body.output.bulletPoints }).expect(200);
    const daily = await b.post(b.org('/daily-reports/submit'), { date: day(0) }).expect(201);
    const weekly = await b.post(b.org('/weekly-reports/generate'), { teamId: b.teamId, weekStart: monday }).expect(201);
    await a.get(a.org(`/daily-reports/${daily.body.id}`)).expect(404);
    await a.post(a.org(`/daily-reports/${daily.body.id}/approve`), {}).expect(404);
    await a.get(a.org(`/weekly-reports/${weekly.body.id}`)).expect(404);
    await a.get(a.org(`/weekly-reports/${weekly.body.id}/export.xlsx`)).expect(404);
    // A 의 AI 생성 결과로 B 기록 확정 불가 / B 의 generation 으로 A 기록 확정 불가
    const aProject = await createProject(a, 'A-1', 'A 프로젝트');
    const aLog = await a.post(a.org('/work-logs'), { projectId: aProject.id, rawText: '패치 지원', startedAt: at(day(2), '09:00'), endedAt: at(day(2), '10:00') }).expect(201);
    const r = await a.put(a.org(`/work-logs/${aLog.body.id}/report-text`), { generationId: gen.body.generationId, bullets: ['x'] }).expect(400);
    expect(r.body.error.code).toBe('GENERATION_NOT_FOUND');
  });

  it('AI 캐시는 조직별로 분리된다', async () => {
    const { day } = lastWeek();
    const pa = await createProject(a, 'SAME', '동일 프로젝트', '고객');
    const pb = await createProject(b, 'SAME', '동일 프로젝트', '고객');
    const la = await a.post(a.org('/work-logs'), { projectId: pa.id, rawText: '패치 지원', startedAt: at(day(3), '09:00'), endedAt: at(day(3), '10:00') }).expect(201);
    const lb = await b.post(b.org('/work-logs'), { projectId: pb.id, rawText: '패치 지원', startedAt: at(day(3), '09:00'), endedAt: at(day(3), '10:00') }).expect(201);
    const ga = await a.post(a.org(`/work-logs/${la.body.id}/rewrite`), {}).expect(201);
    const ga2 = await a.post(a.org(`/work-logs/${la.body.id}/rewrite`), {}).expect(201);
    const gb = await b.post(b.org(`/work-logs/${lb.body.id}/rewrite`), {}).expect(201);
    expect(ga2.body.meta.cached).toBe(true);
    expect(ga2.body.generationId).toBe(ga.body.generationId);
    expect(gb.body.meta.cached).toBe(false);
    expect(gb.body.generationId).not.toBe(ga.body.generationId);
  });
});

describe('조직 내부 권한', () => {
  it('팀원은 다른 팀원의 기록을 조회·수정·삭제할 수 없다', async () => {
    const { day } = lastWeek();
    const p = await createProject(a, 'A-PRIV', '비공개 테스트');
    const log = await aMember.post(a.org('/work-logs'), { projectId: p.id, rawText: '개인 업무', startedAt: at(day(4), '09:00'), endedAt: at(day(4), '10:00') }).expect(201);
    await aMember2.get(a.org(`/work-logs/${log.body.id}`)).expect(404);
    await aMember2.patch(a.org(`/work-logs/${log.body.id}`), { rawText: '변조' }).expect(404);
    await aMember2.del(a.org(`/work-logs/${log.body.id}`)).expect(404);
    // 팀장(소유자 포함)도 작성 중인 기록은 수정할 수 없다
    await a.patch(a.org(`/work-logs/${log.body.id}`), { rawText: '변조' }).expect(404);
  });

  it('팀원은 팀 현황·승인·프로젝트 생성·초대 불가, 팀장은 팀 현황 조회 가능', async () => {
    await aMember.get(a.org(`/teams/${a.teamId}/daily-reports`)).expect(404);
    await aMember.get(a.org(`/teams/${a.teamId}/dashboard`)).expect(404);
    await aMember.post(a.org('/projects'), { code: 'X', name: 'x' }).expect(403);
    await aMember.post(a.org('/invitations'), { email: 'q@test.dev' }).expect(403);
    await a.get(a.org(`/teams/${a.teamId}/daily-reports`)).expect(200);
    await a.get(a.org(`/teams/${a.teamId}/dashboard`)).expect(200);
  });

  it('열람자(Viewer)는 데이터를 변경할 수 없다', async () => {
    const viewer = await inviteMember(app, a, '열람자', 'MEMBER', 'VIEWER');
    await viewer.post(a.org('/timer/start'), {}).expect(403);
    await viewer.get(a.org('/projects')).expect(200);
  });

  it('초대 토큰은 다른 이메일로 사용할 수 없다', async () => {
    const inv = await a.post(a.org('/invitations'), { email: 'target@test.dev' }).expect(201);
    const r = await request(app.getHttpServer())
      .post('/api/v1/auth/signup')
      .send({ email: 'attacker@test.dev', password: 'password-1234', name: 'x', invitationToken: inv.body.token })
      .expect(400);
    expect(r.body.error.code).toBe('INVITATION_EMAIL_MISMATCH');
  });
});
