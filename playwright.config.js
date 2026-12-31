import { defineConfig } from '@playwright/test';

const port = 4210, noMail = 4211; // the second one runs as if the hub couldn't send email, like the one online
export default defineConfig({
  testDir: 'tests/site',
  timeout: 150000,
  expect: { timeout: 12000 }, // three games in 3D at once keep a computer busy
  fullyParallel: true,
  workers: 3,
  reporter: 'line',
  use: { baseURL: process.env.HUB || `http://localhost:${port}`, viewport: { width: 1280, height: 800 }, launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] } },
  projects: [
    { name: 'chromium', testIgnore: /username/, use: { browserName: 'chromium' } },
    { name: 'no-mail', testMatch: /username/, use: { browserName: 'chromium', baseURL: process.env.HUB_NO_MAIL || `http://localhost:${noMail}` } },
  ],
  webServer: process.env.HUB ? undefined : [
    { command: `node build.mjs --dev && node serve.mjs --port ${port} --site .test-site --fresh`, url: `http://localhost:${port}`, timeout: 120000, reuseExistingServer: true },
    { command: `node serve.mjs --port ${noMail} --site .test-site --fresh --no-mail`, url: `http://localhost:${noMail}`, timeout: 120000, reuseExistingServer: true },
  ],
});
