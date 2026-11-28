import { defineConfig } from 'vitest/config';
export default defineConfig({
  resolve: { alias: { '@coderline/alphatab': '@coderline/alphatab/core' } },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
