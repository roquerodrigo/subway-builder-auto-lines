import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
    },
  },
  test: {
    environment: 'node',
    fileParallelism: false,
    hookTimeout: 300_000,
    include: ['tests/live/**/*.live.test.ts'],
    testTimeout: 300_000,
  },
});
