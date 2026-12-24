import { defineConfig, devices } from '@playwright/test'

const PORT = 8799
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, ...devices['Desktop Chrome'], viewport: { width: 1366, height: 860 }, trace: 'retain-on-failure' },
  webServer: {
    // Its own database, so tests never touch the games you play locally.
    command: `npx wrangler d1 migrations apply chess --local --persist-to .wrangler/e2e && npx wrangler dev --port ${PORT} --persist-to .wrangler/e2e --show-interactive-dev-session=false`,
    url: `http://localhost:${PORT}/icon.svg`,
    env: { CI: '1' },
    timeout: 60_000,
  },
})
