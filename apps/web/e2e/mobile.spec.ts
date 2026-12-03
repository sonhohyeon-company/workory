import { expect, test } from '@playwright/test';
import { signupOwner, uid } from './helpers';

test('모바일: 하단 탭과 타이머 입력이 보인다', async ({ page }) => {
  const id = uid();
  await signupOwner(page, { name: '모바일', email: `m-${id}@e2e.test`, org: `M ${id}` });
  await expect(page.getByRole('navigation', { name: '하단 메뉴' })).toBeVisible();
  const input = page.getByLabel('업무 내용');
  await expect(input).toBeVisible();
  const box = await input.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(30);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
