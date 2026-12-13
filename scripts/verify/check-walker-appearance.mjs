import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import * as T from 'three';
import * as esbuild from 'esbuild';
import { chromium } from 'playwright';
import { createWalker } from '../../src/exhibits/walker/model.js';
import { bundleOptions, copyPage } from '../build.mjs';

const verifyPort = process.argv.includes('--verify-port');
const baseline = new URL('../../.codex-tmp/walker-appearance-baseline/', import.meta.url);
const out = fileURLToPath(verifyPort ? new URL('复测/', baseline) : baseline);
const site = join(out, 'site');
await mkdir(site, { recursive: true });
const report = { portProbes: [], browser: [] };
const rig = createWalker();
rig.root.updateMatrixWorld(true);

// 在两侧开口的四条直边上，沿舱体局部负 Z 方向发射射线，避开三角形对角线。
for (const { pod, side } of rig.pods) {
  const mid = -0.0295 * side;
  const probes = [
    ['上', mid + 0.037, 2.157],
    ['下', mid - 0.031, 1.653],
    ['左', mid - 0.1425, 1.923],
    ['右', mid + 0.1425, 1.913],
  ];
  for (const [edge, x, y] of probes) {
    const origin = pod.localToWorld(new T.Vector3(x, y, 1));
    const dir = new T.Vector3(0, 0, -1).transformDirection(pod.matrixWorld);
    const hits = new T.Raycaster(origin, dir).intersectObject(pod, true);
    assert.ok(hits.length, '探针未命中模型');
    const front = hits.filter(hit => Math.abs(hit.distance - hits[0].distance) < 1e-6);
    const surfaces = [...new Set(front.map(hit => hit.object.name))];
    report.portProbes.push({ side, edge, local: [x, y, 1], distance: hits[0].distance, facesAtFront: front.length, surfaces });
  }
}
await copyPage(site);
await esbuild.build(bundleOptions(site, true));
const server = await esbuild.context({ stdin: { contents: '' }, write: false });
let browser;
try {
  const { port } = await server.serve({ servedir: site, host: '127.0.0.1', port: 0 });
  const channel = process.env.EXHIBIT_BROWSER_CHANNEL || (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined);
  browser = await chromium.launch({ channel, args: ['--enable-unsafe-swiftshader'] });
  for (const [name, width, height, mobile] of [['桌面', 1024, 651, false], ['手机', 390, 844, true]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto('http://127.0.0.1:' + port + '/walker.html?clip=static');
    const canvas = page.locator('#walker');
    await page.locator('#walker[data-ready="true"]').waitFor();
    for (const view of ['front', 'side', 'rear', 'top', 'hero']) {
      await page.locator('button[data-view="' + view + '"]').click();
      assert.equal(await canvas.getAttribute('data-view'), view);
    }
    for (const channel of ['clay', 'normal', 'beauty']) {
      await page.locator('#channel').selectOption(channel);
      assert.equal(await canvas.getAttribute('data-channel'), channel);
    }
    for (const desired of ['true', 'false']) {
      await page.locator('#wire').click();
      assert.equal(await canvas.getAttribute('data-wire'), desired);
    }
    await page.locator('#motion-clip').selectOption('stance');
    await page.waitForFunction(() => Number(document.querySelector('#motion-time').value) > 0);
    await page.locator('#motion-play').click();
    await page.locator('#motion-time').fill('2');
    assert.match(await page.locator('#motion-clock').innerText(), /^2\.0s/);
    await page.locator('#motion-reset').click();
    assert.equal(await canvas.getAttribute('data-clip'), 'static');
    assert.equal(await canvas.getAttribute('data-view'), 'hero');
    await page.evaluate(() => document.body.classList.add('capture'));
    await canvas.screenshot({ path: join(out, name + '参考机位.png') });
    if (!mobile) {
      for (const [label, eye, focus] of [
        ['端口', [2.05, 2.93, 3.7], [0.85, 1.9, 0.70]],
        ['顶盖', [-1.65, 4.60, -2.53], [0, 2, -0.32]],
      ]) {
        await page.evaluate(({eye, focus}) => {
          const {camera, controls} = window.__walkerDebug;
          camera.position.fromArray(eye);
          controls.target.fromArray(focus);
          controls.update();
        }, {eye, focus});
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        await canvas.screenshot({path: join(out, label + '近景.png')});
      }
    }
    assert.deepEqual(errors, []);
    report.browser.push({ name, width, height, views: 5, channels: 3, wire: true, playPauseSeekReset: true, errors });
    await page.close();
  }
} finally {
  await browser?.close();
  await server.dispose();
  await writeFile(join(out, verifyPort ? '复测结果.json' : '基线实测.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
if (verifyPort) {
  for (const probe of report.portProbes) {
    assert.equal(probe.facesAtFront, 1, '舱口存在重复面：' + probe.side + probe.edge);
    assert.deepEqual(probe.surfaces, ['翼舱装甲主壳']);
    assert.ok(Math.abs(probe.distance - 0.24) < 1e-6, '探针偏离了原来的前缘平面');
  }
}
