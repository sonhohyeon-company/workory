import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@workory/database';
import type { Response } from 'express';

/** 표준 오류 응답: { error: { code, message, details? } } */
export class AppError extends HttpException {
  constructor(status: number, readonly code: string, message: string, readonly details?: unknown) {
    super({ error: { code, message, details } }, status);
  }
}

export const badRequest = (message: string, details?: unknown, code = 'BAD_REQUEST') =>
  new AppError(HttpStatus.BAD_REQUEST, code, message, details);
export const notFound = (message = '대상을 찾을 수 없습니다.') => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', message);
export const forbidden = (message = '권한이 없습니다.') => new AppError(HttpStatus.FORBIDDEN, 'FORBIDDEN', message);
export const conflict = (message: string, details?: unknown, code = 'CONFLICT') =>
  new AppError(HttpStatus.CONFLICT, code, message, details);
export const unauthorized = (message = '로그인이 필요합니다.') =>
  new AppError(HttpStatus.UNAUTHORIZED, 'UNAUTHORIZED', message);

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Error');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (exception instanceof AppError) {
      res.status(exception.getStatus()).json(exception.getResponse());
      return;
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const message = typeof body === 'string' ? body : ((body as { message?: string | string[] }).message ?? exception.message);
      res.status(status).json({
        error: {
          code: status === 429 ? 'RATE_LIMITED' : HttpStatus[status] ?? 'ERROR',
          message: Array.isArray(message) ? message.join(', ') : message,
        },
      });
      return;
    }
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const map: Record<string, [number, string, string]> = {
        P2002: [409, 'CONFLICT', '이미 존재하는 데이터입니다.'],
        P2003: [400, 'INVALID_REFERENCE', '참조 대상이 올바르지 않습니다.'],
        P2025: [404, 'NOT_FOUND', '대상을 찾을 수 없습니다.'],
      };
      const hit = map[exception.code];
      if (hit) {
        res.status(hit[0]).json({ error: { code: hit[1], message: hit[2] } });
        return;
      }
    }
    // 운영 로그에 요청 본문(업무 원문)은 남기지 않는다.
    this.logger.error(exception instanceof Error ? `${exception.name}: ${exception.message}` : 'Unknown error', exception instanceof Error ? exception.stack : undefined);
    res.status(500).json({ error: { code: 'INTERNAL', message: '서버 오류가 발생했습니다.' } });
  }
}

export function isUniqueViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
}
