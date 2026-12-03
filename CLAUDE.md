# CLAUDE.md — Workory (워커리) 개발 가이드

Workory(워크+히스토리)는 팀원이 키워드로 업무를 기록하면 사실 기반의 전문 보고 문장으로 바꾸고, 팀장이 제출·승인된 데이터만으로 일일/주간 보고와 공수를 확인하는 B2B SaaS다. 브랜드명은 `BRAND_NAME`/`NEXT_PUBLIC_BRAND_NAME` 환경변수로 바꿀 수 있다.

## 최우선 성공 기준
팀원이 "삼성전자 패치 지원" 입력 → 입력에 근거한 전문 문장 → 실제 수행 태그만 선택 → 확인·제출 → 팀장이 팀 현황에서 조회·승인 → 정확한 주간보고(Excel). 이 흐름은 `apps/web/e2e/vertical-flow.spec.ts`가 브라우저로 검증한다. 이 흐름을 깨는 변경은 하지 않는다.

## 절대 규칙 (변경 금지)
- AI는 입력에 없는 작업·완료 여부·장애 해결·성과·수치·고객 요청을 만들지 않는다. 추천 태그는 기본 미선택이며 사용자가 선택한 것만 문장에 들어간다.
- 클라이언트가 보낸 조직 ID를 신뢰하지 않는다. 모든 `/orgs/:orgId/*`는 `OrgGuard`가 멤버십을 DB에서 확인하고, 모든 쿼리는 `organizationId` 조건을 포함한다. 다른 조직 리소스는 404로 응답한다.
- 팀장은 제출(SUBMITTED)·승인(APPROVED)된 스냅샷만 본다. 작성 중 데이터는 비공개.
- 제출 시 불변 버전 스냅샷을 만들고, 제출/승인 상태의 날짜는 기록이 잠긴다. 반려 시 잠금 해제, 이전 버전은 보존.
- 외부 AI 전송은 조직 소유자가 `externalAiEnabled`를 켠 경우에만. 키가 없거나 정책이 꺼져 있으면 `MockProvider`(규칙 기반). API 키는 서버 환경변수에만 둔다.
- 로그에 키·토큰·업무 원문을 남기지 않는다. 화면 캡처·키보드 감시 기능을 만들지 않는다. 업무 시간을 능력·생산성 점수로 평가하지 않는다.
- 미구현 메뉴를 작동하는 것처럼 표시하지 않는다(`apps/web/src/lib/nav.ts`가 권한별로 실제 기능만 노출).
- 운영 환경에 기본 비밀번호 계정을 만들지 않는다(seed는 `NODE_ENV=production`에서 거부).
- 실행하지 않은 테스트를 통과로 보고하지 않는다. 유료 API 호출, 실제 배포, 민감정보 전송, 파괴적 변경은 사용자 승인 후에만.

## 구조
```
apps/api        NestJS 11 API (tsup 번들, /api/v1, Swagger /api/docs)
apps/web        Next.js 16 App Router + Tailwind v4 + TanStack Query (API는 /api/v1 rewrite로 같은 출처 프록시)
packages/shared 시간·공수·스키마(zod)·태그 조합·보고 스냅샷 (API/웹 공용, TS 소스 그대로 사용)
packages/ai-engine  AIProvider, MockProvider, AnthropicProvider, 사실 검증(guard), 자연어 파서, 주간 서술
packages/auth   scrypt 해시, 세션 JWT, Supabase JWKS 검증기
packages/database Prisma 7 스키마·마이그레이션·seed
docs/           요구사항·아키텍처·DB·API·보안·AI·디자인·로드맵·테스트·진행상황·결정 기록
```

## 명령
```bash
pnpm install
pg_ctlcluster 16 main start   # 또는 docker compose up -d postgres
cp .env.example .env          # AUTH_JWT_SECRET 은 32자 이상 임의값
pnpm db:deploy && pnpm db:seed
pnpm --filter @workory/api build && pnpm --filter @workory/web build
pnpm dev                      # API :4000, Web :3000
pnpm typecheck
pnpm test                     # 단위 + API 통합 (TEST_DATABASE_URL 필요)
pnpm test:e2e                 # Playwright (서버 자동 기동/재사용)
```
- API 통합 테스트는 `TEST_DATABASE_URL` DB를 TRUNCATE 한다. 개발 DB를 가리키게 하지 말 것.
- 로컬 Playwright 버전과 설치된 브라우저가 다르면 `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium`.

## 코드 규칙
- TypeScript strict + `noUncheckedIndexedAccess`. 입력 검증은 `@workory/shared` zod 스키마를 API(`ZodBody`)와 웹(RHF)에서 공유.
- 시간은 UTC 저장, 날짜 귀속은 시작 시각의 조직 시간대(`localDate`). 길이는 정수 초. 주는 월~일.
- 쓰기 API 중 중복이 위험한 것(타이머, 제출, 일괄 생성, 주간 생성)은 `Idempotency-Key`를 지원한다.
- 쿠키 인증 변경 요청은 `X-Requested-With: workory` 헤더 필수(CSRF). 웹 `api()` 래퍼가 자동 추가.
- 새 기능은 테스트와 함께. 버그 수정은 재현 테스트 먼저.
- 작업이 끝나면 `docs/PROGRESS.md`를 갱신하고, 설계 결정은 `docs/DECISIONS.md`에 기록한다.
