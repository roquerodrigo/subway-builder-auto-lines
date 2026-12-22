import { base, react, vitest } from '@roquerodrigo/lint-config/oxlint';
import { defineConfig } from 'oxlint';

export default defineConfig({
  extends: [base, react, vitest],
  ignorePatterns: ['dist/**', 'logs/**', 'coverage/**'],
  overrides: [
    {
      files: ['src/shared/Logger.ts', 'scripts/**'],
      rules: { 'no-console': 'off' },
    },
    {
      // The game provides React, and the mod must still load without it so main.tsx can report why it stops.
      files: ['src/ui/react.ts'],
      rules: { 'typescript/no-non-null-assertion': 'off' },
    },
  ],
  rules: { 'no-console': 'error' },
});
