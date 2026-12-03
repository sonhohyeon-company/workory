import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    trace: 'off',
    launchOptions: process.env.PW_CHROMIUM_PATH
      ? { executablePath: process.env.PW_CHROMIUM_PATH }
      : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /mobile\.spec\.ts/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /mobile\.spec\.ts/ },
  ],
  // 이미 실행 중인 서버가 있으면 재사용. 없으면 빌드된 API/웹을 기동한다 (pnpm build 선행 필요).
  webServer: process.env.E2E_NO_SERVER
    ? undefined
    : [
        {
          command: 'node dist/main.js',
          cwd: '../api',
          env: { AUTH_RATE_LIMIT: '1000' },
          url: 'http://localhost:4000/api/v1/health',
          reuseExistingServer: true,
          timeout: 60_000,
        },
        {
          command: 'pnpm start',
          url: `${baseURL}/login`,
          reuseExistingServer: true,
          timeout: 120_000,
        },
      ],
});
