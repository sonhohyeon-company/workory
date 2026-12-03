# Workory (워커리)

> 키워드로 기록하고, 보고서는 자동으로.

팀원은 "삼성전자 패치 지원"처럼 짧게 기록하고, Workory는 입력에 근거한 전문 보고 문장을 제안합니다. 팀원이 확인해 제출하면 팀장은 제출·승인된 보고만으로 팀 현황과 주간보고(Excel)를 확인합니다.

## 주요 기능 (Phase 1)
- **업무 기록**: 원클릭 타이머(시작=전환, 1인 1실행 보장), 휴식, 즐겨찾기·최근 업무, 직접 입력, 자연어 일괄 입력("9시~10시 메일 확인, 10시부터 12시 삼성전자 패치 지원…") → 초안 확인 후 저장, 이전 근무일 복사
- **AI 보고 문장**: 사실 기반 변환(규칙 기반 기본, Anthropic 선택), 추천 태그는 기본 미선택·선택 즉시 미리보기, 직접 수정 이력 보존
- **일일보고**: 제출 전 점검(실행 중 타이머·프로젝트 누락·미확인 문장·시간 겹침), 제출 시 불변 스냅샷과 기록 잠금, 제출 취소, 반려/재제출 버전 관리
- **팀장**: 팀 현황(제출률·승인 대기·프로젝트/팀원별 시간·이슈), 전문 문장 기본 + 원문 펼치기, 승인/반려
- **주간보고**: 제출·승인 데이터 SQL 집계, 전주 대비, M/H·M/D, 미제출 현황, 확인된 문장 기반 요약, 버전, 승인, Excel 내보내기
- **조직**: 멀티테넌트, 역할(소유자/관리자/구성원/뷰어, 팀장), 초대 링크, 프로젝트, 용어 사전, AI 사용량·정책

## 빠른 시작
요구사항: Node 22+, pnpm 10, PostgreSQL 16

```bash
pnpm install
docker compose up -d postgres   # 또는 로컬 PostgreSQL
cp .env.example .env            # AUTH_JWT_SECRET 을 임의의 긴 값으로 변경
pnpm db:deploy
pnpm db:seed                    # 데모 데이터 (개발 전용)
pnpm build
pnpm dev
```
- 웹: http://localhost:3000 · API: http://localhost:4000/api/v1 · API 문서: http://localhost:4000/api/docs
- 데모 계정: `sujin.lee@demo.workory.dev`(팀원), `support.lead@demo.workory.dev`(팀장), `owner@demo.workory.dev`(소유자). 비밀번호는 `SEED_DEMO_PASSWORD` 또는 seed 기본값(개발 전용, `packages/database/prisma/seed.ts` 참고).

## 외부 AI 사용 (선택)
기본은 외부 전송 없는 규칙 기반(MockProvider)입니다. Anthropic을 쓰려면:
1. 서버 `.env`에 `AI_PROVIDER=anthropic`, `ANTHROPIC_API_KEY=...` (키는 서버에만)
2. 웹 설정 화면에서 조직 소유자가 **외부 AI 사용**을 켭니다 (업무 원문·프로젝트명·고객사명이 외부로 전송됨에 동의)
3. 월 호출 한도와 사용량은 설정 화면에서 확인합니다.

## 테스트
```bash
pnpm typecheck
pnpm test        # shared·ai-engine·auth 단위 + API 통합(실 PostgreSQL)
pnpm test:e2e    # Playwright: 핵심 흐름·자연어 입력·모바일
```

## 문서
[제품 요구사항](docs/PRODUCT_REQUIREMENTS.md) · [아키텍처](docs/ARCHITECTURE.md) · [DB](docs/DATABASE_SCHEMA.md) · [API](docs/API_SPECIFICATION.md) · [보안](docs/SECURITY.md) · [AI 엔진](docs/AI_ENGINE.md) · [MCP 서버](docs/MCP_SERVER.md) · [디자인](docs/DESIGN_SYSTEM.md) · [로드맵](docs/ROADMAP.md) · [테스트](docs/TEST_PLAN.md) · [진행 상황](docs/PROGRESS.md) · [결정 기록](docs/DECISIONS.md)
