import { defineConfig } from 'vitest/config';

/** Checks that call a real service. They run only through commands such as `pnpm check:llm`. */
export default defineConfig({
  test: { include: ['packages/*/live/**/*.live.ts'], environment: 'node', testTimeout: 30_000 },
});
