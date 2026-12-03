import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client';

export * from './generated/prisma/client';

/** 드라이버 어댑터(pg) 기반 Prisma Client 생성 */
export function createPrismaClient(connectionString: string | undefined = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('DATABASE_URL 이 설정되지 않았습니다.');
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

export type DbClient = ReturnType<typeof createPrismaClient>;
