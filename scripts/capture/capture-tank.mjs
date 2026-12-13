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
    reference: { type: 'string', default: 'docs/参考图/工业储罐/储罐_概念图_主参考.jpg' },
    out: { type: 'string', default: '交付/工业储罐' },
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

  const page = await browser.newPage({ viewport: { width: 1000, height: 750 }, deviceScaleFactor: 1, locale: 'zh-CN' });
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });

  const base = `http://127.0.0.1:${port}/tank.html`;

  async function enter(query = '') {
    await page.goto(`${base}?capture=1&${query}`);
    await page.locator('#tank[data-ready="true"]').waitFor();
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  }

  async function take(query) {
    await enter(query);
    return page.screenshot({ type: 'png' });
  }

  // 1. 4:3 参考机位与标识近景
  const hero = await take('part=scene&view=hero');
  deliverables.set('主视角.png', hero);
  deliverables.set('标识近景.png', await take('part=scene&view=label'));

  // 2. 参考图、同机位成片与半透明叠图三栏对照
  if (refBytes) {
    const compareSheet = await page.evaluate(async ({ reference, render }) => {
      const load = url => new Promise((ok, fail) => {
        const img = new Image();
        img.onload = () => ok(img);
        img.onerror = fail;
        img.src = url;
      });
      const [ref, shot] = await Promise.all([load(reference), load(render)]);
      const panel = 1000;
      const canvas = document.createElement('canvas');
      canvas.width = panel * 3;
      canvas.height = panel * 0.75;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#232526';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(ref, 0, 0, panel, panel * 0.75);
      ctx.drawImage(shot, panel, 0, panel, panel * 0.75);
      ctx.globalAlpha = 0.5;
      ctx.drawImage(shot, panel * 2, 0, panel, panel * 0.75);
      ctx.globalAlpha = 1;
      return canvas.toDataURL('image/png').split(',')[1];
    }, {
      reference: `data:image/jpeg;base64,${refBytes.toString('base64')}`,
      render: `data:image/png;base64,${hero.toString('base64')}`,
    });
    deliverables.set('主视角对比.png', Buffer.from(compareSheet, 'base64'));
  }

  // 3. 九种显示通道与线框对照图版
  await page.setViewportSize({ width: 960, height: 640 });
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
    const shot = await take(`part=scene&view=hero&channel=${item.ch}&wire=${item.wire ? '1' : '0'}`);
    panels.push({ label: item.label, image: shot.toString('base64') });
  }
  const channelSheet = await page.evaluate(async panels => {
    const w = 480, h = 320, cap = 40;
    const canvas = document.createElement('canvas');
    canvas.width = w * 3;
    canvas.height = (h + cap) * 3;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1d2021';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = '600 19px "Microsoft YaHei", sans-serif';
    for (const [i, panel] of panels.entries()) {
      const img = new Image();
      img.src = 'data:image/png;base64,' + panel.image;
      await img.decode();
      const x = (i % 3) * w;
      const y = Math.floor(i / 3) * (h + cap);
      ctx.fillStyle = '#eef2ee';
      ctx.fillText(panel.label, x + 14, y + 27);
      ctx.drawImage(img, x, y + cap, w, h);
    }
    return canvas.toDataURL('image/png').split(',')[1];
  }, panels);
  deliverables.set('渲染通道与线框.png', Buffer.from(channelSheet, 'base64'));

  // 4. 交互界面与单体四视图
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto(`${base}?part=scene&view=hero`);
  await page.locator('#tank[data-ready="true"]').waitFor();
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  deliverables.set('交互展台界面.png', await page.screenshot({ type: 'png' }));

  await page.setViewportSize({ width: 1400, height: 900 });
  await page.getByRole('button', { name: '四视图检视' }).click();
  await page.locator('#four-view-modal:not([hidden])').waitFor();
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  deliverables.set('单体四视图.png', await page.screenshot({ type: 'png' }));

  // 5. 打包离线单文件 HTML（全内联 CSS + gzip 压缩 JS + 字体 dataurl）
  const packed = await esbuild.build({
    entryPoints: ['src/exhibits/tank/main.js'],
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
    readFile('pages/tank.html', 'utf8'),
    readFile('node_modules/three/LICENSE', 'utf8'),
    readFile('node_modules/@fontsource/barlow-condensed/LICENSE', 'utf8'),
  ]);
  const portable = template
    .replace('<link rel="stylesheet" href="./tank.css">', () => `<style>${inlineCss}</style>`)
    .replace('<script type="module" src="./tank.js"></script>', () => `<script>(${startOffline.toString()})("${compressedScript}");</script>`)
    .replace('</html>', () => `<!--\n${threeLicense}\n${fontLicense}\n-->\n</html>`);
  deliverables.set('工业储罐展台.html', portable);

  await mkdir(out, { recursive: true });
  for (const [name, data] of deliverables) {
    await writeFile(join(out, name), data);
  }

  // 6. 断网状态下验证离线单文件 HTML 的部件、机位、通道、线框与四视图
  await page.route(/^https?:/, route => route.abort());
  await page.goto(pathToFileURL(join(out, '工业储罐展台.html')).href);
  await page.locator('#tank[data-ready="true"]').waitFor();
  for (const view of ['front', 'side', 'top', 'valve', 'label', 'hero']) {
    await page.locator(`button[data-view="${view}"]`).click();
    await page.locator(`#tank[data-view="${view}"]`).waitFor();
  }
  await page.getByRole('button', { name: '罐体单体' }).click();
  await page.locator('#tank[data-part="vessel"]').waitFor();
  await page.getByRole('button', { name: '完整场景' }).click();
  await page.locator('#tank[data-part="scene"]').waitFor();
  await page.getByRole('combobox', { name: '显示通道' }).selectOption('clay');
  await page.locator('#tank[data-channel="clay"]').waitFor();
  await page.getByRole('button', { name: '叠加线框' }).click();
  await page.locator('#tank[data-wire="true"]').waitFor();
  await page.getByRole('combobox', { name: '显示通道' }).selectOption('beauty');
  await page.getByRole('button', { name: '四视图检视' }).click();
  await page.locator('#four-view-modal:not([hidden])').waitFor();
  await page.getByRole('button', { name: '关闭（Esc）' }).click();

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('已生成储罐验收图版与离线单文件，并完成断网交互验证。');
} finally {
  await browser?.close();
  await server.dispose();
}
