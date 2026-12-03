# API 명세 (v1)

- Base: `/api/v1` · 문서(비운영): `GET /api/docs` (Swagger, zod 스키마에서 생성)
- 인증: 웹은 httpOnly 쿠키 `workory_session`, 모바일은 `Authorization: Bearer <token>`
- 쿠키 인증의 변경 요청(POST/PUT/PATCH/DELETE)은 `X-Requested-With: workory` 필수
- 오류 형식: `{ "error": { "code": "PRECHECK_FAILED", "message": "…", "details": … } }`
- 조직 범위 경로 `/orgs/:orgId/*`는 서버가 멤버십을 확인한다. 비회원·타 조직 리소스는 404.
- `Idempotency-Key` 지원: 타이머 시작/전환/휴식/종료, 기록 생성·일괄 생성·복사, 일일보고 제출, 주간보고 생성

## 인증
| Method | Path | 설명 |
|---|---|---|
| POST | /auth/signup | 가입. `organizationName`으로 새 조직(소유자, 기본팀 팀장) 또는 `invitationToken`으로 합류 |
| POST | /auth/login | 로그인 (10회/분 제한) |
| POST | /auth/logout | 세션 폐기 |
| GET | /auth/me | 사용자, 소속 조직·팀 |
| POST | /auth/invitations/accept | 로그인 사용자가 초대 수락(이메일 일치 필요) |

## 조직
| Method | Path | 권한 |
|---|---|---|
| GET | /orgs/:orgId | 구성원 — 조직, 내 역할, 소속/관리 팀, 팀 목록 |
| PATCH | /orgs/:orgId/settings | OWNER — 이름, 시간대, M/D·M/M 기준, 겹침 허용, 외부 AI, 월 한도 |
| GET | /orgs/:orgId/members | 관리자·팀장(전체), 구성원(같은 팀) |
| PATCH | /orgs/:orgId/members/:userId | OWNER/ADMIN |
| POST | /orgs/:orgId/teams | OWNER/ADMIN |
| GET/POST/DELETE | /orgs/:orgId/teams/:teamId/members[/:userId] | 팀 관리자 |
| GET/POST/DELETE | /orgs/:orgId/invitations[/:id] | OWNER/ADMIN. 생성 시 토큰은 응답에 1회만 |
| GET | /orgs/:orgId/audit-logs | OWNER/ADMIN |

## 프로젝트·용어 사전
| Method | Path | 권한 |
|---|---|---|
| GET | /orgs/:orgId/projects[?status=all] | 구성원 |
| GET | /orgs/:orgId/projects/:id | 구성원 |
| POST/PATCH | /orgs/:orgId/projects[/:id] | OWNER/ADMIN |
| GET/POST/PATCH/DELETE | /orgs/:orgId/glossaries[/:id] | 조회 구성원, 변경 관리자 |

## 업무 기록·타이머 (본인)
| Method | Path | 설명 |
|---|---|---|
| GET | /orgs/:orgId/work-logs?from&to | 기간 조회(최대 62일) |
| GET | /orgs/:orgId/me/day?date= | 하루 요약: 기록, 합계, 프로젝트별, 겹침, 빈 시간, 미확인/프로젝트 누락, 보고 상태, 잠금 |
| GET | /orgs/:orgId/work-logs/recent | 최근 업무 10개 |
| GET/PATCH/DELETE | /orgs/:orgId/work-logs/:id | 수정·삭제는 잠금되지 않은 날짜만, 이력 저장 |
| POST | /orgs/:orgId/work-logs | 직접 입력 |
| POST | /orgs/:orgId/work-logs/bulk | 일괄 저장(최대 30) |
| POST | /orgs/:orgId/work-logs/parse | 자연어 → 초안(저장 안 함) |
| POST | /orgs/:orgId/work-logs/copy | `{fromDate,toDate}` 기록 복사(보고 문장은 복사 안 함) |
| GET | /orgs/:orgId/timer | 실행 중 기록 |
| POST | /orgs/:orgId/timer/start · /timer/switch | 시작=전환 `{projectId?, rawText, kind}` |
| POST | /orgs/:orgId/timer/break · /timer/stop | 휴식 전환 / 종료 |
| GET/POST/DELETE | /orgs/:orgId/favorites[/:id] | 즐겨찾기 |

## AI
| Method | Path | 설명 |
|---|---|---|
| POST | /orgs/:orgId/work-logs/:id/rewrite | `{style}` → `{generationId, output{title, summary, bulletPoints, suggestedTags, needsConfirmation, confirmationQuestions}, meta{provider, model, cached, fallback, policy}}` (저장 안 함, 30회/분) |
| PUT | /orgs/:orgId/work-logs/:id/report-text | `{generationId?, selectedTags, bullets}` 확정. 제안되지 않은 태그는 `UNKNOWN_TAG` |
| GET | /orgs/:orgId/ai/usage | OWNER/ADMIN — 이번 달 사용량·비용 추정 |

## 일일보고
| Method | Path | 설명 |
|---|---|---|
| GET | /orgs/:orgId/daily-reports/precheck?date= | `{ok, problems[{code,message,workLogIds}]}` — TIMER_RUNNING, NO_WORK, MISSING_PROJECT, UNCONFIRMED_TEXT, OVERLAP |
| POST | /orgs/:orgId/daily-reports/submit | `{date, teamId?, note?}` 스냅샷 생성, 실패 시 `PRECHECK_FAILED`/`ALREADY_SUBMITTED` |
| POST | /orgs/:orgId/daily-reports/withdraw | `{date}` 승인 전 제출 취소 |
| GET | /orgs/:orgId/daily-reports/mine?from&to | 내 보고 목록 |
| GET | /orgs/:orgId/daily-reports/:id | 상세(본인 또는 팀 관리자), `canDecide` |
| GET | /orgs/:orgId/daily-reports/:id/versions/:version | 과거 버전 스냅샷 |
| POST | /orgs/:orgId/daily-reports/:id/approve · /reject | 팀 관리자, 본인 보고 불가, 반려 사유 필수 |
| GET | /orgs/:orgId/teams/:teamId/daily-reports?date= | 팀원별 제출 상태와 전문 문장(작성 중 제외) |
| GET | /orgs/:orgId/teams/:teamId/daily-reports/pending | 승인 대기 |
| GET | /orgs/:orgId/teams/:teamId/dashboard?date= | 팀 현황(제출·승인 데이터 기준) |

## 주간보고
| Method | Path | 설명 |
|---|---|---|
| POST | /orgs/:orgId/weekly-reports/generate | `{teamId, weekStart(월), style, includeSubmitted}` → 새 버전 |
| GET | /orgs/:orgId/teams/:teamId/weekly-reports | 목록 |
| GET | /orgs/:orgId/weekly-reports/:id[?version=] | 상세 |
| POST | /orgs/:orgId/weekly-reports/:id/approve | 팀 관리자 |
| GET | /orgs/:orgId/weekly-reports/:id/export.xlsx[?version=] | Excel (요약/프로젝트별/팀원별/원본 근거 시트) |

## 기타
`GET /health` — 상태 확인 (인증 불필요)
