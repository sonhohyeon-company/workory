import { Injectable } from '@nestjs/common';
import { sha256 } from '@workory/auth';
import { conflict, badRequest, isUniqueViolation } from './errors';
import { PrismaService } from './prisma.service';

/**
 * Idempotency-Key 헤더 기반 중복 요청 방지.
 * 같은 사용자·범위·키의 요청은 최초 응답을 그대로 재사용한다. 본문이 다르면 409.
 * 키가 없으면 그대로 실행한다 (UI 는 항상 키를 보낸다).
 */
@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  async run<T>(
    userId: string,
    scope: string,
    key: string | string[] | undefined,
    body: unknown,
    fn: () => Promise<T>,
  ): Promise<T> {
    if (key === undefined) return fn();
    const k = Array.isArray(key) ? key[0] : key;
    if (!k || k.length > 200) throw badRequest('Idempotency-Key 형식이 올바르지 않습니다.');
    const requestHash = sha256(JSON.stringify(body ?? null));
    const existing = await this.prisma.db.idempotencyKey.findUnique({
      where: { userId_scope_key: { userId, scope, key: k } },
    });
    if (existing) {
      if (existing.requestHash !== requestHash) throw conflict('같은 Idempotency-Key 로 다른 요청을 보낼 수 없습니다.');
      return existing.responseBody as T;
    }
    const result = await fn();
    try {
      await this.prisma.db.idempotencyKey.create({
        data: { userId, scope, key: k, requestHash, responseStatus: 200, responseBody: (result ?? null) as object },
      });
    } catch (e) {
      // 동시 요청이 먼저 저장한 경우: 저장된 응답을 반환
      if (!isUniqueViolation(e)) throw e;
      const saved = await this.prisma.db.idempotencyKey.findUnique({ where: { userId_scope_key: { userId, scope, key: k } } });
      if (saved) return saved.responseBody as T;
    }
    return result;
  }
}
