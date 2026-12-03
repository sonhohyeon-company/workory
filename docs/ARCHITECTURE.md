# 아키텍처

## 구성
```
[Browser / PWA] ──https──> [Next.js 16 (apps/web)] ──rewrite /api/v1/*──> [NestJS 11 API (apps/api)] ──> [PostgreSQL 16]
                                                                             └──> [AIProvider: Mock | Anthropic]
```
- **같은 출처 프록시**: 웹은 `/api/v1/*`를 API로 rewrite 하므로 브라우저는 httpOnly 쿠키(SameSite=Lax)로 인증한다. 모바일/외부 클라이언트는 `x-workory-client: mobile`로 Bearer 토큰을 받는다.
- **모노레포**: pnpm workspace + Turborepo. 내부 패키지는 TS 소스를 그대로 export 하고, API는 tsup(SWC)으로 번들, 웹은 `transpilePackages`로 컴파일한다.

## API 계층
- `AuthGuard`(전역): 세션 쿠키 또는 Bearer → JWT 검증 + DB 세션 확인(폐기 가능). 쿠키 인증 변경 요청은 `X-Requested-With: workory` 필수.
- `OrgGuard`: `/orgs/:orgId/*`에서 멤버십을 DB로 확인하고 `OrgContext`(역할, 시간대, 설정, 소속/관리/조직 팀 ID) 생성. 비회원은 404. VIEWER의 변경 요청 차단. `@OrgRoles`로 세부 권한.
- 서비스는 모든 쿼리에 `organizationId`를 포함한다. 팀 리소스는 `canManageTeam`(조직 팀 && (관리자 || 팀장)).
- 공통: zod 검증 파이프, 전역 예외 필터(Prisma 오류 매핑), 감사 로그, Idempotency-Key, Throttler(기본 300/분, 인증 10/분).

## 핵심 흐름
1. **타이머 전환**: 사용자 단위 `pg_advisory_xact_lock` + `running_user_id UNIQUE` → 실행 중 기록 종료와 새 기록 시작을 한 트랜잭션에서 처리. 동시 요청 20건에도 실행 1건.
2. **보고 문장**: `POST work-logs/:id/rewrite` → 정책 확인(키·조직 설정·월 한도) → 캐시(조직+입력 해시, 30일) → Provider → 사실 검증 → `ai_generations` 저장(미리보기). `PUT report-text`로 확정 시 선택 태그 검증, 수정 여부·이력 저장.
3. **제출**: 점검 → `buildDailySnapshot` → `daily_reports` 상태 전환 + `daily_report_versions` 불변 스냅샷 → 해당 날짜 기록 잠금.
4. **승인/반려**: 상태 조건부 `updateMany`로 경합 방지, 본인 승인 금지, `report_approvals` 이력.
5. **주간보고**: `$queryRaw`로 제출/승인 보고에 속한 기록만 프로젝트×사용자 합계, 전주 비교, 미제출 계산, 확인된 문장으로 서술 생성(guardWeekly) → 버전 저장 → ExcelJS 내보내기(수식 주입 방지).

## 웹
- App Router, 대부분 클라이언트 컴포넌트(TanStack Query). 서버 컴포넌트에서 쿠키 전달이 필요 없도록 같은 출처 fetch.
- 상태: 서버 상태는 Query, 선택 조직/팀은 Zustand(persist). 서버가 매 요청 멤버십을 재검증하므로 로컬 값은 표시용.
- 권한별 메뉴는 `lib/nav.ts`에서 결정(미구현 메뉴 미노출).

## 배포 (미실행)
운영 배포는 사용자 승인 후 진행. 권장: 웹(Vercel 또는 컨테이너), API(컨테이너, `node dist/main.js`), PostgreSQL(관리형, 백업), 비밀은 플랫폼 시크릿 저장소. `prisma migrate deploy`를 배포 단계에서 실행.
