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
    reference: { type: 'string', default: 'docs/参考图/海岸瞭望塔村落/参考原画.png' },
    out: { type: 'string', default: '交付/暮岬海岸村落' },
    quick: { type: 'boolean', default: false },
  },
});

const out = resolve(values.quick ? '.codex-tmp/duskhead-quick' : values.out);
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

  // 严格锁定与原画 1920×860 一致的 2.2326 宽画幅（1440×645，deviceScaleFactor=1）
  const W = 1440;
  const H = 645;
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, locale: 'zh-CN' });
  page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });

  const base = `http://127.0.0.1:${port}/duskhead.html`;

  async function enter(query = '') {
    await page.goto(`${base}?capture=1&t=0&${query}`);
    await page.locator('#duskhead[data-ready="true"]').waitFor({ timeout: 25000 });
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  }

  async function take(query) {
    await enter(query);
    return page.screenshot({ type: 'png' });
  }

  // 1. 同机位宽画幅主成片与白模体块
  const hero = await take('view=hero&channel=beauty');
  deliverables.set('主视角成片.png', hero);

  const clayHero = await take('view=hero&channel=clay');
  deliverables.set('白模体块.png', clayHero);

  // 2. 同画幅三栏竖排对照（原画参考 / 3D 成片 / 50% 半透明叠图）
  if (refBytes) {
    const compareSheet = await page.evaluate(
      async ({ reference, render, clay, w, h }) => {
        const load = url =>
          new Promise((ok, fail) => {
            const img = new Image();
            img.onload = () => ok(img);
            img.onerror = fail;
            img.src = url;
          });
        const [refImg, shotImg, clayImg] = await Promise.all([load(reference), load(render), load(clay)]);
        const cap = 34;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = (h + cap) * 3;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#141c20';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.font = '600 18px "Microsoft YaHei", sans-serif';

        const drawHeader = (row, text) => {
          ctx.fillStyle = '#1b262c';
          ctx.fillRect(0, row * (h + cap), w, cap);
          ctx.fillStyle = '#e8f3f7';
          ctx.fillText(text, 16, row * (h + cap) + 23);
        };

        // Row 0: 原画参考
        drawHeader(0, '01 · 概念原画参考（Corentin Falloux — Duskhead, 1920×860）');
        ctx.drawImage(refImg, 0, cap, w, h);

        // Row 1: 3D 同机位成片
        drawHeader(1, '02 · Three.js 同机位原画厚涂成片（Kuwahara + 风吹草海 + 动态云海 + 群山，t = 0s）');
        ctx.drawImage(shotImg, 0, (h + cap) + cap, w, h);

        // Row 2: 50% 同机位叠图（原画底 + 50% 成片）
        drawHeader(2, '03 · 50% 同机位透明叠图校形（核对屋脊、主烟囱、廊桥拱门、瞭望塔、群山与植被对齐度）');
        const y2 = (h + cap) * 2 + cap;
        ctx.drawImage(refImg, 0, y2, w, h);
        ctx.globalAlpha = 0.5;
        ctx.drawImage(shotImg, 0, y2, w, h);
        ctx.globalAlpha = 1.0;

        return canvas.toDataURL('image/png').split(',')[1];
      },
      {
        reference: `data:image/png;base64,${refBytes.toString('base64')}`,
        render: `data:image/png;base64,${hero.toString('base64')}`,
        clay: `data:image/png;base64,${clayHero.toString('base64')}`,
        w: W,
        h: H,
      },
    );
    deliverables.set('同机位三栏对照.png', Buffer.from(compareSheet, 'base64'));
  }

  if (!values.quick) {
    // 3. 建筑剪影提边叠图（Matte 外缘青线叠原画）
    if (refBytes) {
      const matte = await take('view=hero&mode=matte');
      const edgeOverlay = await page.evaluate(
        async ({ reference, matteImgData, w, h }) => {
          const load = url =>
            new Promise((ok, fail) => {
              const img = new Image();
              img.onload = () => ok(img);
              img.onerror = fail;
              img.src = url;
            });
          const [refImg, mImg] = await Promise.all([load(reference), load(matteImgData)]);
          const mc = document.createElement('canvas');
          mc.width = w;
          mc.height = h;
          const mctx = mc.getContext('2d');
          mctx.drawImage(mImg, 0, 0, w, h);
          const mData = mctx.getImageData(0, 0, w, h).data;

          const outC = document.createElement('canvas');
          outC.width = w;
          outC.height = h;
          const octx = outC.getContext('2d');
          octx.drawImage(refImg, 0, 0, w, h);
          const outImg = octx.getImageData(0, 0, w, h);
          const d = outImg.data;
          const isWhite = (x, y) => mData[(y * w + x) * 4] > 128;

          for (let y = 1; y < h - 1; y++) {
            for (let x = 1; x < w - 1; x++) {
              const cur = isWhite(x, y);
              if (
                cur !== isWhite(x - 1, y) ||
                cur !== isWhite(x + 1, y) ||
                cur !== isWhite(x, y - 1) ||
                cur !== isWhite(x, y + 1)
              ) {
                for (let dy = -1; dy <= 1; dy++) {
                  for (let dx = -1; dx <= 1; dx++) {
                    const idx = ((y + dy) * w + (x + dx)) * 4;
                    d[idx] = 20;
                    d[idx + 1] = 245;
                    d[idx + 2] = 235;
                    d[idx + 3] = 255;
                  }
                }
              }
            }
          }
          octx.putImageData(outImg, 0, 0);
          return outC.toDataURL('image/png').split(',')[1];
        },
        {
          reference: `data:image/png;base64,${refBytes.toString('base64')}`,
          matteImgData: `data:image/png;base64,${matte.toString('base64')}`,
          w: W,
          h: H,
        },
      );
      deliverables.set('剪影提边叠图.png', Buffer.from(edgeOverlay, 'base64'));
    }

    // 4. 多机位环绕与等轴测沙盘检视（酒馆暖门 / 廊桥拱门 / 海岸瞭望塔 / 45° 等轴测沙盘 / 高空俯瞰 / 背侧 360°）
    await page.setViewportSize({ width: 960, height: 600 });
    const viewSpec = [
      { query: 'view=tavern&channel=beauty', label: '酒馆暖门特写（对称双厅、深凹门窗与暖橙溢光）' },
      { query: 'view=bridge&channel=beauty', label: '过街廊桥与两跨水平后屋仰拍（净空 3.2m 与凹框窗口）' },
      { query: 'view=tower&channel=beauty', label: '海岸瞭望塔近景（严格同轴铅垂塔身 + 靠海防浪石护台）' },
      { query: 'view=iso&channel=beauty', label: '45° 等轴测微缩沙盘（连续半岛地形、群山与真实建筑比例）' },
      { query: 'view=aerial&channel=beauty', label: '高空俯瞰全貌（260m 连续半岛地貌、阶梯悬崖与北侧长岬）' },
      { query: 'view=rear&channel=beauty', label: '背侧 360° 补全检视（背面半木构架、凹窗与山体基座接地）' },
    ];
    const viewPanels = [];
    for (const item of viewSpec) {
      const shot = await take(item.query);
      viewPanels.push({ label: item.label, image: shot.toString('base64') });
    }
    const multiViewSheet = await page.evaluate(async panels => {
      const w = 640, h = 400, cap = 36;
      const canvas = document.createElement('canvas');
      canvas.width = w * 2;
      canvas.height = (h + cap) * 3;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#141c20';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = '600 17px "Microsoft YaHei", sans-serif';
      for (const [i, panel] of panels.entries()) {
        const img = new Image();
        img.src = 'data:image/png;base64,' + panel.image;
        await img.decode();
        const x = (i % 2) * w;
        const y = Math.floor(i / 2) * (h + cap);
        ctx.fillStyle = '#1b262c';
        ctx.fillRect(x, y, w, cap);
        ctx.fillStyle = '#eaf4f7';
        ctx.fillText(panel.label, x + 12, y + 24);
        ctx.drawImage(img, x, y + cap, w, h);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, viewPanels);
    deliverables.set('多机位与细节检视.png', Buffer.from(multiViewSheet, 'base64'));

    // 4.5 建筑群正交四视图防畸变审阅图版（正视 / 侧视 / 背视 / 俯视 — 真实 OrthographicCamera 零透视！）
    await page.setViewportSize({ width: 800, height: 520 });
    const orthoSpec = [
      { ortho: 'front', label: '正交正视（核对烟囱/塔身 100% 铅垂与两跨后屋水平屋脊）' },
      { ortho: 'side', label: '正交右侧视（核对酒馆共轴对称阶梯屋面与防浪石护台）' },
      { ortho: 'back', label: '正交背视（核对背面完整半木构架、对称山墙与无歪斜）' },
      { ortho: 'top', label: '正交正俯视（核对建筑平面共轴对齐、屋顶零错脊穿模）' },
    ];
    const orthoPanels = [];
    for (const item of orthoSpec) {
      const shot = await take(`ortho=${item.ortho}`);
      orthoPanels.push({ label: item.label, image: shot.toString('base64') });
    }
    const orthoSheet = await page.evaluate(async panels => {
      const w = 800, h = 520, cap = 36;
      const canvas = document.createElement('canvas');
      canvas.width = w * 2;
      canvas.height = (h + cap) * 2;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#141c20';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = '600 17px "Microsoft YaHei", sans-serif';
      for (const [i, panel] of panels.entries()) {
        const img = new Image();
        img.src = 'data:image/png;base64,' + panel.image;
        await img.decode();
        const x = (i % 2) * w;
        const y = Math.floor(i / 2) * (h + cap);
        ctx.fillStyle = '#1b262c';
        ctx.fillRect(x, y, w, cap);
        ctx.fillStyle = '#eaf4f7';
        ctx.fillText(panel.label, x + 12, y + 24);
        ctx.drawImage(img, x, y + cap, w, h);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, orthoPanels);
    deliverables.set('建筑正交四视图审阅.png', Buffer.from(orthoSheet, 'base64'));

    // 4.6 海岸海鸟双关节解剖特写与 3D 样条航路多时刻审阅（2×2）
    await page.setViewportSize({ width: 800, height: 500 });
    await enter('view=hero&channel=beauty');
    const waitTwoFrames = () =>
      page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

    const birdPanels = [];
    // Panel 1: 单只银鸥解剖特写（无厚涂，清晰检视流线躯干、喙部、扇尾、双关节弯翼与飞羽尖端）
    await page.evaluate(() => {
      window.__DUSKHEAD_DEBUG__.setPainterly('off');
      window.__DUSKHEAD_DEBUG__.setBirdTrailsVisible(false);
      window.__DUSKHEAD_DEBUG__.focusBird(1, 0.35, [-1.35, 0.52, 1.38], 34);
    });
    await waitTwoFrames();
    birdPanels.push({
      label: '拟真银鸥双关节解剖特写（流线躯干、尖喙、扇尾与初级飞羽）',
      image: (await page.screenshot({ type: 'png' })).toString('base64'),
    });

    // Panel 2: t=0 原画塔尖三鸟编队与远海滑翔群
    await page.evaluate(() => {
      window.__DUSKHEAD_DEBUG__.setPainterly('soft');
      window.__DUSKHEAD_DEBUG__.setTime(0);
      window.__DUSKHEAD_DEBUG__.setCustomCamera([7.2, 16.2, -13.5], [11.8, 19.3, -36.5], 34);
    });
    await waitTwoFrames();
    birdPanels.push({
      label: 't = 0s 原画基准：三只主角银鸥顺海风掠过瞭望塔尖',
      image: (await page.screenshot({ type: 'png' })).toString('base64'),
    });

    // Panel 3: t=2.6s 绕塔前迎风爬升压坡转弯
    await page.evaluate(() => {
      window.__DUSKHEAD_DEBUG__.setTime(2.6);
      window.__DUSKHEAD_DEBUG__.setCustomCamera([24.5, 19.5, -8.5], [7.8, 21.8, -24.5], 36);
    });
    await waitTwoFrames();
    birdPanels.push({
      label: 't = 2.6s 航路动力学：迎风爬升振翅与向心压坡右转',
      image: (await page.screenshot({ type: 'png' })).toString('base64'),
    });

    // Panel 4: t=7.5s 叠加双层闭合 3D 样条航线全览（金线主角环线 + 青线远海热气流环线）
    await page.evaluate(() => {
      window.__DUSKHEAD_DEBUG__.setTime(7.5);
      window.__DUSKHEAD_DEBUG__.setBirdTrailsVisible(true);
      window.__DUSKHEAD_DEBUG__.setCustomCamera([38.0, 39.0, 12.0], [12.0, 15.0, -50.0], 42);
    });
    await waitTwoFrames();
    birdPanels.push({
      label: 't = 7.5s 双层 3D 闭合样条航线全览（金=塔周巡航 · 青=远海滑翔）',
      image: (await page.screenshot({ type: 'png' })).toString('base64'),
    });
    await page.evaluate(() => window.__DUSKHEAD_DEBUG__.setBirdTrailsVisible(false));

    const birdSheet = await page.evaluate(async panels => {
      const w = 800, h = 500, cap = 36;
      const canvas = document.createElement('canvas');
      canvas.width = w * 2;
      canvas.height = (h + cap) * 2;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#141c20';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = '600 17px "Microsoft YaHei", sans-serif';
      for (const [i, panel] of panels.entries()) {
        const img = new Image();
        img.src = 'data:image/png;base64,' + panel.image;
        await img.decode();
        const x = (i % 2) * w;
        const y = Math.floor(i / 2) * (h + cap);
        ctx.fillStyle = '#1b262c';
        ctx.fillRect(x, y, w, cap);
        ctx.fillStyle = '#eaf4f7';
        ctx.fillText(panel.label, x + 12, y + 24);
        ctx.drawImage(img, x, y + cap, w, h);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, birdPanels);
    deliverables.set('海鸟模型与飞行轨迹审阅.png', Buffer.from(birdSheet, 'base64'));

    // 5. 六种诊断通道与线框对照拼版
    await page.setViewportSize({ width: 960, height: 430 });
    const chSpec = [
      { query: 'view=hero&channel=clay', label: '白模体块（无贴图）' },
      { query: 'view=hero&channel=albedo', label: '基础色（程序化手绘笔触）' },
      { query: 'view=hero&channel=normal', label: '世界/视图法线（折痕与球化灌木）' },
      { query: 'view=hero&channel=depth', label: '深度层次（前景酒馆→中景桥塔→海角）' },
      { query: 'view=hero&channel=ao', label: '环境遮蔽（GTAO 接触阴影）' },
      { query: 'view=hero&channel=beauty&wire=1', label: '成片叠加重心线框' },
    ];
    const chPanels = [];
    for (const item of chSpec) {
      const shot = await take(item.query);
      chPanels.push({ label: item.label, image: shot.toString('base64') });
    }
    const chSheet = await page.evaluate(async panels => {
      const w = 640, h = 286, cap = 34;
      const canvas = document.createElement('canvas');
      canvas.width = w * 2;
      canvas.height = (h + cap) * 3;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#141c20';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = '600 17px "Microsoft YaHei", sans-serif';
      for (const [i, panel] of panels.entries()) {
        const img = new Image();
        img.src = 'data:image/png;base64,' + panel.image;
        await img.decode();
        const x = (i % 2) * w;
        const y = Math.floor(i / 2) * (h + cap);
        ctx.fillStyle = '#1b262c';
        ctx.fillRect(x, y, w, cap);
        ctx.fillStyle = '#eaf4f7';
        ctx.fillText(panel.label, x + 12, y + 23);
        ctx.drawImage(img, x, y + cap, w, h);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, chPanels);
    deliverables.set('诊断通道与线框.png', Buffer.from(chSheet, 'base64'));

    // 5.5 后处理画风三档对照（清晰 3D / 原画厚涂 [默认] / 浓郁油画）
    await page.setViewportSize({ width: 1200, height: 538 });
    const styleSpec = [
      { query: 'view=hero&channel=beauty&painterly=off', label: '01 · 清晰 3D（关闭 Kuwahara 与纸纹）' },
      { query: 'view=hero&channel=beauty&painterly=soft', label: '02 · 原画厚涂（默认推荐：各向异性 Kuwahara + 水粉调色与纸纹）' },
      { query: 'view=hero&channel=beauty&painterly=strong', label: '03 · 浓郁油画（强笔触模式）' },
    ];
    const stylePanels = [];
    for (const item of styleSpec) {
      const shot = await take(item.query);
      stylePanels.push({ label: item.label, image: shot.toString('base64') });
    }
    const styleSheet = await page.evaluate(async panels => {
      const w = 1200, h = 538, cap = 34;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = (h + cap) * 3;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#141c20';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = '600 18px "Microsoft YaHei", sans-serif';
      for (const [i, panel] of panels.entries()) {
        const img = new Image();
        img.src = 'data:image/png;base64,' + panel.image;
        await img.decode();
        const y = i * (h + cap);
        ctx.fillStyle = '#1b262c';
        ctx.fillRect(0, y, w, cap);
        ctx.fillStyle = '#eaf4f7';
        ctx.fillText(panel.label, 14, y + 23);
        ctx.drawImage(img, 0, y + cap, w, h);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, stylePanels);
    deliverables.set('厚涂后处理三档对照.png', Buffer.from(styleSheet, 'base64'));

    // 6. 交互展台界面截图（含 HUD）
    await page.setViewportSize({ width: 1440, height: 760 });
    await page.goto(`${base}?view=hero&t=0`);
    await page.locator('#duskhead[data-ready="true"]').waitFor({ timeout: 25000 });
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    deliverables.set('交互展台界面.png', await page.screenshot({ type: 'png' }));

    // 7. 打包离线单文件 HTML（全内联 CSS + gzip 压缩 JS + 字体 dataurl）
    const packed = await esbuild.build({
      entryPoints: ['src/exhibits/duskhead/main.js'],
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
      readFile('pages/duskhead.html', 'utf8'),
      readFile('node_modules/three/LICENSE', 'utf8'),
      readFile('node_modules/@fontsource/barlow-condensed/LICENSE', 'utf8'),
    ]);
    const portable = template
      .replace('<link rel="stylesheet" href="./duskhead.css">', () => `<style>${inlineCss}</style>`)
      .replace('<script type="module" src="./duskhead.js"></script>', () => `<script>(${startOffline.toString()})("${compressedScript}");</script>`)
      .replace('</html>', () => `<!--\n${threeLicense}\n${fontLicense}\n-->\n</html>`);
    deliverables.set('暮岬海岸村落展台.html', portable);
  }

  await mkdir(out, { recursive: true });
  for (const [name, data] of deliverables) {
    await writeFile(join(out, name), data);
  }

  // 8. 非快速模式下：断网验证离线单文件交互 + 动作定格切通道零漂移断言
  if (!values.quick) {
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(join(out, '暮岬海岸村落展台.html')).href);
    await page.locator('#duskhead[data-ready="true"]').waitFor({ timeout: 25000 });

    // 验证预设机位切换（含 45° 等轴测沙盘与移轴主视角回归）
    for (const view of ['tavern', 'bridge', 'tower', 'iso', 'aerial', 'rear', 'hero']) {
      await page.locator(`button[data-view="${view}"]`).click();
      await page.locator(`#duskhead[data-view="${view}"]`).waitFor();
    }

    // 锁定主视角并定格动作 -> 切换通道与线框 -> 切回成片，断言相机世界位置零漂移
    await page.evaluate(() => {
      window.__DUSKHEAD_DEBUG__.setView('hero');
      window.__DUSKHEAD_DEBUG__.setTime(1.8);
    });
    const beforeState = await page.evaluate(() => window.__DUSKHEAD_DEBUG__.getState());

    await page.locator('#painterly').selectOption('strong');
    await page.locator('#duskhead[data-painterly="strong"]').waitFor();
    await page.locator('#painterly').selectOption('off');
    await page.locator('#duskhead[data-painterly="off"]').waitFor();
    await page.locator('#painterly').selectOption('soft');
    await page.locator('#duskhead[data-painterly="soft"]').waitFor();

    await page.locator('#channel').selectOption('clay');
    await page.locator('#duskhead[data-channel="clay"]').waitFor();
    await page.locator('#wire').click();
    await page.locator('#duskhead[data-wire="true"]').waitFor();
    await page.locator('#channel').selectOption('normal');
    await page.locator('#duskhead[data-channel="normal"]').waitFor();
    await page.locator('#wire').click();
    await page.locator('#duskhead[data-wire="false"]').waitFor();
    await page.locator('#channel').selectOption('beauty');
    await page.locator('#duskhead[data-channel="beauty"]').waitFor();

    const afterState = await page.evaluate(() => window.__DUSKHEAD_DEBUG__.getState());
    for (let i = 0; i < 3; i++) {
      const drift = Math.abs(beforeState.cameraPosition[i] - afterState.cameraPosition[i]);
      if (drift > 1e-3) {
        throw new Error(`通道切换后相机发生漂移: axis=${i}, drift=${drift}`);
      }
    }

    // 验证静态基准复位
    await page.locator('#reset-static').click();
    const resetState = await page.evaluate(() => window.__DUSKHEAD_DEBUG__.getState());
    if (resetState.time !== 0 || resetState.playing !== false) {
      throw new Error(`静态基准复位异常: ${JSON.stringify(resetState)}`);
    }
  }

  if (errors.length) throw new Error(errors.join('\n'));
  console.log(values.quick ? `快速叠图完成：${out}` : `全套验收图版、离线单文件与断网交互验证全部通过：${out}`);
} finally {
  await browser?.close();
  await server.dispose();
}
