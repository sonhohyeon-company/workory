/** API 클라이언트: 같은 출처(/api/v1)로 요청하고 httpOnly 쿠키로 인증한다. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** 중복 요청 방지 키 자동 생성 (업무 전환·제출·생성 등) */
  idempotent?: boolean | string;
  signal?: AbortSignal;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-Requested-With': 'workory' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.idempotent) {
    headers['Idempotency-Key'] =
      typeof options.idempotent === 'string' ? options.idempotent : crypto.randomUUID();
  }
  const res = await fetch(`/api/v1${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    credentials: 'same-origin',
    signal: options.signal,
    cache: 'no-store',
  });
  if (!res.ok) {
    let payload: { error?: { code?: string; message?: string; details?: unknown } } = {};
    try {
      payload = await res.json();
    } catch {
      // 본문 없음
    }
    throw new ApiError(
      res.status,
      payload.error?.code ?? 'ERROR',
      payload.error?.message ??
        (res.status >= 500 ? '서버에 연결할 수 없습니다.' : '요청을 처리하지 못했습니다.'),
      payload.error?.details,
    );
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return '알 수 없는 오류가 발생했습니다.';
}
