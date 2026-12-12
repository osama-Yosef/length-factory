import path from 'node:path';

import { defineConfig } from 'vitest/config';

// Unit tests only; tests/e2e is Playwright's (`npm run test:e2e`).
export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
});
