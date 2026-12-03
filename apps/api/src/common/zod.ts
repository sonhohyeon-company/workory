import { applyDecorators, Body, PipeTransform, Query } from '@nestjs/common';
import { ApiBody } from '@nestjs/swagger';
import { z } from 'zod';
import { badRequest } from './errors';

export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}
  transform(value: unknown): z.infer<T> {
    const result = this.schema.safeParse(value ?? {});
    if (!result.success) {
      throw badRequest(
        '입력값이 올바르지 않습니다.',
        result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        'VALIDATION_FAILED',
      );
    }
    return result.data;
  }
}

/** 요청 본문 Zod 검증 + OpenAPI 스키마 등록 */
export const ZodBody = (schema: z.ZodType) => Body(new ZodPipe(schema));
export const ZodQuery = (schema: z.ZodType) => Query(new ZodPipe(schema));

export function ApiZodBody(schema: z.ZodType) {
  let jsonSchema: Record<string, unknown> = { type: 'object' };
  try {
    jsonSchema = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
    delete jsonSchema.$schema;
  } catch {
    // 표현 불가능한 스키마는 일반 object 로 문서화
  }
  return applyDecorators(ApiBody({ schema: jsonSchema as never }));
}

export const uuidParam = z.string().uuid();
export function parseId(value: string): string {
  const r = uuidParam.safeParse(value);
  if (!r.success) throw badRequest('잘못된 ID 형식입니다.', undefined, 'INVALID_ID');
  return r.data;
}
