import { defineConfig } from '@playwright/test';

const port = 4210;
export default defineConfig({
  testDir: 'tests/site',
  timeout: 150000,
  expect: { timeout: 12000 }, // three games in 3D at once keep a computer busy
  fullyParallel: true,
  workers: 3,
  reporter: 'line',
  use: { baseURL: process.env.HUB || `http://localhost:${port}`, viewport: { width: 1280, height: 800 }, launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] } },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: process.env.HUB ? undefined : { command: `node build.mjs --dev && node serve.mjs --port ${port} --site .test-site --fresh`, url: `http://localhost:${port}`, timeout: 120000, reuseExistingServer: true },
});
