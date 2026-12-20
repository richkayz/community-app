import { existsSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { defineConfig, devices } from '@playwright/test'

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const executablePath = existsSync(edgePath) ? edgePath : undefined

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    headless: true,
    launchOptions: executablePath ? { executablePath } : {},
    baseURL: 'http://127.0.0.1:5174',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node dist/src/server.js',
      cwd: '../backend',
      url: 'http://127.0.0.1:4010/api/health',
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NODE_ENV: 'development',
        PORT: '4010',
        TRUST_PROXY_HOPS: '0',
        CORS_ORIGINS: 'http://127.0.0.1:5174',
        AUTH_ACCESS_TOKEN_SECRET: randomBytes(48).toString('base64url'),
      },
    },
    {
      command: 'node ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5174 --strictPort --bypass-lock',
      cwd: '.',
      url: 'http://127.0.0.1:5174',
      reuseExistingServer: false,
      timeout: 120_000,
      env: { VITE_API_BASE_URL: 'http://127.0.0.1:4010' },
    },
  ],
})
