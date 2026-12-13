import { test, expect } from '@playwright/test';
import { exhibits } from '../../exhibits.config.mjs';

test('总览页包含全部展台入口且无运行时报错', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('response', r => {
    if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`);
  });
  await page.goto('/gallery.html');
  for (const exhibit of exhibits) {
    await expect(page.locator(`a.card[href="./${exhibit.html}"]`)).toBeVisible();
  }
  expect(errors).toEqual([]);
});

for (const exhibit of exhibits) {
  test(`展台 ${exhibit.slug}（${exhibit.html}）首屏就绪且无资源或脚本报错`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('response', r => {
      if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`);
    });
    await page.goto(`/${exhibit.html}`);
    await expect(page.locator('[data-ready="true"]')).toBeVisible({ timeout: 25000 });
    const canvasOk = await page.evaluate(() => {
      const c = document.querySelector('canvas');
      return Boolean(c && c.width > 0 && c.height > 0);
    });
    expect(canvasOk).toBe(true);
    expect(errors).toEqual([]);
  });
}
