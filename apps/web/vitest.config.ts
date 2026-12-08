import { defineConfig } from 'vitest/config';

// Unit tests for small browser helpers (no DOM, no Next.js). Page behaviour is covered by Playwright (e2e/).
export default defineConfig({
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1') } },
  test: { environment: 'node', include: ['test/**/*.test.ts'] },
});
