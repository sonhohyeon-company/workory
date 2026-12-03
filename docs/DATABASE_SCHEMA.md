# 데이터베이스 스키마

PostgreSQL 16, Prisma 7 (`packages/database/prisma/schema.prisma`). 테이블·컬럼은 snake_case.

## 테넌시 원칙
- 조직 소유 테이블은 모두 `organization_id`를 가진다.
- 참조 무결성은 **복합 FK `(id, organization_id)`** 로 강제한다(예: `work_logs(project_id, organization_id) → projects(id, organization_id)`). 다른 조직의 프로젝트·팀을 참조하는 행은 DB가 거부한다.

## 주요 테이블
| 테이블 | 설명 | 주요 제약 |
|---|---|---|
| users | 사용자(전역) | email unique |
| sessions | 로그인 세션(폐기 가능) | token_hash |
| organizations | 조직 설정: timezone, hours_per_man_day, days_per_man_month, allow_overlap, external_ai_enabled(기본 false), monthly_ai_limit | slug unique |
| organization_members | 조직 역할 OWNER/ADMIN/MEMBER/VIEWER, 상태 | (org, user) unique |
| departments, teams, team_members | 팀 구조, 팀 역할 MANAGER/MEMBER | (team, user) unique |
| invitations | 초대(토큰 해시만 저장, 만료/취소/수락) | |
| projects | 코드, 고객사, 별칭, 계획 공수(분), 기간, 상태 | (org, code) unique |
| work_logs | 업무 기록: started_at/ended_at(UTC), local_date, duration_sec, kind(WORK/BREAK), source, raw_text, report_title, report_bullets, selected_tags, report_edited, report_confirmed_at, ai_generation_id | `running_user_id` unique(1인 1실행), (user, client_request_id) unique |
| work_log_revisions | 변경 이력(before/after JSON, change_type) | |
| favorite_tasks | 즐겨찾기(최대 20) | |
| organization_glossaries | 용어 사전(용어→보고 표현, 동의어, 팀/프로젝트 범위) | |
| ai_generations | AI 호출 기록: provider, model, prompt_version, input_hash, output, status, tokens, cost_micro_usd | (org, feature, input_hash) index |
| daily_reports | 일일보고: DRAFT/SUBMITTED/APPROVED/REJECTED, current_version | (org, user, report_date) unique |
| daily_report_versions | 제출 스냅샷(불변 JSON), total_sec | (report, version) unique |
| report_approvals | 승인/반려 이력(버전, 코멘트, 처리자) | |
| weekly_reports / weekly_report_versions | 주간보고와 버전(집계 데이터 JSON, 스타일) | (org, team, period_start) unique |
| audit_logs | 감사 로그(행위자, 동작, 대상, 메타데이터 — 원문 미저장) | |
| idempotency_keys | 중복 요청 방지(요청 해시·응답 저장) | (user, scope, key) unique |

## CHECK 제약 (마이그레이션 `integrity_checks`)
- 실행 중 표시는 본인 user_id이며 ended_at 없음 / 종료되지 않은 기록은 반드시 실행 중
- ended_at ≥ started_at, duration_sec 일관성, duration_sec ≤ 86400
- 보고서 버전 ≥ 1

## 시간 규칙
- 저장은 UTC, `local_date`는 시작 시각의 조직 시간대 날짜. 자정을 넘는 기록은 시작일에 귀속.
- 집계는 정수 초 합계 → 표시 단계에서 시간/M/D/M/M 환산.

## ERD (요약)
```
organizations 1─* organization_members *─1 users
organizations 1─* teams 1─* team_members *─1 users
organizations 1─* projects
users 1─* work_logs *─0..1 projects
work_logs 1─* work_log_revisions
work_logs *─0..1 ai_generations
users 1─* daily_reports 1─* daily_report_versions
daily_reports 1─* report_approvals
teams 1─* weekly_reports 1─* weekly_report_versions
```
