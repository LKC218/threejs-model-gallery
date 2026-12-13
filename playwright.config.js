import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

const chrome =
  process.env.EXHIBIT_BROWSER_CHANNEL ||
  (process.platform === 'win32' && existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
    ? 'chrome'
    : undefined);
const port = Number(process.env.EXHIBIT_TEST_PORT || 4196);
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60000,
  workers: 1,
  reporter: 'list',
  retries: 0,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    channel: chrome,
    locale: 'zh-CN',
    screenshot: 'only-on-failure',
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  projects: [
    { name: '桌面', use: { viewport: { width: 1440, height: 950 }, deviceScaleFactor: 1 } },
    {
      name: '手机',
      use: {
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: `node scripts/site.mjs preview --port ${port}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    timeout: 30000,
  },
});
