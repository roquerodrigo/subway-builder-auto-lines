import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: {
    jsx: {
      pragma: 'h',
      pragmaFrag: 'Fragment',
      runtime: 'classic',
    },
  },
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
    },
  },
  test: {
    coverage: {
      exclude: ['src/manifest.json', 'src/game/**', 'src/main.tsx', 'src/**/*.d.ts'],
      include: ['src/**'],
      provider: 'v8',
      reporter: ['text-summary', 'text'],
      thresholds: {
        branches: 90,
        functions: 90,
        lines: 90,
        statements: 90,
      },
    },
    environment: 'jsdom',
    exclude: ['tests/live/**', 'node_modules/**'],
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    setupFiles: ['tests/setup.ts'],
  },
});
