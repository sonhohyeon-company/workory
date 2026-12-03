import { describe, expect, it } from 'vitest';
import { hashPassword, signSessionToken, verifyPassword, verifySessionToken } from './index';

const SECRET = 'x'.repeat(40);

describe('auth', () => {
  it('비밀번호 해시/검증', async () => {
    const h = await hashPassword('correct horse');
    expect(h.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('correct horse', h)).toBe(true);
    expect(await verifyPassword('wrong', h)).toBe(false);
    expect(await verifyPassword('x', 'garbage')).toBe(false);
  });

  it('세션 토큰 서명·검증, 위조/만료 거부', async () => {
    const t = await signSessionToken({ sub: 'u1', sid: 's1' }, SECRET, 60);
    expect(await verifySessionToken(t, SECRET)).toEqual({ sub: 'u1', sid: 's1' });
    await expect(verifySessionToken(t, 'y'.repeat(40))).rejects.toThrow();
    const expired = await signSessionToken({ sub: 'u1', sid: 's1' }, SECRET, -10);
    await expect(verifySessionToken(expired, SECRET)).rejects.toThrow();
  });
});
