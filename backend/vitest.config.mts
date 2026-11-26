// Ensure NODE_ENV is set to 'test' before any config or modules load
process.env.NODE_ENV = 'test';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    env: {
      NODE_ENV: 'test',
    },
    // Discover all test files, but exclude setup files so they are never run as tests
    include: ['src/**/*.test.ts'],
    exclude: [
      'src/test/setup.ts',
      'node_modules/**',
    ],
    pool: 'forks',
    maxWorkers: 1,
    // Single authoritative per-file setup file
    setupFiles: ['src/test/setup.ts'],
  },
});
