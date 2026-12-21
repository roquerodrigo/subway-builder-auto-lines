import { base, react, vitest } from '@roquerodrigo/lint-config/oxlint';
import { defineConfig } from 'oxlint';

export default defineConfig({
  extends: [base, react, vitest],
  ignorePatterns: ['dist/**', 'logs/**', 'coverage/**'],
});
