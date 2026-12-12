const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'npm start',
    url: 'http://127.0.0.1:3000/nism/v1/health',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: { MFA_REQUIRED: 'off', MFA_KEY: '00000000000000000000000000000000000000000000000000000000000000aa', ...process.env, USE_MOCK_DB: 'true' },
  },
});
