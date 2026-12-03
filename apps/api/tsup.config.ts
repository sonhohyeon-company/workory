import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/main.ts'],
  format: ['cjs'],
  target: 'node22',
  platform: 'node',
  sourcemap: true,
  clean: true,
  // 워크스페이스 패키지(TS 소스)는 번들에 포함하고 외부 npm 패키지는 node_modules 에서 로드
  noExternal: [/^@workory\//],
  // emitDecoratorMetadata 지원을 위해 SWC 사용 (tsconfig 설정 감지)
  tsconfig: 'tsconfig.json',
});
