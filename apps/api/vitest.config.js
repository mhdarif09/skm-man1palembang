import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    globalSetup: ['./tests/global-setup.js'],
    // Integration tests share one database — run them sequentially.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'fatal',
      // Route-level login limit is raised so integration tests are not capped;
      // the app-level per-username throttle (AUTH_THROTTLE_MAX, default 5) stays
      // at its real value and is what the throttle test exercises.
      RATE_LIMIT_AUTH_PER_MIN: '500',
      RATE_LIMIT_ADMIN_PER_MIN: '5000',
    },
  },
});
