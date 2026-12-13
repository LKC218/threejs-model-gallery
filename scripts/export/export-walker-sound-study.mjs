import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { sampleWalk, WALK_BEAT, WALK_DURATION, WALK_START, WALK_STOP } from '../../src/exhibits/walker/walk.js';

const full = process.argv.includes('--full-mix');
const clip = full ? 'sequence' : 'walk';
const duration = full ? 33 : WALK_DURATION;
const out = resolve('交付/D350四足机甲/音色试听');
const cache = resolve('.codex-tmp');
await Promise.all([mkdir(cache, { recursive: true }), mkdir(out, { recursive: true })]);
const work = await mkdtemp(join(cache, 'walker-audio-'));
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const run = args => execFileSync(ffmpeg, ['-hide_banner', '-nostdin', '-y', ...args], {
  windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'],
});
const fps = 30, sampleRate = 48000;
const clips = ['原版基线', '甲版-克制工业感', '乙版-偏重电影感'];
const channel = process.env.EXHIBIT_BROWSER_CHANNEL || (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined);
const browser = await chromium.launch({ channel, args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 652 }, offline: true });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  const url = pathToFileURL(resolve('交付/D350四足机甲/D350四足机甲.html'));
  url.search = 'capture=1&time=0&clip=' + clip;
  await page.goto(url.href);
  await page.locator('#walker[data-ready="true"]').waitFor();

  const contacts = [];
  for (let beat = 0; beat < Math.round((WALK_STOP - WALK_START) / WALK_BEAT); beat++) {
    const lift = WALK_START + beat * WALK_BEAT;
    const land = WALK_START + (beat + 1) * WALK_BEAT;
    const leg = sampleWalk(lift + WALK_BEAT / 2).feet.findIndex(f => f.y > 0.01);
    assert.ok(leg >= 0);
    const spatial = await page.evaluate(({ land, leg }) => {
      const debug = window.__walkerDebug;
      debug.seek('walk', land);
      const positions = debug.rig.legs.map(l => l.footGroup.getWorldPosition(l.footGroup.position.clone()));
      const distances = positions.map(p => p.distanceTo(debug.camera.position));
      const pan = positions[leg].project(debug.camera).x * 0.75;
      return { pan, near: distances[leg] < distances.reduce((sum, n) => sum + n, 0) / 4 };
    }, { land, leg });
    contacts.push({ lift, land, leg, ...spatial });
  }
  assert.equal(contacts.length, 16);
  assert.deepEqual([contacts[0].land, contacts.at(-1).land], [1, 7]);

  // 只编码一次画面，所有样片直接复用该视频流。
  for (let i = 0; i < fps * duration; i++) {
    const frame = await page.evaluate(({clip, t}) => {
      window.__walkerDebug.seek(clip, t);
      return new Promise(done => requestAnimationFrame(() => done(document.querySelector('#walker').toDataURL('image/jpeg', 0.93).split(',')[1])));
    }, { clip, t: i / fps });
    await writeFile(join(work, String(i).padStart(3, '0') + '.jpg'), Buffer.from(frame, 'base64'));
  }
  const visual = join(work, 'picture.mp4');
  run(['-loglevel', 'error', '-framerate', String(fps), '-i', join(work, '%03d.jpg'), '-c:v', 'libx264', '-preset', 'fast',
    '-crf', '17', '-pix_fmt', 'yuv420p', visual]);

  const synth = full ? (await build({ entryPoints: ['src/exhibits/walker/audio.js'], bundle: true, write: false, format: 'esm' })).outputFiles[0].text
    : await readFile('src/exhibits/walker/walk-foley.js', 'utf8');
  for (const style of (full ? ['full'] : ['industrial', 'cinematic'])) {
    const bytes = await page.evaluate(async ({ style, synth, contacts, sampleRate, duration }) => {
      const ctx = new OfflineAudioContext(2, sampleRate * duration, sampleRate);
      {
        const moduleUrl = URL.createObjectURL(new Blob([synth], { type: 'text/javascript' }));
        try {
          const sounds = await import(moduleUrl);
          if (style === 'full') sounds.renderSoundtrack(ctx, 'sequence', event => contacts[event.index]);
          else sounds.renderWalkStudy(ctx, style, contacts, duration);
        } finally {
          URL.revokeObjectURL(moduleUrl);
        }
      }
      const rendered = await ctx.startRendering();
      const pcm = new Int16Array(rendered.length * 2);
      for (let ch = 0; ch < 2; ch++) {
        const samples = rendered.getChannelData(ch);
        let energy = 0;
        for (let j = 0; j < samples.length; j++) {
          // 浮点输出统一留出 6 dB 余量，导出时再按候选版整体响度校准。
          const v = samples[j] * 0.5;
          if (!Number.isFinite(v) || Math.abs(v) >= 1) throw Error('音频样本无效或超出范围');
          pcm[j * 2 + ch] = Math.round(v * 32767);
          energy += v * v;
        }
        if (energy < 1) throw Error('导出结果静音');
      }
      const raw = new Uint8Array(pcm.buffer);
      let binary = '';
      for (let j = 0; j < raw.length; j += 16384) binary += String.fromCharCode(...raw.subarray(j, j + 16384));
      return btoa(binary);
    }, { style, synth, contacts, sampleRate, duration });
    const raw = join(work, style + '.pcm');
    await writeFile(raw, Buffer.from(bytes, 'base64'));
    const input = ['-f', 's16le', '-ar', String(sampleRate), '-ac', '2', '-i', raw];
    // FFmpeg 将响度测量写到标准错误流。
    const measure = args => {
      const proc = spawnSync(ffmpeg, ['-hide_banner', ...args, '-vn', '-af', 'loudnorm=print_format=json', '-f', 'null', '-'],
        { encoding: 'utf8', windowsHide: true });
      if (proc.status !== 0) throw Error(proc.stderr);
      return JSON.parse(proc.stderr.match(/\{[^{}]*"input_i"[^{}]*\}/s)[0]);
    };
    const original = measure(input);
    // 全片沿用展台电平，仅抵消 PCM 转换余量；两份候选对齐试听响度。
    const gain = full ? 6.0206 : -22 - Number(original.input_i);
    const title = full ? '甲版-完整分镜' : clips[style === 'industrial' ? 1 : 2];
    const target = join(out, title + '.mp4');
    run(['-loglevel', 'error', '-i', visual, ...input, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', 'volume=' + gain + 'dB',
      '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', target]);
    const output = measure(['-i', target]);
    if (!full) assert.ok(Math.abs(Number(output.input_i) + 22) < 0.35);
    assert.ok(Number(output.input_tp) < -1);
    console.log(title, output.input_i + ' LUFS', output.input_tp + ' dBTP');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
