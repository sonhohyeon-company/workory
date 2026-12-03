/**
 * 기본 표현 사전과 추천 태그 카탈로그.
 * 규칙: 표현은 입력 키워드를 업무 보고체로 바꾸는 것일 뿐, 새로운 작업·성과·완료 여부를 추가하지 않는다.
 */
import type { SuggestedTag } from '@workory/shared';

export type TagSetKey = 'patch' | 'support' | 'development' | 'test' | 'meeting' | 'setup' | 'document';

export interface PhraseRule {
  pattern: RegExp;
  expression: string;
  category: string;
  subcategory: string;
  titleSuffix: string;
  tagSet?: TagSetKey;
}

export const PHRASE_RULES: PhraseRule[] = [
  { pattern: /패치\s*(지원|대응|작업)?/, expression: 'SW 패치 관련 기술지원 수행', category: '기술지원', subcategory: '소프트웨어 유지보수', titleSuffix: 'SW 기술지원', tagSet: 'patch' },
  { pattern: /(히스토리|이력)\s*(확인|검토|조회)?/, expression: '기존 이슈 및 대응 이력 검토', category: '기술지원', subcategory: '이력 관리', titleSuffix: '이력 검토', tagSet: 'support' },
  { pattern: /로그\s*(확인|분석|검토)?/, expression: '시스템 로그 확인 및 검토', category: '기술지원', subcategory: '로그 분석', titleSuffix: '로그 검토', tagSet: 'support' },
  { pattern: /장애\s*(대응|지원|처리)?/, expression: '장애 관련 기술지원', category: '기술지원', subcategory: '장애 대응', titleSuffix: '장애 기술지원', tagSet: 'support' },
  { pattern: /버그\s*(수정|픽스|fix)/i, expression: '소프트웨어 오류 수정 작업', category: '개발', subcategory: '유지보수 개발', titleSuffix: 'SW 오류 수정', tagSet: 'development' },
  { pattern: /버그/, expression: 'SW 오류 관련 대응', category: '기술지원', subcategory: '소프트웨어 유지보수', titleSuffix: 'SW 오류 대응', tagSet: 'support' },
  { pattern: /코드\s*정리/, expression: '소스코드 구조 정리', category: '개발', subcategory: '코드 품질', titleSuffix: '소스코드 정리', tagSet: 'development' },
  { pattern: /리팩(토|터)링/, expression: '소스코드 구조 개선 작업', category: '개발', subcategory: '코드 품질', titleSuffix: '소스코드 구조 개선', tagSet: 'development' },
  { pattern: /장비\s*테스트/, expression: '장비 기능 테스트 수행', category: '테스트', subcategory: '장비 시험', titleSuffix: '장비 테스트', tagSet: 'test' },
  { pattern: /(고객|고객사)\s*(전화|문의|요청)?\s*(대응|응대)|CS\b/i, expression: '고객사 문의 대응', category: '기술지원', subcategory: '고객 지원', titleSuffix: '고객 문의 대응', tagSet: 'support' },
  { pattern: /(셋업|세팅|환경\s*구성|설치)/, expression: '초기 환경 구성', category: '구축', subcategory: '환경 구성', titleSuffix: '환경 구성', tagSet: 'setup' },
  { pattern: /배포/, expression: '배포 작업 수행', category: '운영', subcategory: '배포', titleSuffix: '배포', tagSet: 'setup' },
  { pattern: /(회의|미팅)/, expression: '업무 회의 참석', category: '회의', subcategory: '내부 회의', titleSuffix: '회의', tagSet: 'meeting' },
  { pattern: /테스트/, expression: '기능 테스트 수행', category: '테스트', subcategory: '기능 시험', titleSuffix: '테스트', tagSet: 'test' },
  { pattern: /설계/, expression: '설계 작업', category: '설계', subcategory: '설계', titleSuffix: '설계' },
  { pattern: /(문서|보고서|매뉴얼)\s*(작성|정리)?/, expression: '관련 문서 작성', category: '문서', subcategory: '문서 작성', titleSuffix: '문서 작성', tagSet: 'document' },
  { pattern: /(개발|구현|코딩)/, expression: '소프트웨어 개발 작업', category: '개발', subcategory: '기능 개발', titleSuffix: '개발', tagSet: 'development' },
  { pattern: /(지원|대응)/, expression: '기술지원 업무 수행', category: '기술지원', subcategory: '일반 지원', titleSuffix: '기술지원', tagSet: 'support' },
];

