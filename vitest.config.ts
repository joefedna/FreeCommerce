import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The tests run the Worker in Miniflare themselves, so they do not need the plugins of vite.config.ts.
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '') } },
  test: { include: ['test/**/*.test.ts'] },
});
