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

const DEFAULT_REF_DIR = process.env.WASHER_REF_DIR || '';

const { values } = parseArgs({
  options: {
    refDir: { type: 'string', default: DEFAULT_REF_DIR },
    out: { type: 'string', default: '交付/小鹏洗涤壶与洗涤泵' },
    skipGlb: { type: 'boolean', default: false },
  },
});

const out = resolve(values.out);
const refDir = values.refDir;
const deliverables = new Map();
const errors = [];

function parseGlbInfo(buf) {
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  const length = buf.readUInt32LE(8);
  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.readUInt32LE(16);
  if (magic !== 0x46546c67 || version !== 2 || jsonType !== 0x4e4f534a) {
    throw new Error('导出的 GLB 二进制头格式无效');
  }
  const jsonStr = buf.subarray(20, 20 + jsonLen).toString('utf8');
  const gltf = JSON.parse(jsonStr);
  return {
    byteLength: length,
    nodes: (gltf.nodes || []).map(n => n.name).filter(Boolean),
    materials: (gltf.materials || []).map(m => m.name).filter(Boolean),
    meshes: (gltf.meshes || []).length,
    images: (gltf.images || []).length,
  };
}

await buildProduction();
const server = await esbuild.context({ stdin: { contents: '' }, write: false });
let browser;

