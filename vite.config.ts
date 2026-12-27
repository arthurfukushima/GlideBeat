import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1100 },
  // Decoding a whole song takes a while when every core is busy with the other tests.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 20_000 },
});
