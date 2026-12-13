import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const out = resolve('交付/工业储罐-Codex');
await mkdir(out, { recursive: true });
await mkdir('.codex-tmp', { recursive: true });
const scratch = await mkdtemp('.codex-tmp/tank-review-');
const width = 1200,
  height = 900;
const viewer = join(out, '工业储罐-Codex展台.html');

// 只改拍摄副本的相机：原版交互控件默认限制仰拍，解除该限制后由其现有接口设机位。
const rigForPhoto = {
  name: 'comparison-camera',
  setup(builder) {
    builder.onLoad(
      { filter: /[\\/]src[\\/]exhibits[\\/]tank[\\/]main\.js$/ },
      async ({ path }) => ({
        contents:
          (await readFile(path, 'utf8')) +
          `
        controls.maxPolarAngle = Math.PI;
        window.__TANK_DEBUG__.setCamera([-12.442,.05,19.405],[-.471,2.813,0],16.4272);
        renderOnce();`,
        resolveDir: resolve('src/exhibits/tank'),
      }),
    );
  },
};

async function unpack(payload) {
  try {
    const data = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    const stream = new Blob([data])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'));
    const script = document.createElement('script');
    script.textContent = await new Response(stream).text();
    document.body.append(script);
  } catch (error) {
    document.querySelector('#status').textContent =
      '展台加载失败，请使用支持 WebGL 2 和本地解压的新版浏览器。';
    throw error;
  }
}

async function pack(key, destination, plugins = []) {
  const bundle = await build({
    entryPoints: [`src/exhibits/${key}/main.js`],
    bundle: true,
    write: false,
    outdir: scratch,
    minify: true,
    format: 'iife',
    target: 'es2022',
    loader: { '.woff2': 'dataurl' },
    plugins,
  });
  const bytes = bundle.outputFiles.find((f) => f.path.endsWith('.js')).contents;
  const css = bundle.outputFiles.find((f) => f.path.endsWith('.css'))?.text;
  const zip = gzipSync(bytes, { level: 9 }).toString('base64');
  let html = (await readFile('pages/' + key + '.html', 'utf8')).replace(
    `<script type="module" src="./${key}.js"></script>`,
    () => `<script>(${unpack.toString()})('${zip}')</script>`,
  );
  if (css)
    html = html.replace(
      `<link rel="stylesheet" href="./${key}.css">`,
      () => '<style>' + css + '</style>',
    );
  const license = await readFile('node_modules/three/LICENSE', 'utf8');
  await writeFile(
    destination,
    html.replace('</html>', () => `<!--\n${license}\n-->\n</html>`),
  );
}

await pack('tank-codex', viewer);
const baseline = join(scratch, '原版拍摄副本.html');
await pack('tank', baseline, [rigForPhoto]);

const channel =
  process.env.EXHIBIT_BROWSER_CHANNEL ||
  (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
    ? 'chrome'
    : undefined);
const browser = await chromium.launch({
  channel,
  args: ['--enable-unsafe-swiftshader'],
});
try {
  const context = await browser.newContext({
    offline: true,
    viewport: { width, height },
    locale: 'zh-CN',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) errors.push(request.url());
  });
  async function open(file, query = '') {
    await page.goto(pathToFileURL(resolve(file)).href + query);
    await page.locator('canvas[data-ready="true"]').waitFor();
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
    );
  }

  await open(baseline, '?capture=1&part=scene&view=hero');
  const state = await page.evaluate(() => window.__TANK_DEBUG__.getState());
  assert.ok(Math.abs(state.cameraPos[1] - 0.05) < 0.001, '原版拍摄机位未生效');
  const old = await page.screenshot();
  await open(viewer, '?capture=1');
  const hero = await page.screenshot({ path: join(out, '参考机位.png') });
  await open(viewer, '?capture=1&view=label');
  await page.screenshot({ path: join(out, '铭牌近景.png') });
  await open(viewer, '?capture=1&view=rear');
  await page.screenshot({ path: join(out, '背面支撑.png') });
  const ref = await readFile('docs/参考图/工业储罐/储罐_概念图_主参考.jpg');
  const panels = [
    {
      label: '原始参考图',
      src: 'data:image/jpeg;base64,' + ref.toString('base64'),
    },
    {
      label: '现有 Agent 版',
      src: 'data:image/png;base64,' + old.toString('base64'),
    },
    {
      label: 'GPT Codex 版',
      src: 'data:image/png;base64,' + hero.toString('base64'),
    },
  ];
  const sheet = await page.evaluate(
    async ({ panels, width, height }) => {
      const band = 64;
      const canvas = document.createElement('canvas');
      canvas.width = width * panels.length;
      canvas.height = height + band;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#262628';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#ebede7';
      ctx.font = '500 25px "Microsoft YaHei", sans-serif';
      for (const [i, p] of panels.entries()) {
        const img = new Image();
        img.src = p.src;
        await img.decode();
        ctx.fillText(p.label, i * width + 24, 42);
        ctx.drawImage(img, i * width, band, width, height);
      }
      return canvas.toDataURL().split(',')[1];
    },
    { panels, width, height },
  );
  await writeFile(
    join(out, '参考图与两版模型.png'),
    Buffer.from(sheet, 'base64'),
  );

  await open(viewer);
  const frame = () =>
    page.screenshot({ clip: { x: 240, y: 165, width: 700, height: 530 } });
  const original = await frame();
  for (const name of ['正侧', '背面', '铭牌']) {
    const button = page.getByRole('button', { name, exact: true });
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    assert.ok(!(await frame()).equals(original), name + '机位无变化');
  }
  await page.getByRole('button', { name: '复位', exact: true }).click();
  assert.ok((await frame()).equals(original), '按钮复位与初始画面不同');
  await page.mouse.move(600, 400);
  await page.mouse.down();
  await page.mouse.move(730, 438, { steps: 6 });
  await page.mouse.up();
  assert.ok(!(await frame()).equals(original), '拖动未改变画面');
  await page.keyboard.press('r');
  assert.ok((await frame()).equals(original), '键盘复位与初始画面不同');
  await page.mouse.wheel(0, -240);
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
  assert.ok(!(await frame()).equals(original), '滚轮未改变画面');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '参考机位', exact: true }).click();
  assert.ok(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    '窄屏出现横向溢出',
  );
  assert.deepEqual(errors, []);
  console.log(
    '三栏复拍、背面机位、离线打开、拖动、缩放、按钮与键盘复位、窄屏检查通过。',
  );
} finally {
  await browser.close();
}
