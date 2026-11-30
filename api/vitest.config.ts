import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    // Fixed seed anchor (Monday 16/11/2026): the tests rely on the seed's exact dates.
    env: { SEED_ANCHOR_DATE: '2026-11-16' },
    include: ['**/*.spec.ts'],
  },
});
