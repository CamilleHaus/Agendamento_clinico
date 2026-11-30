import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    // Fixed seed anchor (Monday 16/11/2026): the tests rely on the seed's exact dates.
    env: { SEED_ANCHOR_DATE: '2026-11-16' },
    include: ['**/*.e2e-spec.ts'],
  },
});