try {
  const { port } = await server.serve({ servedir: 'dist', host: '127.0.0.1', port: 0 });
  const channel = process.env.EXHIBIT_BROWSER_CHANNEL
    || (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined);
  browser = await chromium.launch({ channel, args: ['--enable-unsafe-swiftshader'] });

  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1, locale: 'zh-CN' });
  page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`); });

  const base = `http://127.0.0.1:${port}/washer.html`;

  async function enter(query = '') {
    await page.goto(`${base}?capture=1&${query}`);
    await page.locator('#washer[data-ready="true"]').waitFor();
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  }

  async function take(query) {
    await enter(query);
    return page.screenshot({ type: 'png' });
  }

  async function composeRow(items, tileW = 640, tileH = 480) {
    const encoded = items.map(it => ({
      label: it.label,
      dataUrl: `data:image/${it.bytes[0] === 0xff ? 'jpeg' : 'png'};base64,${it.bytes.toString('base64')}`,
    }));
    const b64 = await page.evaluate(async ({ list, w, h }) => {
      const cap = 42;
      const canvas = document.createElement('canvas');
      canvas.width = w * list.length;
      canvas.height = h + cap;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#172027';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = '600 18px "Microsoft YaHei", sans-serif';
      for (const [i, item] of list.entries()) {
        const img = new Image();
        img.src = item.dataUrl;
        await img.decode();
        const x = i * w;
        ctx.fillStyle = '#eef5f8';
        ctx.fillText(item.label, x + 14, 28);
        // 保持原始比例完整嵌入（居中铺底）
        ctx.fillStyle = '#e7ecef';
        ctx.fillRect(x, cap, w, h);
        const scale = Math.min(w / img.width, h / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, x + (w - dw) * 0.5, cap + (h - dh) * 0.5, dw, dh);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, { list: encoded, w: tileW, h: tileH });
    return Buffer.from(b64, 'base64');
  }

  // 0. 网格质量与尺寸包络自检
  await enter('view=a01&channel=beauty');
  const auditTankOnly = await page.evaluate(() => window.__WASHER_DEBUG__.getAudit());
  await page.evaluate(() => window.__WASHER_DEBUG__.setEngineBay(true));
  const auditWithEngineBay = await page.evaluate(() => window.__WASHER_DEBUG__.getAudit());
  await page.evaluate(() => window.__WASHER_DEBUG__.setEngineBay(false));

  console.log('=== 网格与尺寸包络自检报告（壶身必做段）===');
  console.log(JSON.stringify(auditTankOnly, null, 2));
  console.log('=== 含前舱延伸段三角面总数 ===', auditWithEngineBay.visibleTris);

  // 1. 4 个手册对标机位（实车材质 + 手册蓝对照 + 灰模）与原图并排对照图版
  const viewConfigs = [
    {
      key: 'a01',
      refFile: 'A01_D01-WM2024-13-0068_洗涤壶与泵正外侧及安装耳A放大.jpg',
      refTitle: '手册原图 A01 (0068 正外侧)',
      altChannel: 'manual-blue',
      altTitle: '三维模型 · 手册蓝对照',
      outName: '对比_A01_0068正外侧.png',
      singleName: '机位1_0068正外侧_实车.png',
      blueName: '机位1_0068正外侧_手册蓝.png',
    },
    {
      key: 'a02',
      refFile: 'A02_D01-WM2024-13-0067_洗涤壶与泵右后斜视.jpg',
      refTitle: '手册原图 A02 (0067 右后斜视)',
      altChannel: 'manual-blue',
      altTitle: '三维模型 · 手册蓝对照',
      outName: '对比_A02_0067右后斜视.png',
      singleName: '机位2_0067右后斜视_实车.png',
      blueName: '机位2_0067右后斜视_手册蓝.png',
    },
    {
      key: 'a03',
      refFile: 'A03_D01-WM2024-12-7500_洗涤泵与底框特写.jpg',
      refTitle: '手册原图 A03 (7500 泵与底框)',
      altChannel: 'manual-blue',
      altTitle: '三维模型 · 手册蓝对照',
      outName: '对比_A03_7500泵与底框.png',
      singleName: '机位3_7500泵与底框_实车.png',
      blueName: '机位3_7500泵与底框_手册蓝.png',
    },
    {
      key: 'a04',
      refFile: 'A04_D01-WM2024-13-0066_洗涤壶灰模光影与细管下段.jpg',
      refTitle: '手册原图 A04 (0066 灰模光影)',
      altChannel: 'clay',
      altTitle: '三维模型 · 无纹理灰模',
      outName: '对比_A04_0066灰模光影.png',
      singleName: '机位4_0066灰模光影_实车.png',
      blueName: '机位4_0066灰模光影_灰模.png',
    },
  ];

  await page.setViewportSize({ width: 1200, height: 900 });
  for (const cfg of viewConfigs) {
    const beautyShot = await take(`view=${cfg.key}&channel=beauty`);
    const altShot = await take(`view=${cfg.key}&channel=${cfg.altChannel}`);
    deliverables.set(cfg.singleName, beautyShot);
    deliverables.set(cfg.blueName, altShot);

    const refPath = refDir ? join(refDir, cfg.refFile) : '';
    const items = [];
    if (refPath && existsSync(refPath)) {
      items.push({ label: cfg.refTitle, bytes: await readFile(refPath) });
    }
    items.push({ label: cfg.altTitle, bytes: altShot });
    items.push({ label: '三维模型 · 实车 PBR 材质', bytes: beautyShot });
    deliverables.set(cfg.outName, await composeRow(items, 640, 480));
  }

  // 2. 诊断特写图版（前上耳 A、后内侧加液口、泵体单体、前舱全管路）
  const earABlue = await take('view=earA&channel=manual-blue');
  const earABeauty = await take('view=earA&channel=beauty');
  const inboardBeauty = await take('view=inboard&channel=beauty');
  deliverables.set('诊断_前上耳A与后内侧加液口.png', await composeRow([
    { label: '前上耳 A（手册蓝 · 对标 A01 放大图）', bytes: earABlue },
    { label: '前上耳 A（实车 PBR）', bytes: earABeauty },
    { label: '后内侧与加液口黑胶圈（+X 边界校验）', bytes: inboardBeauty },
  ], 600, 450));

  const pumpSolo = await take('part=pump&view=a03&channel=beauty');
  const fullHoseBeauty = await take('view=engineBay&engineBay=1&channel=beauty');
  const fullHoseBlue = await take('view=engineBay&engineBay=1&channel=manual-blue');
  deliverables.set('诊断_洗涤泵单体与前舱全管路.png', await composeRow([
    { label: '洗涤泵单体（三道环筋/2针空框/激光打标/倒刺）', bytes: pumpSolo },
    { label: '含前舱延伸管段（实车 PBR）', bytes: fullHoseBeauty },
    { label: '含前舱延伸管段（手册蓝）', bytes: fullHoseBlue },
  ], 600, 450));

  // 3. 8 通道与线框检视图版
  await page.setViewportSize({ width: 960, height: 640 });
  const channelSpec = [
    { ch: 'beauty', wire: true, label: '实车成片 + 叠加线框' },
    { ch: 'manual-blue', wire: false, label: '手册蓝高亮' },
    { ch: 'clay', wire: false, label: '无纹理灰模' },
    { ch: 'albedo', wire: false, label: '基础色' },
    { ch: 'normal', wire: false, label: '视图空间法线' },
    { ch: 'roughness', wire: false, label: '粗糙度' },
    { ch: 'ao', wire: false, label: '环境遮蔽 (GTAO)' },
    { ch: 'wire', wire: false, label: '纯线框拓扑' },
  ];
  const panels = [];
  for (const item of channelSpec) {
    const shot = await take(`view=a02&channel=${item.ch}&wire=${item.wire ? '1' : '0'}`);
    panels.push({ label: item.label, image: shot.toString('base64') });
  }
  const channelSheet = await page.evaluate(async panels => {
    const w = 480, h = 320, cap = 38;
    const canvas = document.createElement('canvas');
    canvas.width = w * 4;
    canvas.height = (h + cap) * 2;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#172027';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = '600 18px "Microsoft YaHei", sans-serif';
    for (const [i, p] of panels.entries()) {
      const img = new Image();
      img.src = 'data:image/png;base64,' + p.image;
      await img.decode();
      const x = (i % 4) * w;
      const y = Math.floor(i / 4) * (h + cap);
      ctx.fillStyle = '#eef5f8';
      ctx.fillText(p.label, x + 12, y + 25);
      ctx.drawImage(img, x, y + cap, w, h);
    }
    return canvas.toDataURL('image/png').split(',')[1];
  }, panels);
  deliverables.set('渲染通道与线框.png', Buffer.from(channelSheet, 'base64'));

  // 4. 交互界面截图与正交四视图检视
  await page.setViewportSize({ width: 1366, height: 860 });
  await page.goto(`${base}?view=a01&channel=beauty`);
  await page.locator('#washer[data-ready="true"]').waitFor();
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  deliverables.set('交互展台界面.png', await page.screenshot({ type: 'png' }));

  await page.getByRole('button', { name: '四视图检视' }).click();
  await page.locator('#four-view-modal:not([hidden])').waitFor();
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  deliverables.set('四视图检视.png', await page.screenshot({ type: 'png' }));
  await page.getByRole('button', { name: '关闭（Esc）' }).click();

  // 5. 导出并验证 GLB（标准必做段 + 含前舱延伸段双版本可选）
  if (!values.skipGlb) {
    const glbB64 = await page.evaluate(() => window.__WASHER_DEBUG__.exportGlbBase64(false));
    const glbBuf = Buffer.from(glbB64, 'base64');
    const glbInfo = parseGlbInfo(glbBuf);
    console.log('=== GLB 导出校验（MONA_M03_WasherTankAndPump_v001.glb）===');
    console.log(JSON.stringify(glbInfo, null, 2));
    deliverables.set('MONA_M03_WasherTankAndPump_v001.glb', glbBuf);

    const glbFullB64 = await page.evaluate(() => window.__WASHER_DEBUG__.exportGlbBase64(true));
    const glbFullBuf = Buffer.from(glbFullB64, 'base64');
    const glbFullInfo = parseGlbInfo(glbFullBuf);
    console.log('=== GLB 含前舱全管段校验 ===', { byteLength: glbFullInfo.byteLength, meshes: glbFullInfo.meshes });
    deliverables.set('MONA_M03_WasherTankAndPump_FullHose_v001.glb', glbFullBuf);
  }

  // 6. 打包离线单文件 HTML 展台
  const packed = await esbuild.build({
    entryPoints: ['src/exhibits/washer/main.js'],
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
    readFile('pages/washer.html', 'utf8'),
    readFile('node_modules/three/LICENSE', 'utf8'),
    readFile('node_modules/@fontsource/barlow-condensed/LICENSE', 'utf8'),
  ]);
  const portable = template
    .replace('<link rel="stylesheet" href="./washer.css">', () => `<style>${inlineCss}</style>`)
    .replace('<script type="module" src="./washer.js"></script>', () => `<script>(${startOffline.toString()})("${compressedScript}");</script>`)
    .replace('</html>', () => `<!--\n${threeLicense}\n${fontLicense}\n-->\n</html>`);
  deliverables.set('小鹏MONA_M03洗涤壶与洗涤泵展台.html', portable);

  await mkdir(out, { recursive: true });
  for (const [name, data] of deliverables) {
    await writeFile(join(out, name), data);
  }

  // 7. 断网状态下验证离线单文件展台全部核心交互
  await page.route(/^https?:/, route => route.abort());
  await page.goto(pathToFileURL(join(out, '小鹏MONA_M03洗涤壶与洗涤泵展台.html')).href);
  await page.locator('#washer[data-ready="true"]').waitFor();
  await page.getByRole('button', { name: '手册蓝对照' }).click();
  await page.locator('#washer[data-channel="manual-blue"]').waitFor();
  await page.getByRole('button', { name: '灰模光影' }).click();
  await page.locator('#washer[data-channel="clay"]').waitFor();
  await page.getByRole('button', { name: '实车材质' }).click();
  await page.locator('#washer[data-channel="beauty"]').waitFor();
  await page.getByRole('button', { name: '0067 右后斜视' }).click();
  await page.locator('#washer[data-view="a02"]').waitFor();
  await page.getByRole('button', { name: '7500 泵与底框' }).click();
  await page.locator('#washer[data-view="a03"]').waitFor();
  await page.getByRole('button', { name: '前舱延伸管段' }).click();
  await page.locator('#washer[data-engine-bay="true"]').waitFor();
  await page.getByRole('button', { name: '前舱延伸管段' }).click();
  await page.getByRole('button', { name: '叠加线框' }).click();
  await page.locator('#washer[data-wire="true"]').waitFor();
  await page.getByRole('button', { name: '叠加线框' }).click();
  await page.getByRole('button', { name: '四视图检视' }).click();
  await page.locator('#four-view-modal:not([hidden])').waitFor();
  await page.getByRole('button', { name: '关闭（Esc）' }).click();

  if (errors.length) throw new Error(errors.join('\n'));
  console.log(`已完成全部验收图版、GLB 校验与离线展台测试 -> ${out}`);
} finally {
  await browser?.close();
  await server.dispose();
}
