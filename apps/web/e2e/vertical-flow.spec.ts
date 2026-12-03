import { expect, test } from '@playwright/test';
import { PASSWORD, signupOwner, uid } from './helpers';

/**
 * 핵심 성공 기준:
 * 팀원이 "삼성전자 패치 지원" 입력 → 사실 기반 전문 문장 → 확인·제출 → 팀장 조회·승인 → 주간보고 생성
 */
test('팀원 기록 → 전문 문장 확인 → 제출 → 팀장 승인 → 주간보고', async ({ browser }) => {
  const id = uid();
  const ownerEmail = `owner-${id}@e2e.test`;
  const memberEmail = `member-${id}@e2e.test`;

  // 1) 팀장(조직 소유자) 가입 → 프로젝트 등록 → 팀원 초대
  const ownerCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  await signupOwner(owner, { name: '김팀장', email: ownerEmail, org: `E2E ${id}` });

  await owner.goto('/projects');
  await owner.getByRole('button', { name: '프로젝트 추가' }).click();
  await owner.fill('#p-name', '삼성전자 MES 유지보수');
  await owner.fill('#p-code', `SEC-${id}`.slice(0, 40));
  await owner.fill('#p-client', '삼성전자');
  await owner.fill('#p-alias', '삼성전자, 삼성');
  await owner.getByRole('button', { name: '저장' }).click();
  await expect(owner.getByRole('cell', { name: /삼성전자 MES 유지보수/ })).toBeVisible();

  await owner.goto('/members');
  await owner.getByRole('button', { name: '초대' }).click();
  await owner.fill('#inv-email', memberEmail);
  await owner.selectOption('#inv-team', { label: '기본팀' });
  await owner.getByRole('button', { name: '초대 링크 만들기' }).click();
  const inviteLink = await owner.getByLabel('초대 링크').inputValue();
  expect(inviteLink).toContain('/invite/');

  // 2) 팀원: 초대 링크로 가입
  const memberCtx = await browser.newContext();
  const member = await memberCtx.newPage();
  await member.goto(new URL(inviteLink).pathname);
  await member.getByRole('button', { name: '가입하고 수락' }).click();
  await member.fill('#name', '이팀원');
  await member.fill('#email', memberEmail);
  await member.fill('#password', PASSWORD);
  await member.getByRole('button', { name: '가입하기' }).click();
  await expect(member).toHaveURL(/\/today/);

  // 3) 타이머: 프로젝트 선택 + 키워드 입력 → 시작 → 종료
  await member
    .getByLabel('프로젝트')
    .first()
    .selectOption({ label: '삼성전자 MES 유지보수 · 삼성전자' });
  await member.getByLabel('업무 내용').fill('삼성전자 패치 지원');
  await member.getByRole('button', { name: '시작' }).click();
  await expect(member.getByTestId('timer-running')).toContainText('삼성전자 패치 지원');
  await member.waitForTimeout(1500);
  await member.getByRole('button', { name: '종료' }).click();
  await expect(member.getByTestId('log-item')).toHaveCount(1);
  await expect(member.getByTestId('log-item')).toContainText('문장 미확인');

  // 4) 보고 문장: 자동 생성 → 태그는 기본 미선택 → 선택 시 즉시 반영 → 확인
  await member.getByTestId('open-report-text').click();
  const finalText = member.getByTestId('final-bullets');
  await expect(finalText).toHaveValue(/삼성전자/);
  const before = await finalText.inputValue();
  // 입력에 없는 작업은 기본 문장에 포함되지 않는다
  expect(before).not.toContain('장애');
  expect(before).not.toMatch(/완료|해결/);
  const bug = member.getByRole('button', { name: '버그 대응' });
  const outage = member.getByRole('button', { name: '장애 대응' });
  await expect(bug).toHaveAttribute('aria-pressed', 'false');
  await bug.click();
  await outage.click();
  await expect(finalText).toHaveValue(/소프트웨어 버그 및 장애 관련 기술지원/);
  await outage.click();
  await expect(finalText).not.toHaveValue(/장애/);
  await expect(finalText).toHaveValue(/소프트웨어 버그 관련 기술지원/);
  await member.getByTestId('confirm-report-text').click();
  await expect(member.getByTestId('report-bullets')).toContainText('소프트웨어 버그 관련 기술지원');
  await expect(member.getByTestId('log-item')).toContainText('문장 확인');

  // 5) 제출
  await expect(member.getByTestId('submit-daily')).toBeEnabled();
  await member.getByTestId('submit-daily').click();
  await expect(member.getByText('제출된 보고입니다')).toBeVisible();
  // 제출 후 기록은 잠긴다 (수정 버튼 없음)
  await expect(member.getByRole('button', { name: '기록 수정' })).toHaveCount(0);

  // 6) 팀장: 팀 현황에서 전문 문장 확인 → 승인
  await owner.goto('/team');
  const row = owner.getByTestId('team-members').locator('li', { hasText: '이팀원' }).first();
  await expect(row).toContainText('승인 대기');
  await expect(row).toContainText('삼성전자');
  await row.getByTestId('approve-report').click();
  await expect(row).toContainText('승인');
  await expect(row.getByTestId('approve-report')).toHaveCount(0);

  // 팀원 화면에도 승인 반영
  await member.reload();
  await expect(member.getByText('승인된 보고입니다')).toBeVisible();

  // 7) 주간보고 생성 (이번 주) → 확인된 문장 기반 요약 + Excel
  await owner.goto('/weekly');
  const today = await owner.evaluate(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()),
  );
  await owner.fill('#week', today);
  await owner.getByTestId('generate-weekly').click();
  await expect(owner).toHaveURL(/\/weekly\/[a-z0-9]+/);
  await expect(owner.getByTestId('weekly-overview')).toBeVisible();
  await expect(owner.getByText('삼성전자 MES 유지보수').first()).toBeVisible();
  await expect(owner.getByText('소프트웨어 버그 관련 기술지원').first()).toBeVisible();
  const href = await owner.getByRole('link', { name: 'Excel' }).getAttribute('href');
  const xlsx = await owner.request.get(href as string);
  expect(xlsx.status()).toBe(200);
  expect(xlsx.headers()['content-type']).toContain('spreadsheetml');
  const body = await xlsx.body();
  expect(body.subarray(0, 2).toString()).toBe('PK');

  await ownerCtx.close();
  await memberCtx.close();
});

