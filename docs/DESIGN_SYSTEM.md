# 디자인 시스템

## 방향
업무 도구답게 차분하고 정보 밀도가 높게. 장식보다 상태(진행 중, 미확인, 승인 대기)를 분명히 보여준다. 한국어 가독성 우선(Pretendard → 시스템 폰트).

## 토큰 (`apps/web/src/app/globals.css`)
CSS 변수로 정의하고 Tailwind v4 `@theme inline`으로 유틸리티에 연결. 다크 모드는 `.dark` 클래스에서 같은 이름을 재정의(자동 반전이 아닌 별도 선택값).

| 토큰 | 용도 |
|---|---|
| `bg`, `surface`, `surface-2` | 페이지 배경, 카드, 보조 면 |
| `border`, `border-strong` | 구분선 |
| `fg`, `fg-2`, `fg-3` | 본문, 보조, 흐린 텍스트 |
| `brand` (+hover, soft, text) | 주요 동작, 선택 상태 |
| `running` (+soft) | 실행 중 타이머 전용(주황) |
| `success`, `warning`, `danger` (+soft) | 상태 전용 — 계열 색으로 재사용하지 않음, 항상 텍스트/아이콘과 함께 |

숫자는 `.tabular`(고정폭 숫자). 포커스는 `focus-visible` 링. `prefers-reduced-motion`이면 애니메이션 제거.

## 컴포넌트 (`src/components/ui`)
Button(primary/secondary/ghost/danger/running, sm/md/lg/icon, loading), Input/Textarea/Select/Field, Card/CardHeader/CardBody/Stat, Badge/StatusBadge, Dialog(포털, ESC, 포커스 복귀, 모바일 바텀시트), Toast, Loading/Empty/ErrorState/Skeleton, BarList.
shadcn 스타일로 직접 작성(외부 UI 의존성 최소화).

## 상태 표현
| 상태 | 표현 |
|---|---|
| 작성 중 / 승인 대기 / 승인 / 반려 / 미제출 | neutral / warning / success / danger / neutral 배지 + 한국어 라벨 |
| 문장 미확인 | warning 배지 + "보고 문장" 주 버튼 |
| 시간 겹침 | danger 테두리 + 배지 |
| 실행 중 | running 색 점(ping) + 큰 경과 시간 |

## 차트
단일 계열 크기 비교는 가로 막대(BarList): 한 색(brand), 4px 둥근 끝, 값은 텍스트 색으로 직접 표기, 항목마다 툴팁(title), 목록 자체가 표 역할. 다계열 차트가 필요해지면 고정 순서 범주 팔레트를 검증 후 도입하고 이중 축은 쓰지 않는다.

## 레이아웃
- 데스크톱: 좌측 240px 사이드바 + 최대 1152px 본문, 오늘 기록은 본문 + 320px 우측 패널(제출·프로젝트별 시간, sticky).
- 모바일: 상단바 + 하단 탭(권한별 주요 메뉴 + 더보기), 대화상자는 바텀시트, 가로 스크롤 없음(E2E 검증).
- 권한에 없는 메뉴는 숨김. 미구현 기능은 표시하지 않음.

## 문구
- 사용자 행동 중심의 짧은 문장("보고 문장을 확인했습니다."). 시스템이 추정한 값은 "추정"이라고 표시.
- AI 관련: 외부 전송 여부를 명확히("규칙 기반으로 작성했습니다", "외부 AI 사용 시 원문이 전송됩니다").
