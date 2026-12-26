import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    environment: 'node',
    // Some tests start the whole app. On a busy computer, or right after a fresh install, that takes a while.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
