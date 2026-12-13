import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { scores } from '../../src/exhibits/walker/sound-score.js';

const url = pathToFileURL(resolve('交付/D350四足机甲/D350四足机甲.html')).href;
const channel = process.env.EXHIBIT_BROWSER_CHANNEL || (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined);
const browser = await chromium.launch({ channel, args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ offline: true });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  // 在最终输出处取样，验证按钮确实控制声音。
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...args) {
      if (target === this.context.destination) {
        const meter = this.context.createAnalyser();
        connect.call(this, meter);
        window.readPeak = () => {
          const samples = new Float32Array(meter.fftSize);
          meter.getFloatTimeDomainData(samples);
          return samples.reduce((peak, v) => Math.max(peak, Math.abs(v)), 0);
        };
      }
      return connect.call(this, target, ...args);
    };
  });
  await page.goto(url);
  await page.locator('#walker[data-ready="true"]').waitFor();
  const sound = page.locator('#sound-toggle');
  const audible = () => page.waitForFunction(() => window.readPeak?.() > 0.005);
  const quiet = () => page.waitForFunction(() => window.readPeak() < 0.0001 && !window.__walkerDebug.audio.stats().timers);
  await sound.click();
  await audible();
  await page.locator('#motion-time').fill('20.4');
  await quiet();
  await page.locator('#motion-play').click();
  await audible();
  await sound.click();
  await quiet();
  await sound.click();
  await audible();
  await page.locator('#motion-clip').selectOption('idle');
  await audible();
  // 模拟页面可见性通知，验证调度器会撤销后台排程。
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await quiet();
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await audible();
  await page.locator('#motion-reset').click();
  await quiet();

  // 用真正的 Web Audio 节点加速渲染十轮。暂停离线时钟后，按当前采样位置驱动相同调度器。
  const bundle = await build({ entryPoints: ['src/exhibits/walker/audio.js'], write: false, bundle: true, format: 'iife', globalName: 'audioTest' });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const result = await page.evaluate(async () => {
    const rate = 24000, end = 330;
    const ctx = new OfflineAudioContext(2, (end + 0.25) * rate, rate);
    const NativeAudio = window.AudioContext;
    window.AudioContext = function () {
      return new Proxy(ctx, { get(target, key) {
        if (key === 'state') return 'running';
        const value = target[key];
        return typeof value === 'function' ? value.bind(target) : value;
      } });
    };
    const audio = window.audioTest.createWalkerAudio(({ leg }) => ({ near: leg % 2 === 0, pan: 0 }));
    const stats = [];
    try {
      await audio.unlock();
      audio.update('sequence', 0, true);
      let paused = ctx.suspend(0.1);
      const rendered = ctx.startRendering();
      for (let tick = 1; tick <= end * 10; tick++) {
        await paused;
        const time = tick / 10;
        if (tick % 330 === 0) stats.push(audio.stats());
        audio.update('sequence', time % 33, time < end);
        if (time < end) paused = ctx.suspend((tick + 1) / 10);
        await ctx.resume();
      }
      const buffer = await rendered;
      const data = buffer.getChannelData(0);
      const peak = (from, to) => data.subarray(Math.round(from * rate), Math.round(to * rate))
        .reduce((max, value) => Math.max(max, Math.abs(value)), 0);
      const onsets = Array.from({ length: 16 }, (_, i) => {
        const contact = 1 + i * 0.4;
        const from = Math.round((contact - 0.03) * rate);
        const index = data.subarray(from, from + Math.round(0.07 * rate)).findIndex(v => Math.abs(v) > 0.12);
        if (index < 0) throw Error('缺少落脚重音');
        return (from + index) / rate - contact;
      });
      return { stats, end: audio.stats(), tail: peak(end + 0.05, end + 0.25), onsets,
        peak: peak(0, end), contacts: Array.from({ length: 16 }, (_, i) => peak(1 + i * 0.4, 1.045 + i * 0.4)) };
    } finally {
      audio.stopAll();
      window.AudioContext = NativeAudio;
    }
  });
  result.stats.forEach((s, i) => {
    assert.equal(s.scheduled, (i + 1) * scores.sequence.events.length);
    assert.equal(s.timers, 1);
    assert.ok(s.activeSources <= 3, '循环末存在遗留瞬态音源');
  });
  assert.equal(result.end.timers, 0);
  assert.equal(result.end.activeSources, 0);
  assert.ok(result.contacts.every(peak => peak > 0.12));
  assert.ok(result.onsets.every(offset => Math.abs(offset) <= 1 / 30));
  assert.ok(result.peak < 1 && result.tail < 0.0001);
  assert.deepEqual(errors, []);
  console.log('离线展台开音、拖动、恢复、静音、换片、复位通过；十轮渲染结果', JSON.stringify(result));
} finally {
  await browser.close();
}
