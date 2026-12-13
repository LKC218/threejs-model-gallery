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
    reference: { type: 'string', default: 'docs/参考图/冷却液排放工具/接液盆_图1_主参考.jpg' },
    out: { type: 'string', default: '交付/冷却液排放工具' },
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
  const channel = process.env.EXHIBIT_BROWSER_CHANNEL
    || (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined);
  browser = await chromium.launch({ channel, args: ['--enable-unsafe-swiftshader'] });

  const page = await browser.newPage({ viewport: { width: 1200, height: 1200 }, deviceScaleFactor: 1, locale: 'zh-CN' });
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });

  const base = `http://127.0.0.1:${port}/coolant.html`;

  async function enter(query = '') {
    await page.goto(`${base}?capture=1&${query}`);
    await page.locator('#coolant[data-ready="true"]').waitFor();
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  }

  async function take(query) {
    await enter(query);
    return page.screenshot({ type: 'png' });
  }

  // 1. 接液盆与图1同机位三栏对照图（1:1 方形画幅与图1完全一致）
  const panHero = await take('part=pan&view=ref');
  const panGray = await take('part=pan&view=ref&mode=blockout');
  const panMatte = await take('part=pan&view=ref&mode=matte');
  deliverables.set('接液盆参考机位.png', panHero);

  if (refBytes) {
    const compareSheet = await page.evaluate(async ({ images }) => {
      const pics = await Promise.all(images.map(url => new Promise((ok, fail) => {
        const img = new Image();
        img.onload = () => ok(img);
        img.onerror = fail;
        img.src = url;
      })));
      const panel = 720;
      const caption = 48;
      const canvas = document.createElement('canvas');
      canvas.width = panel * 3;
      canvas.height = panel + caption;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#1f2825';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const drawTitle = (x, text) => {
        ctx.font = '600 22px "Microsoft YaHei", sans-serif';
        ctx.fillStyle = '#eff6f2';
        ctx.fillText(text, x + 18, 32);
      };
      drawTitle(0, '图1 原始参考');
      drawTitle(panel, '三维模型成片（同机位）');
      drawTitle(panel * 2, '轮廓叠图（青线为三维外缘）');

      ctx.drawImage(pics[0], 0, caption, panel, panel);
      ctx.drawImage(pics[1], panel, caption, panel, panel);
      ctx.drawImage(pics[0], panel * 2, caption, panel, panel);

      // 利用 matte 遮罩提取三维外缘青线叠加到参考图上
      const layer = document.createElement('canvas');
      layer.width = panel;
      layer.height = panel;
      const lc = layer.getContext('2d', { willReadFrequently: true });
      lc.drawImage(pics[3], 0, 0, panel, panel);
      const mask = lc.getImageData(0, 0, panel, panel);
      lc.drawImage(pics[2], 0, 0, panel, panel);
      const overlay = lc.getImageData(0, 0, panel, panel);
      for (let y = 1; y < panel - 1; y++) {
        for (let x = 1; x < panel - 1; x++) {
          const idx = (y * panel + x) * 4;
          const inside = mask.data[idx] > 120;
          overlay.data[idx + 3] = inside ? 56 : 0;
          if (inside && (
            mask.data[idx - 8] < 120 || mask.data[idx + 8] < 120
            || mask.data[idx - panel * 8] < 120 || mask.data[idx + panel * 8] < 120
          )) {
            overlay.data.set([0, 232, 215, 255], idx);
          }
        }
      }
      lc.putImageData(overlay, 0, 0);
      ctx.drawImage(layer, panel * 2, caption);
      return canvas.toDataURL('image/png').split(',')[1];
    }, {
      images: [refBytes, panHero, panGray, panMatte].map(
        b => `data:image/${b[0] === 0xff ? 'jpeg' : 'png'};base64,${b.toString('base64')}`,
      ),
    });
    deliverables.set('参考图与模型对照.png', Buffer.from(compareSheet, 'base64'));
  }

  // 2. 16:10 宽幅展台主视角、排放管近景与俯视检查
  await page.setViewportSize({ width: 1440, height: 900 });
  deliverables.set('组合主视角.png', await take('part=assembly&view=hero'));
  deliverables.set('排放管近景.png', await take('part=assembly&view=hose'));
  deliverables.set('组合俯视图.png', await take('part=assembly&view=top'));
  deliverables.set('排放管单体.png', await take('part=hose&view=hero'));

  // 3. 8 通道 + 线框对照图版
  await page.setViewportSize({ width: 960, height: 640 });
  await page.goto(`${base}?capture=1&part=assembly&view=hero`);
  await page.locator('#coolant[data-ready="true"]').waitFor();
  const channelSpec = [
    { ch: 'beauty', wire: true, label: '成片叠加线框' },
    { ch: 'clay', wire: false, label: '白模（中性哑光）' },
    { ch: 'albedo', wire: false, label: '基础色' },
    { ch: 'normal', wire: false, label: '法线' },
    { ch: 'roughness', wire: false, label: '粗糙度' },
    { ch: 'metalness', wire: false, label: '金属度' },
    { ch: 'ao', wire: false, label: '环境遮蔽' },
    { ch: 'wire', wire: false, label: '纯线框' },
  ];
  const panels = [];
  for (const item of channelSpec) {
    const q = `part=assembly&view=hero&channel=${item.ch}&wire=${item.wire ? '1' : '0'}`;
    const shot = await take(q);
    panels.push({ label: item.label, image: shot.toString('base64') });
  }
  const channelSheet = await page.evaluate(async panels => {
    const w = 480, h = 320, cap = 40;
    const canvas = document.createElement('canvas');
    canvas.width = w * 4;
    canvas.height = (h + cap) * 2;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1b2421';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = '600 19px "Microsoft YaHei", sans-serif';
    for (const [i, p] of panels.entries()) {
      const img = new Image();
      img.src = 'data:image/png;base64,' + p.image;
      await img.decode();
      const x = (i % 4) * w;
      const y = Math.floor(i / 4) * (h + cap);
      ctx.fillStyle = '#eef6f2';
      ctx.fillText(p.label, x + 14, y + 27);
      ctx.drawImage(img, x, y + cap, w, h);
    }
    return canvas.toDataURL('image/png').split(',')[1];
  }, panels);
  deliverables.set('渲染通道与线框.png', Buffer.from(channelSheet, 'base64'));

  // 4. 交互界面与单体四视图检视截图
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto(`${base}?part=assembly&view=hero`);
  await page.locator('#coolant[data-ready="true"]').waitFor();
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  deliverables.set('交互展台界面.png', await page.screenshot({ type: 'png' }));

  await page.getByRole('button', { name: '四视图检视' }).click();
  await page.locator('#four-view-modal:not([hidden])').waitFor();
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  deliverables.set('四视图检视.png', await page.screenshot({ type: 'png' }));

  // 5. 打包离线单文件 HTML（全内联 CSS + gzip 压缩 JS + 字体 dataurl）
  const packed = await esbuild.build({
    entryPoints: ['src/exhibits/coolant/main.js'],
    outdir: 'viewer',
    write: false,
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2022',
    loader: { '.woff2': 'dataurl' },
    legalComments: 'inline',
  });
  const inlineCss = packed.outputFiles.find(f => f.path.endsWith('.css')).text;
  const scriptBytes = packed.outputFiles.find(f => f.path.endsWith('.js')).contents;
  const compressedScript = gzipSync(scriptBytes, { level: 9 }).toString('base64');
  const [template, threeLicense, fontLicense] = await Promise.all([
    readFile('pages/coolant.html', 'utf8'),
    readFile('node_modules/three/LICENSE', 'utf8'),
    readFile('node_modules/@fontsource/barlow-condensed/LICENSE', 'utf8'),
  ]);
  const portable = template
    .replace('<link rel="stylesheet" href="./coolant.css">', () => `<style>${inlineCss}</style>`)
    .replace('<script type="module" src="./coolant.js"></script>', () => `<script>(${startOffline.toString()})("${compressedScript}");</script>`)
    .replace('</html>', () => `<!--\n${threeLicense}\n${fontLicense}\n-->\n</html>`);
  deliverables.set('冷却液排放工具展台.html', portable);

  await mkdir(out, { recursive: true });
  for (const [name, data] of deliverables) {
    await writeFile(join(out, name), data);
  }

  // 6. 断网状态下验证离线单文件 HTML 的所有交互（部件切换、机位、通道、线框、四视图）
  await page.route(/^https?:/, route => route.abort());
  await page.goto(pathToFileURL(join(out, '冷却液排放工具展台.html')).href);
  await page.locator('#coolant[data-ready="true"]').waitFor();
  await page.getByRole('button', { name: '塑料接液盆' }).click();
  await page.locator('#coolant[data-part="pan"]').waitFor();
  await page.getByRole('button', { name: '冷却液排放管' }).click();
  await page.locator('#coolant[data-part="hose"]').waitFor();
  await page.getByRole('button', { name: '组合总成' }).click();
  await page.locator('#coolant[data-part="assembly"]').waitFor();
  await page.getByRole('combobox', { name: '显示通道' }).selectOption('clay');
  await page.locator('#coolant[data-channel="clay"]').waitFor();
  await page.getByRole('button', { name: '叠加线框' }).click();
  await page.locator('#coolant[data-wire="true"]').waitFor();
  await page.getByRole('combobox', { name: '显示通道' }).selectOption('beauty');
  await page.getByRole('button', { name: '四视图检视' }).click();
  await page.locator('#four-view-modal:not([hidden])').waitFor();
  await page.getByRole('button', { name: '关闭（Esc）' }).click();

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('已生成验收图版并完成离线展台断网交互验证。');
} finally {
  await browser?.close();
  await server.dispose();
}
