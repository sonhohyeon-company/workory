import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'e2e-password-1234';
export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export async function signupOwner(page: Page, opts: { name: string; email: string; org: string }) {
  await page.goto('/signup');
  await page.fill('#name', opts.name);
  await page.fill('#email', opts.email);
  await page.fill('#password', PASSWORD);
  await page.fill('#org', opts.org);
  await page.getByRole('button', { name: '가입하기' }).click();
  await expect(page).toHaveURL(/\/today/);
}

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.getByRole('button', { name: '로그인' }).click();
  await expect(page).toHaveURL(/\/today/);
}