export const TAG_SETS: Record<TagSetKey, SuggestedTag[]> = {
  patch: [
    { label: '패치 이력 확인', sentence: '기존 패치 및 이슈 대응 이력 검토' },
    { label: '기존 이슈 대응 이력 검토', sentence: '기존 이슈 대응 이력 검토' },
    { label: '버그 대응', sentence: '소프트웨어 버그 관련 기술지원', group: 'defect', noun: '버그' },
    { label: '장애 대응', sentence: '장애 관련 기술지원', group: 'defect', noun: '장애' },
    { label: '고객 문의 대응', sentence: '고객사 문의 대응' },
    { label: '로그 분석', sentence: '시스템 로그 분석' },
    { label: '패치 적용', sentence: 'SW 패치 적용 작업' },
    { label: '기능 검증', sentence: '패치 적용 후 기능 검증' },
    { label: '결과 전달', sentence: '작업 결과 고객사 전달' },
  ],
  support: [
    { label: '고객 문의 대응', sentence: '고객사 문의 대응' },
    { label: '로그 분석', sentence: '시스템 로그 분석' },
    { label: '원격 지원', sentence: '원격 기술지원 수행' },
    { label: '원인 분석', sentence: '문제 원인 분석' },
    { label: '결과 전달', sentence: '작업 결과 고객사 전달' },
  ],
  development: [
    { label: '요구사항 분석', sentence: '요구사항 분석' },
    { label: '기능 구현', sentence: '기능 구현 작업' },
    { label: '코드 리뷰', sentence: '소스코드 리뷰' },
    { label: '단위 테스트', sentence: '단위 테스트 수행', group: 'verification', noun: '단위 테스트' },
    { label: '버그 수정', sentence: '소프트웨어 오류 수정 작업' },
    { label: '문서화', sentence: '개발 문서 작성' },
  ],
  test: [
    { label: '테스트 케이스 작성', sentence: '테스트 케이스 작성' },
    { label: '기능 테스트', sentence: '기능 테스트 수행', group: 'verification', noun: '기능 테스트' },
    { label: '회귀 테스트', sentence: '회귀 테스트 수행', group: 'verification', noun: '회귀 테스트' },
    { label: '결함 등록', sentence: '발견 결함 등록' },
    { label: '결과 보고', sentence: '테스트 결과 정리 및 공유' },
  ],
  meeting: [
    { label: '진행 현황 공유', sentence: '업무 진행 현황 공유' },
    { label: '이슈 논의', sentence: '주요 이슈 논의' },
    { label: '일정 협의', sentence: '일정 협의' },
    { label: '회의록 작성', sentence: '회의록 작성' },
  ],
  setup: [
    { label: '설치 작업', sentence: '소프트웨어 설치 작업' },
    { label: '설정 변경', sentence: '시스템 설정 변경' },
    { label: '동작 확인', sentence: '설치 후 동작 확인' },
    { label: '결과 전달', sentence: '작업 결과 공유' },
  ],
  document: [
    { label: '자료 조사', sentence: '관련 자료 조사' },
    { label: '검토 요청', sentence: '작성 문서 검토 요청' },
  ],
};

/** 근거 판정에서 무시하는 일반 어휘 */
export const GENERIC_WORDS = new Set([
  '관련', '수행', '작업', '업무', '기술지원', '지원', '대응', '및', '검토', '확인', '진행', '처리',
  '소프트웨어', 'sw', '시스템', '기존', '전반', '등', '위한', '대한', '통한', '내용',
]);

/** 입력에 근거가 없으면 사용할 수 없는 단정 표현 (완료/성과/수치 창작 방지) */
export const ASSERTION_WORDS = [
  '완료', '해결', '성공', '달성', '향상', '감소', '증가', '절감', '정상화', '복구', '조치 완료', '요청에 따라', '요청으로',
];