test('비로그인 사용자는 로그인 화면으로 이동', async ({ page }) => {
  await page.goto('/today');
  await expect(page).toHaveURL(/\/login/);
});

test('자연어 일괄 입력 → 초안 확인 → 저장', async ({ page }) => {
  const id = uid();
  await signupOwner(page, { name: '홍길동', email: `nl-${id}@e2e.test`, org: `NL ${id}` });
  // 실행 시각과 무관하도록 어제 날짜에 입력 (미래 시각 기록은 서버가 거부)
  const yesterday = await page.evaluate(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(
      new Date(Date.now() - 86_400_000),
    ),
  );
  await page.goto(`/today?date=${yesterday}`);
  await page
    .getByLabel('자연어 업무 입력')
    .fill('9시~10시 메일 확인, 10시부터 12시 문서 작성, 점심, 1시~3시 개발서버 테스트');
  await page.getByRole('button', { name: '초안 만들기' }).click();
  await expect(page.getByTestId('parsed-item')).toHaveCount(4);
  // 시간이 없던 '점심'은 앞뒤 빈 시간(12:00~13:00)으로 추정 제안되고, 추정 표시가 붙는다
  const lunch = page.getByTestId('parsed-item').nth(2);
  await expect(lunch.getByLabel('시작 시각')).toHaveValue('12:00');
  await expect(lunch.getByLabel('종료 시각')).toHaveValue('13:00');
  await expect(lunch).toContainText('추정');
  // 저장 전에는 기록이 생성되지 않는다
  await expect(page.getByTestId('log-item')).toHaveCount(0);
  await page.getByTestId('save-parsed').click();
  await expect(page.getByTestId('log-item')).toHaveCount(4);
  await expect(page.getByTestId('log-item').nth(2)).toContainText('휴식');
});
