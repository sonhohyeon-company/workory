# AI 엔진 (`packages/ai-engine`)

## 원칙
1. 입력에 없는 사실을 만들지 않는다(작업, 완료/해결, 성과, 수치, 고객 요청).
2. 키가 없거나 정책상 막혀 있어도 모든 기능이 동작한다(MockProvider = 규칙 기반).
3. 결과는 미리보기일 뿐이며 사용자가 확인해야 보고에 반영된다.

## 구성
| 모듈 | 역할 |
|---|---|
| `types.ts` | `AIProvider` 인터페이스, `AIProviderError`(TIMEOUT/RATE_LIMIT/AUTH/REFUSAL/INVALID_OUTPUT/UPSTREAM) |
| `providers/mock.ts` | `MockProvider`(요청의 `mock()` 규칙 결과 반환), `ScriptedProvider`(테스트용) |
| `providers/anthropic.ts` | `@anthropic-ai/sdk` `messages.parse` + zod 구조화 출력, 시스템 프롬프트 캐시, 거절/max_tokens 처리, 오류 매핑 |
| `rewrite/catalog.ts` | 구문 규칙(PHRASE_RULES), 태그 세트(패치/지원/개발/테스트/회의/셋업/문서), 단정 표현 목록 |
| `rewrite/rule-based.ts` | 규칙 기반 변환: 고객사·프로젝트명 분리 → 용어 사전 → 구문 규칙 → 미등록 표현은 원문 유지+확인 질문 |
| `rewrite/guard.ts` | 사실 검증: 입력에 없는 숫자, 단정어(완료·해결 등), 근거 토큰 없는 문장, 기본 문장에 섞인 태그 문장 제거 |
| `rewrite/engine.ts` | 호출 → 스키마 검증 → guard → 재시도(최대 2) → 실패 시 규칙 기반 대체 |
| `parse/natural.ts` | 한국어 자연어 일괄 입력 파서(시간 표현, 오전/오후 추론, 프로젝트 별칭 매칭, 빈 시간/겹침 경고) |
| `weekly/narrative.ts` | 주간 요약: 확인된 문장만 근거, `guardWeekly`로 수치·주장 검증 |
| `pricing.ts` | 모델별 토큰 단가로 비용 추정(마이크로 USD) |

## 정책 (API `AiService.providerFor`)
| 조건 | 결과 |
|---|---|
| 서버에 키 없음 / `AI_PROVIDER=mock` | Mock, `policy: NO_EXTERNAL_PROVIDER` |
| 조직 `externalAiEnabled=false` (기본) | Mock, `ORG_POLICY_DISABLED` |
| 월 외부 호출 ≥ `monthlyAiLimit` | Mock, `MONTHLY_LIMIT_REACHED` |
| 그 외 | Anthropic (`ANTHROPIC_MODEL`, 기본 `claude-opus-5-5`) |

캐시: 같은 조직·같은 입력 해시(원문, 프로젝트, 용어 사전, 스타일, 프롬프트 버전)는 30일간 재사용.

## 태그 조합 (`@workory/shared` `composeBullets`)
- 기본 문장 + 선택 태그 문장, 중복 제거.
- 같은 group 태그가 2개 이상이면 템플릿으로 합침: `defect` → "소프트웨어 버그 및 장애 관련 기술지원".
- 서버는 확정 시 제안된 태그만 허용하고, 최종 문장이 자동 조합과 다르면 `reportEdited=true`로 기록.

## 예시 (규칙 기반, 실제 테스트 기대값)
입력 "삼성전자 패치 지원" (프로젝트: 삼성전자 MES, 고객사 삼성전자, 용어 사전 없음)
→ 기본 문장에 '삼성전자'와 패치 지원 표현 포함, '장애'·'완료'·'해결'은 포함하지 않음
→ 추천 태그(미선택): 패치 이력 확인, 버그 대응, 장애 대응, 고객 문의 대응, 로그 분석 …
→ "버그 대응"+"장애 대응" 선택 시 "소프트웨어 버그 및 장애 관련 기술지원" 추가

## 프롬프트 버전
`rewrite.v1`, `weekly.v1`. 프롬프트를 바꾸면 버전을 올려 캐시와 생성 기록을 구분한다.

## 평가 (미실행)
실제 Anthropic 호출은 비용이 발생하므로 키 제공·승인 후 진행한다. 계획: 대표 입력 100건(기술지원/개발/설계) × 스타일, 지표 = guard 제거율, 사용자 수정률, 근거 없는 주장 0건, 지연 시간·비용.
