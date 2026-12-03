import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { config } from 'dotenv';
import request from 'supertest';
import { addDays, toLocalDate, weekStartOf, zonedToUtc } from '@workory/shared';
import { createApp } from '../src/app.factory';
import { loadConfig } from '../src/config';
import { PrismaService } from '../src/common/prisma.service';

config({ path: path.resolve(__dirname, '../../../.env'), quiet: true });

export async function createTestApp() {
  const cfg = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: process.env.TEST_DATABASE_URL as string,
    AUTH_JWT_SECRET: 'test-secret-test-secret-test-secret-123',
    AI_PROVIDER: 'mock',
    ENABLE_SWAGGER: 'false',
  });
  const app = await createApp(cfg);
  await app.init();
  return app;
}

export async function resetDb(app: INestApplication) {
  const prisma = app.get(PrismaService);
  const tables = await prisma.db.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
}

export interface Actor {
  token: string;
  userId: string;
  orgId: string;
  teamId: string;
  name: string;
  email: string;
  get: (url: string) => request.Test;
  post: (url: string, body?: object) => request.Test;
  put: (url: string, body?: object) => request.Test;
  patch: (url: string, body?: object) => request.Test;
  del: (url: string) => request.Test;
  org: (p: string) => string;
}

function bind(app: INestApplication, token: string) {
  const s = () => request(app.getHttpServer());
  const auth = (t: request.Test) => t.set('Authorization', `Bearer ${token}`);
  return {
    get: (url: string) => auth(s().get(url)),
    post: (url: string, body: object = {}) => auth(s().post(url)).send(body),
    put: (url: string, body: object = {}) => auth(s().put(url)).send(body),
    patch: (url: string, body: object = {}) => auth(s().patch(url)).send(body),
    del: (url: string) => auth(s().delete(url)),
  };
}

let seq = 0;
export async function signupOwner(app: INestApplication, orgName: string): Promise<Actor> {
  const email = `owner${++seq}-${Date.now()}@test.dev`;
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/signup')
    .set('x-workory-client', 'mobile')
    .send({ email, password: 'password-1234', name: `소유자${seq}`, organizationName: orgName })
    .expect(201);
  const org = res.body.organizations[0];
  return {
    token: res.body.accessToken,
    userId: res.body.user.id,
    orgId: org.id,
    teamId: org.teams[0].id,
    name: res.body.user.name,
    email,
    ...bind(app, res.body.accessToken),
    org: (p: string) => `/api/v1/orgs/${org.id}${p}`,
  };
}

/** 소유자가 초대 → 가입 수락 */
export async function inviteMember(app: INestApplication, owner: Actor, name: string, teamRole: 'MEMBER' | 'MANAGER' = 'MEMBER', role: 'MEMBER' | 'ADMIN' | 'VIEWER' = 'MEMBER'): Promise<Actor> {
  const email = `member${++seq}-${Date.now()}@test.dev`;
  const inv = await owner.post(owner.org('/invitations'), { email, role, teamId: owner.teamId, teamRole }).expect(201);
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/signup')
    .set('x-workory-client', 'mobile')
    .send({ email, password: 'password-1234', name, invitationToken: inv.body.token })
    .expect(201);
  return {
    token: res.body.accessToken,
    userId: res.body.user.id,
    orgId: owner.orgId,
    teamId: owner.teamId,
    name,
    email,
    ...bind(app, res.body.accessToken),
    org: owner.org,
  };
}

export async function createProject(owner: Actor, code: string, name: string, clientName?: string) {
  const res = await owner.post(owner.org('/projects'), { code, name, clientName, teamId: owner.teamId }).expect(201);
  return res.body as { id: string; name: string };
}

/** 지난주 월요일 기준 날짜 (KST) */
export function lastWeek() {
  const today = toLocalDate(new Date());
  const monday = addDays(weekStartOf(today), -7);
  return { monday, day: (n: number) => addDays(monday, n) };
}

export const at = (date: string, time: string) => zonedToUtc(date, time).toISOString();
