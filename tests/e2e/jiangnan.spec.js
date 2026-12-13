import { test, expect } from '@playwright/test';

test('江南雨巷可边走边转头，松开后停步，支持复位与环境声开关', async ({ page, hasTouch }) => {
  test.setTimeout(150000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  // The smoke test covers the full desktop viewport. Bound the cost of software rendering here.
  if (!hasTouch) await page.setViewportSize({ width: 720, height: 450 });
  await page.goto('/jiangnan.html');
  await expect(page.locator('#street[data-ready="true"]')).toBeVisible({ timeout: 60000 });
  const stats = () => page.evaluate(() => window.jiangnan.stats());
  const start = await stats();
  const sound = page.getByRole('button', { name: '环境声' });
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'true', { timeout: 15000 });

  let release;
  if (hasTouch) {
    const session = await page.context().newCDPSession(page);
    const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', [{ id: 1, x: 85, y: 610 }, { id: 2, x: 330, y: 460 }]);
    await touch('touchMove', [{ id: 1, x: 85, y: 540 }, { id: 2, x: 225, y: 430 }]);
    await expect(page.locator('#pad')).toBeVisible();
    release = () => touch('touchEnd', []);
  } else {
    await page.mouse.move(470, 230);
    await page.mouse.down();
    await page.keyboard.down('w');
    await page.mouse.move(365, 200);
    release = async () => {
      await page.keyboard.up('w');
      await page.mouse.up();
    };
  }
  // Require actual animation frames while both inputs are held.
  await page.waitForFunction(({ position, heading }) => {
    const now = window.jiangnan.stats();
    return now.position[2] < position[2] - .24 && now.heading > heading + .22;
  }, start, { timeout: 30000 });
  await release();
  if (hasTouch) await expect(page.locator('#pad')).toBeHidden();

  // Advance the simulation past braking, then test for residual walking independently of FPS.
  const drift = await page.evaluate(() => {
    const street = window.jiangnan;
    street.advance(.55);
    const [x, , z] = street.stats().position;
    street.advance(.3);
    const [x2, , z2] = street.stats().position;
    return Math.hypot(x2 - x, z2 - z);
  });
  expect(drift).toBeLessThan(.01);
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false', { timeout: 15000 });
  await page.getByRole('button', { name: '操作说明' }).click();
  await page.getByRole('button', { name: '回到巷口' }).click();
  const home = await stats();
  expect(home.position).toEqual(start.position);
  expect(home.heading).toBeCloseTo(start.heading, 5);
  expect(errors).toEqual([]);
});
