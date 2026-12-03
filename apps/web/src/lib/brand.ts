/** 브랜드 설정 (환경변수로 변경 가능) */
export const BRAND = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME ?? 'Workory',
  nameKo: process.env.NEXT_PUBLIC_BRAND_NAME_KO ?? '워커리',
  tagline: '키워드로 기록하고, 보고서는 자동으로',
};
