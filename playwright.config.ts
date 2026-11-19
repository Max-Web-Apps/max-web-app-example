import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:5183';

export default defineConfig({
  testDir: './tests/browser',
  testMatch: '**/*.browser.ts',
  use: {
    baseURL: origin,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
  },
  webServer: {
    command: 'npm exec -- vite preview --host 127.0.0.1 --port 5183 --strictPort',
    url: origin + '/max-web-app-example/',
    reuseExistingServer: false,
  },
});
