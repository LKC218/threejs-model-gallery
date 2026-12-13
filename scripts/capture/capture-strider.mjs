import { chromium } from 'playwright';
import * as esbuild from 'esbuild';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { buildProduction } from '../build.mjs';

async function startOffline(encodedScript) {
  const status = document.getElementById('status');
  if (typeof DecompressionStream !== 'function') {
    status.textContent = '请使用支持本地解压的新版 Chrome 或 Edge 打开展台。';
    return;
  }
  try {
    const bytes = Uint8Array.from(atob(encodedScript), c => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const script = document.createElement('script');
    script.textContent = await new Response(stream).text();
    document.body.append(script);
  } catch (error) {
    status.textContent = '展台数据解压失败，请重新获取完整的 HTML 文件。';
    console.error(error);
  }
}

const { values } = parseArgs({
  options: {
    reference: { type: 'string', default: 'docs/参考图/自律行者/TRA自律行者_概念图_主参考.png' },
    out: { type: 'string', default: '交付/TRA自律行者' },
    quick: { type: 'boolean', default: false },
  },
});

const out = resolve(values.out);
const refBytes = existsSync(values.reference) ? await readFile(values.reference) : null;
const deliverables = new Map();
const errors = [];

await buildProduction();
const server = await esbuild.context({ stdin: { contents: '' }, write: false });
let browser;

try {
  const { port } = await server.serve({ servedir: 'dist', host: '127.0.0.1', port: 0 });
  const channel =
    process.env.EXHIBIT_BROWSER_CHANNEL ||
    (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined);
  browser = await chromium.launch({ channel, args: ['--enable-unsafe-swiftshader'] });

  // 与 2000×1273 参考图保持严格同宽高比 (1.5711:1 -> 1100×700)
  const heroW = 1100;
  const heroH = 700;
  const page = await browser.newPage({ viewport: { width: heroW, height: heroH }, deviceScaleFactor: 1, locale: 'zh-CN' });
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  const base = `http://127.0.0.1:${port}/strider.html`;
  await page.goto(`${base}?capture=1&part=scene&view=hero`);
  await page.locator('#strider[data-ready="true"]').waitFor();

  async function take(opts) {
    await page.evaluate(cfg => {
      window.__STRIDER_DEBUG__.setView(cfg);
      return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    }, opts);
    return page.screenshot({ type: 'png' });
  }

  // 1. 主参考机位 + 黑屏近景 + 接口舱近景 + 背面结构
  const hero = await take({ part: 'scene', view: 'hero', channel: 'beauty', wire: false });
  deliverables.set('参考机位.png', hero);
  deliverables.set('黑屏近景.png', await take({ part: 'scene', view: 'screen', channel: 'beauty', wire: false }));
  deliverables.set('接口舱近景.png', await take({ part: 'scene', view: 'bay', channel: 'beauty', wire: false }));
  deliverables.set('背面结构.png', await take({ part: 'scene', view: 'rear', channel: 'beauty', wire: false }));

  // 2. 参考图、同机位成片与 50% 叠图三栏对照
  if (refBytes) {
    const compareSheet = await page.evaluate(
      async ({ reference, render, pw, ph }) => {
        const load = url =>
          new Promise((ok, fail) => {
            const img = new Image();
            img.onload = () => ok(img);
            img.onerror = fail;
            img.src = url;
          });
        const [ref, shot] = await Promise.all([load(reference), load(render)]);
        const cap = 42;
        const canvas = document.createElement('canvas');
        canvas.width = pw * 3;
        canvas.height = ph + cap;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#1b2017';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.font = '600 22px "Microsoft YaHei", sans-serif';
        const titles = ['原始概念参考图', 'Three.js 同机位成片', '50% 半透明叠图核对'];
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = '#edf2e8';
          ctx.fillText(titles[i], i * pw + 18, 29);
        }
        ctx.drawImage(ref, 0, cap, pw, ph);
        ctx.drawImage(shot, pw, cap, pw, ph);
        ctx.drawImage(ref, pw * 2, cap, pw, ph);
        ctx.globalAlpha = 0.5;
        ctx.drawImage(shot, pw * 2, cap, pw, ph);
        ctx.globalAlpha = 1;
        return canvas.toDataURL('image/png').split(',')[1];
      },
      {
        reference: `data:image/png;base64,${refBytes.toString('base64')}`,
        render: `data:image/png;base64,${hero.toString('base64')}`,
        pw: heroW,
        ph: heroH,
      },
    );
    deliverables.set('参考图与成片对照.png', Buffer.from(compareSheet, 'base64'));
  }

  if (!values.quick) {
    // 3. 九种显示通道与线框对照图版
    await page.setViewportSize({ width: 960, height: 610 });
    const channelSpec = [
      { ch: 'beauty', wire: true, label: '成片叠加线框' },
      { ch: 'clay', wire: false, label: '白模（中性哑光）' },
      { ch: 'albedo', wire: false, label: '基础色' },
      { ch: 'normal', wire: false, label: '法线' },
      { ch: 'roughness', wire: false, label: '粗糙度' },
      { ch: 'metalness', wire: false, label: '金属度' },
      { ch: 'ao', wire: false, label: '环境遮蔽' },
      { ch: 'depth', wire: false, label: '深度' },
      { ch: 'wire', wire: false, label: '纯线框' },
    ];
    const panels = [];
    for (const item of channelSpec) {
      const shot = await take({ part: 'scene', view: 'hero', channel: item.ch, wire: item.wire });
      panels.push({ label: item.label, image: shot.toString('base64') });
    }
    const channelSheet = await page.evaluate(async panels => {
      const w = 480,
        h = 305,
        cap = 40;
      const canvas = document.createElement('canvas');
      canvas.width = w * 3;
      canvas.height = (h + cap) * 3;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#191e16';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = '600 19px "Microsoft YaHei", sans-serif';
      for (const [i, panel] of panels.entries()) {
        const img = new Image();
        img.src = 'data:image/png;base64,' + panel.image;
        await img.decode();
        const x = (i % 3) * w;
        const y = Math.floor(i / 3) * (h + cap);
        ctx.fillStyle = '#edf2e8';
        ctx.fillText(panel.label, x + 14, y + 27);
        ctx.drawImage(img, x, y + cap, w, h);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, panels);
    deliverables.set('渲染通道与线框.png', Buffer.from(channelSheet, 'base64'));

    // 3b. 六幕部署与 EMP 空间扭曲分镜验收图版（退缆 -> 液压起身立腿 -> 高姿大步走 -> 大幅降姿锚定 -> 过载内吸 -> EMP 空间折射扭曲）
    await page.setViewportSize({ width: 1100, height: 700 });
    const empShots = [
      { t: 0.72, label: '0.72s · 解锁退缆（黑缆软落工位）' },
      { t: 2.25, label: '2.25s · 液压起身立腿（+23cm X型高站姿）' },
      { t: 4.42, label: '4.42s · 高姿提髋大步走动至目标点' },
      { t: 8.45, label: '8.45s · 暴降 34cm 重装低姿锚定部署' },
      { t: 10.55, label: '10.55s · 全机过载点亮与临界空间内吸' },
      { t: 11.03, label: '11.03s · EMP 电磁脉冲与空间折射扭曲' },
    ];
    const empPanels = [];
    for (const item of empShots) {
      await page.evaluate(sec => {
        window.__STRIDER_DEBUG__.setView({ part: 'scene', view: 'hero', channel: 'beauty', wire: false, effects: true });
        window.__STRIDER_DEBUG__.seekAnimation('emp', sec, { follow: true });
        return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      }, item.t);
      const shot = await page.screenshot({ type: 'png' });
      empPanels.push({ label: item.label, image: shot.toString('base64') });
      if (item.t === 11.03) deliverables.set('EMP空间扭曲峰值.png', shot);
    }
    const empSheet = await page.evaluate(async panels => {
      const w = 640,
        h = 407,
        cap = 40;
      const canvas = document.createElement('canvas');
      canvas.width = w * 3;
      canvas.height = (h + cap) * 2;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#171c14';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = '600 20px "Microsoft YaHei", sans-serif';
      for (const [i, panel] of panels.entries()) {
        const img = new Image();
        img.src = 'data:image/png;base64,' + panel.image;
        await img.decode();
        const x = (i % 3) * w;
        const y = Math.floor(i / 3) * (h + cap);
        ctx.fillStyle = '#edf2e8';
        ctx.fillText(panel.label, x + 16, y + 27);
        ctx.drawImage(img, x, y + cap, w, h);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, empPanels);
    deliverables.set('EMP部署与空间扭曲分镜.png', Buffer.from(empSheet, 'base64'));

    // 3c. 立姿高步态对比验收四格图版（静姿低伏 vs 立腿高站 vs 高抬前右腿迈步 vs 正侧高姿轮廓）
    const walkCompare = [
      { kind: 'static', view: 'hero', label: '对比基准 · 默认低伏充能态（y = 0）' },
      { kind: 'walk', t: 0.40, view: 'hero', label: '立姿行走 · 前右腿提髋高抬 15.5cm' },
      { kind: 'walk', t: 1.20, view: 'side', label: '立姿行走正侧视 · X型四足挺立离地间隙' },
      { kind: 'emp', t: 8.45, view: 'hero', label: '目标部署 · 外展压低至 -11cm（落差 34cm）' },
    ];
    const walkPanels = [];
    for (const item of walkCompare) {
      await page.evaluate(cfg => {
        if (cfg.kind === 'static') {
          window.__STRIDER_DEBUG__.restoreStatic(false);
          window.__STRIDER_DEBUG__.setView({ part: 'scene', view: cfg.view, channel: 'beauty', wire: false, effects: true });
        } else {
          window.__STRIDER_DEBUG__.setView({ part: 'scene', view: cfg.view, channel: 'beauty', wire: false, effects: true });
          window.__STRIDER_DEBUG__.seekAnimation(cfg.kind, cfg.t, { follow: cfg.view === 'hero' });
        }
        return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      }, item);
      const shot = await page.screenshot({ type: 'png' });
      walkPanels.push({ label: item.label, image: shot.toString('base64') });
    }
    const walkSheet = await page.evaluate(async panels => {
      const w = 680,
        h = 433,
        cap = 40;
      const canvas = document.createElement('canvas');
      canvas.width = w * 2;
      canvas.height = (h + cap) * 2;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#171c14';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = '600 20px "Microsoft YaHei", sans-serif';
      for (const [i, panel] of panels.entries()) {
        const img = new Image();
        img.src = 'data:image/png;base64,' + panel.image;
        await img.decode();
        const x = (i % 2) * w;
        const y = Math.floor(i / 2) * (h + cap);
        ctx.fillStyle = '#edf2e8';
        ctx.fillText(panel.label, x + 16, y + 27);
        ctx.drawImage(img, x, y + cap, w, h);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, walkPanels);
    deliverables.set('立姿高步态行走对比.png', Buffer.from(walkSheet, 'base64'));
    await page.evaluate(() => window.__STRIDER_DEBUG__.restoreStatic(false));

    // 4. 交互界面与单体四视图
    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto(`${base}?part=scene&view=hero`);
    await page.locator('#strider[data-ready="true"]').waitFor();
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    deliverables.set('交互展台界面.png', await page.screenshot({ type: 'png' }));

    await page.setViewportSize({ width: 1400, height: 900 });
    await page.getByRole('button', { name: '四视图检视' }).click();
    await page.locator('#four-view-modal:not([hidden])').waitFor();
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    deliverables.set('单体四视图.png', await page.screenshot({ type: 'png' }));

    // 5. 打包离线单文件 HTML（全内联 CSS + gzip 压缩 JS + 字体 dataurl）
    const packed = await esbuild.build({
      entryPoints: ['src/exhibits/strider/main.js'],
      outdir: 'viewer',
      write: false,
      bundle: true,
      minify: true,
      format: 'iife',
      target: 'es2022',
      loader: { '.woff2': 'dataurl' },
      legalComments: 'inline',
    });
    const inlineCss = packed.outputFiles.find(file => file.path.endsWith('.css')).text;
    const scriptBytes = packed.outputFiles.find(file => file.path.endsWith('.js')).contents;
    const compressedScript = gzipSync(scriptBytes, { level: 9 }).toString('base64');
    const [template, threeLicense, fontLicense] = await Promise.all([
      readFile('pages/strider.html', 'utf8'),
      readFile('node_modules/three/LICENSE', 'utf8'),
      readFile('node_modules/@fontsource/barlow-condensed/LICENSE', 'utf8'),
    ]);
    const portable = template
      .replace('<link rel="stylesheet" href="./strider.css">', () => `<style>${inlineCss}</style>`)
      .replace(
        '<script type="module" src="./strider.js"></script>',
        () => `<script>(${startOffline.toString()})("${compressedScript}");</script>`,
      )
      .replace('</html>', () => `<!--\n${threeLicense}\n${fontLicense}\n-->\n</html>`);
    deliverables.set('TRA自律行者展台.html', portable);
  }

  await mkdir(out, { recursive: true });
  for (const [name, data] of deliverables) {
    await writeFile(join(out, name), data);
  }

  if (!values.quick) {
    // 6. 断网验证离线单文件 HTML 的全功能交互
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(join(out, 'TRA自律行者展台.html')).href);
    await page.locator('#strider[data-ready="true"]').waitFor();
    for (const view of ['front', 'side', 'rear', 'top', 'screen', 'bay', 'hero']) {
      await page.locator(`button[data-view="${view}"]`).click();
      await page.locator(`#strider[data-view="${view}"]`).waitFor();
    }
    for (const part of ['hull', 'chassis', 'scene']) {
      await page.locator(`button[data-part="${part}"]`).click();
      await page.locator(`#strider[data-part="${part}"]`).waitFor();
    }
    await page.getByRole('combobox', { name: '显示通道' }).selectOption('clay');
    await page.locator('#strider[data-channel="clay"]').waitFor();
    await page.getByRole('button', { name: '叠加线框' }).click();
    await page.locator('#strider[data-wire="true"]').waitFor();
    await page.getByRole('combobox', { name: '显示通道' }).selectOption('beauty');
    await page.getByRole('button', { name: '叠加线框' }).click();

    // 验证三段动画切换、播放、暂停、切通道不改镜头与静态复位全链路
    await page.locator('button[data-clip="walk"]').click();
    await page.locator('#anim-play').click();
    await page.waitForTimeout(300);
    await page.locator('#anim-play').click();
    await page.locator('button[data-clip="emp"]').click();
    await page.locator('#anim-play').click();
    await page.waitForTimeout(350);
    await page.locator('#anim-play').click();
    const camBefore = await page.evaluate(() => window.__STRIDER_DEBUG__.getState().cameraPos);
    await page.getByRole('combobox', { name: '显示通道' }).selectOption('normal');
    await page.locator('#strider[data-channel="normal"]').waitFor();
    await page.getByRole('button', { name: '叠加线框' }).click();
    await page.getByRole('button', { name: '叠加线框' }).click();
    await page.getByRole('combobox', { name: '显示通道' }).selectOption('beauty');
    const camAfter = await page.evaluate(() => window.__STRIDER_DEBUG__.getState().cameraPos);
    if (camBefore.some((v, idx) => Math.abs(v - camAfter[idx]) > 1e-3)) {
      throw new Error(`运动定格切换通道后机位漂移: ${camBefore} -> ${camAfter}`);
    }
    await page.locator('#anim-reset').click();
    await page.locator('#strider[data-anim="static"]').waitFor();

    await page.getByRole('button', { name: '四视图检视' }).click();
    await page.locator('#four-view-modal:not([hidden])').waitFor();
    await page.getByRole('button', { name: '关闭（Esc）' }).click();
  }

  if (errors.length) throw new Error(errors.join('\n'));
  console.log(values.quick ? '快速对照截图已完成。' : '已生成 TRA 自律行者验收图版与离线单文件，并完成断网交互验证。');
} finally {
  await browser?.close();
  await server.dispose();
}
