import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { chromium } from 'playwright';
import * as esbuild from 'esbuild';
import { buildProduction } from '../build.mjs';
import { takeoffDuration, cycleDuration } from '../../src/exhibits/vc25b/content/flight.js';

// 通过正式页面逐帧取样，编码速度不影响交付影片里的时间和姿态。
async function encoderPath() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  const cache = resolve(dirname(chromium.executablePath()), '../..');
  const folders = existsSync(cache) ? await readdir(cache) : [];
  for (const folder of folders.filter(name => name.startsWith('ffmpeg-')).sort().reverse()) {
    const binary = process.platform === 'win32' ? 'ffmpeg-win64.exe' : process.platform === 'darwin' ? 'ffmpeg-mac' : 'ffmpeg-linux';
    const path = join(cache, folder, binary);
    if (existsSync(path)) return path;
  }
  return 'ffmpeg';
}

async function exportClip(page, encoder, name, duration, speed) {
  const directory = resolve('交付/飞行演示');
  await mkdir(directory, { recursive: true });
  const target = join(directory, name + '.webm');
  const temporary = join(directory, name + '.' + process.pid + '.webm');
  const fps = 20;
  const slider = page.getByRole('slider', { name: '飞行演示时间' });
  // 逐帧导出采用编码帧间隔，半速取样也能读到两个界面刻度之间的姿态。
  await slider.evaluate(input => { input.step = 'any'; });
  const frame = page.locator('#stage');
  await frame.scrollIntoViewIfNeeded();
  const box = await frame.boundingBox();
  const clip = { x: Math.ceil(box.x), y: Math.ceil(box.y),
    width: Math.floor(box.width / 2) * 2, height: Math.floor(box.height / 2) * 2 };
  const child = spawn(encoder, ['-hide_banner', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg',
    '-r', String(fps), '-i', 'pipe:0', '-c:v', 'libvpx', '-b:v', '1900k', '-pix_fmt', 'yuv420p',
    '-threads', '3', '-deadline', 'realtime', '-cpu-used', '5', '-y', temporary],
    { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true });
  const done = once(child, 'close');
  let ioError;
  child.stdin.on('error', error => { ioError = error; });
  try {
    const count = Math.round(duration * fps / speed);
    for (let i = 0; i <= count; i++) {
      if (ioError) throw ioError;
      await slider.fill(String(Math.min(duration, i * speed / fps)));
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const bytes = await page.screenshot({ clip, type: 'jpeg', quality: 88 });
      await new Promise((ok, fail) => child.stdin.write(bytes, err => err ? fail(err) : ok()));
    }
    child.stdin.end();
    const [code] = await done;
    if (code !== 0) throw Error('视频编码失败，退出码 '+code);
    await rename(temporary, target);
    console.log('已导出 '+target);
  } finally {
    if (child.exitCode === null && !child.killed) child.kill();
    await rm(temporary, {force:true});
  }
}

await buildProduction();
const context = await esbuild.context({stdin:{contents:''},write:false});
let browser;
try {
  const {port} = await context.serve({servedir:'dist',host:'127.0.0.1',port:0});
  const channel = process.env.EXHIBIT_BROWSER_CHANNEL ||
    (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined);
  browser = await chromium.launch({channel, args:['--enable-unsafe-swiftshader']});
  const page = await browser.newPage({ viewport:{width:1280,height:900}, locale:'zh-CN' });
  await page.goto('http://127.0.0.1:'+port);
  await page.locator('#plane[data-ready=true]').waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.locator('button[data-mode=flight]').click();
  const encoder = await encoderPath();
  await exportClip(page,encoder,'起飞至稳定航迹',takeoffDuration,1);
  await page.locator('[data-flight-mode=gear]').click();
  await exportClip(page,encoder,'左翼主起落架收放慢放',cycleDuration,0.5);
} finally {
  await browser?.close();
  await context.dispose();
}
