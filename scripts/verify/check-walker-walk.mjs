import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { WALK_START, WALK_BEAT } from '../../src/exhibits/walker/walk.js';

const dir = resolve(process.argv[2] ?? '交付/D350四足机甲');
const url = pathToFileURL(join(dir, 'D350四足机甲.html')).href;
const evidence = resolve('.codex-tmp/walker-walk');
await mkdir(evidence, { recursive: true });
const chrome = existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined;
const browser = await chromium.launch({ channel: process.env.EXHIBIT_BROWSER_CHANNEL || chrome, args: ['--enable-unsafe-swiftshader'] });
try {
  for (const [label, width, height] of [['桌面', 1024, 651], ['手机', 390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height }, offline: true });
    const page = await context.newPage();
    const errors = [], external = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { if (/^https?:/.test(r.url())) external.push(r.url()); });
    await page.goto(url);
    const slider = page.locator('#motion-time');
    const phases = page.locator('#motion-phase');
    await page.locator('#walker[data-ready="true"][data-clip="sequence"]').waitFor();
    assert.equal(await slider.getAttribute('max'), '33');

    if (label === '桌面') {
      // 在真实时钟上跨过第八秒并完整播放到下一轮。
      for (const phase of ['四足行进', '定场唤醒', '发射舱展开', '合舱归位', '移重起步']) {
        await page.waitForFunction(p => document.querySelector('#motion-phase').textContent === p, phase, { timeout: 20000 });
      }
    }
    await page.locator('#motion-clip').selectOption('walk');
    assert.equal(await slider.getAttribute('max'), '8');
    await slider.fill('2.125');
    assert.equal(await page.locator('#motion-play').textContent(), '播放');
    assert.equal(await phases.textContent(), '四足行进');
    await page.locator('button[data-view="side"]').click();
    await page.locator('#resume-tour').click();
    assert.equal(await page.locator('#walker').getAttribute('data-view'), 'walk');
    const controlsFit = await page.evaluate(() =>
      [...document.querySelectorAll('footer button, #motion-player button, #motion-time')].every(el => {
        const rect = el.getBoundingClientRect();
        return el.hidden || (rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight);
      }));
    assert.ok(controlsFit, label + '播放或机位控件超出视口');
    await page.screenshot({ path: join(evidence, label + '行走.png') });

    if (label === '桌面') {
      const panels = [];
      await page.evaluate(() => document.body.classList.add('capture'));
      for (const [beat, [leg, name]] of [[2, '左后'], [0, '左前'], [3, '右后'], [1, '右前']].entries()) {
        const time = WALK_START + (beat + 0.42) * WALK_BEAT;
        await page.evaluate(t => window.__walkerDebug.seek('walk', t), time);
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        const mark = await page.evaluate(i => {
          const { camera, rig } = window.__walkerDebug;
          const foot = rig.legs[i].footGroup;
          const p = foot.getWorldPosition(foot.position.clone()).project(camera);
          return [(1 + p.x) / 2, (1 - p.y) / 2];
        }, leg);
        const b64 = (await page.screenshot()).toString('base64');
        panels.push({ b64, mark, title: name + '抬步　' + time.toFixed(2) + ' 秒' });
      }
      const sheet = await page.evaluate(async items => {
        const w = 528, h = 336, band = 36;
        const canvas = document.createElement('canvas');
        canvas.width = 2 * w;
        canvas.height = 2 * (h + band);
        const g = canvas.getContext('2d');
        g.fillStyle = '#161a18'; g.fillRect(0, 0, canvas.width, canvas.height);
        for (const [i, { b64, mark, title }] of items.entries()) {
          const img = new Image();
          img.src = 'data:image/png;base64,' + b64;
          await img.decode();
          const x = i % 2 * w, y = Math.floor(i / 2) * (h + band);
          g.fillStyle = '#d8e5da'; g.font = '16px "Microsoft YaHei",sans-serif';
          g.fillText(title, x + 14, y + 25);
          g.drawImage(img, x, y + band, w, h);
          g.strokeStyle = '#ff9b58'; g.lineWidth = 2;
          const footX = x + mark[0] * w, footY = y + band + mark[1] * h;
          g.beginPath(); g.moveTo(footX - 10, footY + 8); g.lineTo(footX + 10, footY + 8); g.stroke();
        }
        return canvas.toDataURL('image/png').split(',')[1];
      }, panels);
      await writeFile(join(dir, '四足行进分镜.png'), Buffer.from(sheet, 'base64'));
      await page.evaluate(() => document.body.classList.remove('capture'));
    }
    await page.locator('#motion-clip').selectOption('sequence');
    await slider.fill('19.9');
    const phase = await phases.textContent();
    await page.locator('#motion-clip').selectOption('salvo');
    await slider.fill('11.9');
    assert.equal(await phases.textContent(), phase);
    await page.locator('#motion-reset').click();
    await page.locator('#walker[data-clip="static"][data-view="hero"]').waitFor();
    const staticSample = pathToFileURL(join(dir, '外观样件', '四足机甲外观样件.html')).href;
    await page.goto(staticSample);
    await page.locator('#walker[data-ready="true"][data-clip="static"]').waitFor();
    await page.locator('#motion-clip').selectOption('walk');
    await page.waitForFunction(() => document.querySelector('#motion-time').valueAsNumber > 0.1);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    console.log(label + '离线播放、拖动、接管运镜和静态样件检查通过。');
    await context.close();
  }
} finally {
  await browser.close();
}
