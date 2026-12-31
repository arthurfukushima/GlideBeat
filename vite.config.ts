import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  // The build leaves the notices of the libraries out of the scripts, so they get a page of their own.
  build: { target: 'es2022', chunkSizeWarningLimit: 1100, license: { fileName: 'licenses.md' } },
  // Decoding a whole song takes a while when every core is busy with the other tests.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 20_000 },
});
