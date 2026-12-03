import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/common/prisma.service';
import { createProject, createTestApp, resetDb, signupOwner, type Actor } from './helpers';

let app: INestApplication;
let u: Actor;
let p1: { id: string };
let p2: { id: string };

beforeAll(async () => {
  app = await createTestApp();
  await resetDb(app);
  u = await signupOwner(app, '타이머회사');
  p1 = await createProject(u, 'P1', '프로젝트1');
  p2 = await createProject(u, 'P2', '프로젝트2');
});

afterAll(async () => {
  await app.close();
});

const runningCount = () => app.get(PrismaService).db.workLog.count({ where: { runningUserId: u.userId } });

describe('타이머', () => {
  it('시작 → 전환 시 기존 업무 자동 종료', async () => {
    const s1 = await u.post(u.org('/timer/start'), { projectId: p1.id, rawText: '패치 지원' }).expect(201);
    expect(s1.body.started.running).toBe(true);
    expect(s1.body.stopped).toBeNull();
    const s2 = await u.post(u.org('/timer/switch'), { projectId: p2.id, rawText: '개발' }).expect(201);
    expect(s2.body.stopped.id).toBe(s1.body.started.id);
    expect(s2.body.stopped.running).toBe(false);
    expect(s2.body.stopped.durationSec).toBeGreaterThanOrEqual(0);
    expect(await runningCount()).toBe(1);
    const cur = await u.get(u.org('/timer')).expect(200);
    expect(cur.body.running.id).toBe(s2.body.started.id);
  });

  it('동시 시작 요청 20개에도 활성 타이머는 1개', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => u.post(u.org('/timer/start'), { projectId: i % 2 ? p1.id : p2.id, rawText: `동시 ${i}` })),
    );
    expect(results.every((r) => r.status === 201 || r.status === 409)).toBe(true);
    expect(await runningCount()).toBe(1);
    // 종료된 기록은 모두 종료 시각과 경과 시간을 가진다
    const open = await app.get(PrismaService).db.workLog.count({ where: { userId: u.userId, endedAt: null } });
    expect(open).toBe(1);
  });

  it('앱 재시작(새 인스턴스) 후에도 실행 중 타이머 유지, 경과 시간은 서버 계산', async () => {
    const before = await u.get(u.org('/timer')).expect(200);
    const app2 = await (await import('./helpers')).createTestApp();
    try {
      const request = (await import('supertest')).default;
      const after = await request(app2.getHttpServer()).get(u.org('/timer')).set('Authorization', `Bearer ${u.token}`).expect(200);
      expect(after.body.running.id).toBe(before.body.running.id);
      expect(after.body.running.elapsedSec).toBeGreaterThanOrEqual(before.body.running.elapsedSec);
    } finally {
      await app2.close();
    }
  });

  it('Idempotency-Key 재전송은 같은 결과를 반환하고 새 타이머를 만들지 않는다', async () => {
    const key = `k-${Date.now()}`;
    const r1 = await u.post(u.org('/timer/start'), { projectId: p1.id, rawText: '중복 방지' }).set('Idempotency-Key', key).expect(201);
    const r2 = await u.post(u.org('/timer/start'), { projectId: p1.id, rawText: '중복 방지' }).set('Idempotency-Key', key).expect(201);
    expect(r2.body.started.id).toBe(r1.body.started.id);
    await u.post(u.org('/timer/start'), { projectId: p2.id }).set('Idempotency-Key', key).expect(409);
  });

  it('휴식 전환과 종료', async () => {
    const br = await u.post(u.org('/timer/break')).expect(201);
    expect(br.body.started.kind).toBe('BREAK');
    const stop = await u.post(u.org('/timer/stop'), { rawText: '휴식' }).expect(201);
    expect(stop.body.stopped.id).toBe(br.body.started.id);
    expect(await runningCount()).toBe(0);
    const stop2 = await u.post(u.org('/timer/stop'), {}).expect(201);
    expect(stop2.body.stopped).toBeNull();
  });

  it('DB 제약: 사용자당 실행 중 타이머 UNIQUE 를 직접 위반할 수 없다', async () => {
    const db = app.get(PrismaService).db;
    const base = { organizationId: u.orgId, userId: u.userId, startedAt: new Date(), localDate: new Date('2026-01-01'), runningUserId: u.userId };
    await db.workLog.create({ data: base });
    await expect(db.workLog.create({ data: base })).rejects.toThrow();
    // 종료 시각 없이 실행 중 표시가 없는 기록도 거부 (CHECK)
    await expect(db.workLog.create({ data: { ...base, runningUserId: null } })).rejects.toThrow();
    await db.workLog.deleteMany({ where: { runningUserId: u.userId } });
  });
});
