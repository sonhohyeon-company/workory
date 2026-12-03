# 보안

## 인증·세션
- 비밀번호: scrypt(N=16384) + 솔트, 상수 시간 비교.
- 세션: HS256 JWT(issuer `workory`, audience `workory-api`) + DB 세션 레코드(토큰 해시). 로그아웃/폐기 즉시 무효.
- 웹: httpOnly·SameSite=Lax·(운영)Secure 쿠키. 토큰은 JS에서 접근 불가.
- CSRF: 쿠키 인증의 변경 요청은 `X-Requested-With: workory` 커스텀 헤더 필수(교차 출처 폼 전송 차단) + SameSite=Lax.
- 모바일: `x-workory-client: mobile`일 때만 토큰을 본문으로 반환(SecureStore 저장 전제).
- Supabase 모드(`AUTH_MODE=supabase`): JWKS로 서명 검증, audience 확인.
- 로그인/가입 IP당 10회/분 제한(`AUTH_RATE_LIMIT`, 운영에서 상향 금지), 전역 300회/분.

## 멀티테넌시·권한
- 클라이언트의 조직 ID를 신뢰하지 않음: `OrgGuard`가 매 요청 DB에서 멤버십·역할·팀을 조회.
- 모든 쿼리에 `organizationId` 조건, 복합 FK로 교차 조직 참조를 DB 수준에서 차단.
- 타 조직·권한 밖 리소스는 404(존재 여부 비노출).
- 팀장은 제출·승인된 스냅샷만 조회. 본인 보고 승인 금지. VIEWER는 변경 불가.
- 통합 테스트로 조직 간 격리(기록·보고·AI 캐시·팀 ID) 검증.

## AI·데이터 보호
- 외부 AI는 조직 소유자 동의(`externalAiEnabled`, 기본 꺼짐) + 서버 키가 있을 때만. 그 외 규칙 기반(외부 전송 없음).
- API 키는 서버 환경변수/시크릿 저장소에만. 웹 번들·로그·DB에 저장하지 않음.
- 프롬프트 인젝션: 사용자 데이터를 `<work_log>` 태그로 감싸고 `<`,`>` 이스케이프, 시스템 프롬프트에서 데이터 내 지시 무시. 출력은 스키마 검증 + 사실 검증(근거 없는 수치·완료/해결 단정·입력에 없는 문장 제거).
- AI 캐시는 조직 범위(조직+입력 해시)로만 재사용.
- 로그·감사 로그에 키·토큰·업무 원문을 남기지 않음(메타데이터만).

## 입력·출력
- 모든 입력 zod 검증(길이 제한 포함). Prisma 파라미터 바인딩, raw SQL은 tagged template만 사용.
- Excel 내보내기: `= + - @ \t \r`로 시작하는 셀은 앞에 `'`를 붙여 수식 주입 방지.
- 보안 헤더: nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy(camera/mic/geolocation 차단).

## 운영 원칙
- 운영 환경에서 seed(기본 비밀번호 계정) 실행 거부.
- 화면 캡처·키 입력 감시 기능 없음. 업무 시간으로 개인 평가 점수를 만들지 않음.
- 개인정보: 이메일·이름·업무 기록. 삭제/보존 정책과 데이터 내보내기는 Phase 2에서 정의.

## 알려진 한계 / TODO
- 비밀번호 재설정·이메일 인증 미구현(이메일 발송 인프라 필요).
- 세션 목록·강제 로그아웃 UI 미구현(API 레벨 폐기는 가능).
- 레이트 리밋은 인스턴스 메모리 기반 — 다중 인스턴스 배포 시 Redis 저장소 필요.
