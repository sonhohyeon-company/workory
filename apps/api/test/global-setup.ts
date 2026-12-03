import { execSync } from 'node:child_process';
import path from 'node:path';
import { config } from 'dotenv';

export default function setup() {
  config({ path: path.resolve(__dirname, '../../../.env'), quiet: true });
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL 이 필요합니다 (테스트가 데이터를 삭제합니다).');
  if (url === process.env.DATABASE_URL) throw new Error('TEST_DATABASE_URL 은 개발 DB 와 달라야 합니다.');
  execSync('npx prisma migrate deploy', {
    cwd: path.resolve(__dirname, '../../../packages/database'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}
