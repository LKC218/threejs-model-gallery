import { chromium } from 'playwright';
import * as esbuild from 'esbuild';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { buildProduction } from '../build.mjs';

const REF_W = 1024;
const REF_H = 651;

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
    status.textContent = '展台数据解压失败。';
    console.error(error);
  }
}

const { values } = parseArgs({
  options: {
    reference: { type: 'string' },
    out: { type: 'string', default: '交付/D350四足机甲' },
    full: { type: 'boolean', default: false },
  },
});

const outDir = resolve(values.out);
const refBuf = values.reference ? await readFile(values.reference) : null;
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
  const page = await browser.newPage({ viewport: { width: REF_W, height: REF_H }, deviceScaleFactor: 1, locale: 'zh-CN' });
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  const base = `http://127.0.0.1:${port}/walker.html`;
  async function enter(query = '') {
    await page.goto(`${base}?capture=1&${query}`);
    await page.locator('#walker[data-ready="true"]').waitFor();
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  }
  async function snap(query = '') {
    await enter(query);
    return page.screenshot({ type: 'png' });
  }

  await mkdir(outDir, { recursive: true });

  const hero = await snap('view=hero');
  await writeFile(join(outDir, '参考机位.png'), hero);

  const blockout = await snap('view=hero&mode=blockout');
  const matte = await snap('view=hero&mode=matte');

  if (refBuf) {
    // 生成四宫格同机位比对图：左上参考图 / 右上当前成片 / 左下青线轮廓叠图 / 右下50%透明叠加
    const sheetB64 = await page.evaluate(
      async ({ images, w, h }) => {
        const load = url =>
          new Promise((ok, fail) => {
            const img = new Image();
            img.onload = () => ok(img);
            img.onerror = fail;
            img.src = url;
          });
        const [refImg, heroImg, grayImg, matteImg] = await Promise.all(images.map(load));
        const pw = 640;
        const ph = Math.round((pw * h) / w);
        const cap = 36;
        const canvas = document.createElement('canvas');
        canvas.width = pw * 2;
        canvas.height = (ph + cap) * 2;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#191d1b';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.font = '600 18px "Microsoft YaHei",sans-serif';

        const drawCell = (col, row, title, drawFn) => {
          const x = col * pw;
          const y = row * (ph + cap);
          ctx.fillStyle = '#e4efe7';
          ctx.fillText(title, x + 14, y + 25);
          drawFn(x, y + cap);
        };

        drawCell(0, 0, '原始参考图', (x, y) => ctx.drawImage(refImg, x, y, pw, ph));
        drawCell(1, 0, 'Three.js 还原成片', (x, y) => ctx.drawImage(heroImg, x, y, pw, ph));

        // 左下：原参考图 + 青色模型轮廓线 + 淡淡灰模叠层
        drawCell(0, 1, '轮廓叠图（青线为三维模型外缘）', (x, y) => {
          ctx.drawImage(refImg, x, y, pw, ph);
          const layer = document.createElement('canvas');
          layer.width = pw;
          layer.height = ph;
          const lc = layer.getContext('2d', { willReadFrequently: true });
          lc.drawImage(matteImg, 0, 0, pw, ph);
          const mask = lc.getImageData(0, 0, pw, ph);
          lc.drawImage(grayImg, 0, 0, pw, ph);
          const ov = lc.getImageData(0, 0, pw, ph);
          for (let py = 1; py < ph - 1; py++) {
            for (let px = 1; px < pw - 1; px++) {
              const idx = (py * pw + px) * 4;
              const inside = mask.data[idx] > 120;
              ov.data[idx + 3] = inside ? 42 : 0;
              if (
                inside &&
                (mask.data[idx - 8] < 120 ||
                  mask.data[idx + 8] < 120 ||
                  mask.data[idx - pw * 8] < 120 ||
                  mask.data[idx + pw * 8] < 120)
              ) {
                ov.data.set([56, 245, 215, 255], idx);
              }
            }
          }
          lc.putImageData(ov, 0, 0);
          ctx.drawImage(layer, x, y);
        });

        // 右下：50% 半透明成片叠在原参考图上（检查内部零件、文字、地板线对齐）
        drawCell(1, 1, '50% 半透明重叠对照', (x, y) => {
          ctx.drawImage(refImg, x, y, pw, ph);
          ctx.save();
          ctx.globalAlpha = 0.52;
          ctx.drawImage(heroImg, x, y, pw, ph);
          ctx.restore();
        });

        return canvas.toDataURL('image/png').split(',')[1];
      },
      {
        images: [refBuf, hero, blockout, matte].map(
          b => 'data:image/' + (b[0] === 0xff ? 'jpeg' : 'png') + ';base64,' + b.toString('base64'),
        ),
        w: REF_W,
        h: REF_H,
      },
    );
    await writeFile(join(outDir, '参考图与成片对照.png'), Buffer.from(sheetB64, 'base64'));
  }

  if (values.full) {
    // 1. 四视图拼图（正面、右侧、背面、俯视）
    const views = [
      ['front', '正面视图 (+Z)'],
      ['side', '右侧视图 (+X)'],
      ['rear', '背斜视图 (-Z)'],
      ['top', '俯视总览 (+Y)'],
    ];
    const viewPanels = [];
    for (const [v, label] of views) {
      const img = await snap(`view=${v}`);
      viewPanels.push({ label, b64: img.toString('base64') });
    }
    const multiB64 = await page.evaluate(
      async ({ panels, w, h }) => {
        const pw = 560;
        const ph = Math.round((pw * h) / w);
        const cap = 36;
        const c = document.createElement('canvas');
        c.width = pw * 2;
        c.height = (ph + cap) * 2;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#181c1a';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.font = '600 18px "Microsoft YaHei",sans-serif';
        for (const [i, p] of panels.entries()) {
          const img = new Image();
          img.src = 'data:image/png;base64,' + p.b64;
          await img.decode();
          const x = (i % 2) * pw;
          const y = Math.floor(i / 2) * (ph + cap);
          ctx.fillStyle = '#e4efe7';
          ctx.fillText(p.label, x + 14, y + 25);
          ctx.drawImage(img, x, y + cap, pw, ph);
        }
        return c.toDataURL('image/png').split(',')[1];
      },
      { panels: viewPanels, w: REF_W, h: REF_H },
    );
    await writeFile(join(outDir, '多视图总览.png'), Buffer.from(multiB64, 'base64'));

    // 2. 通道与线框 8 格对照图
    await enter('view=hero');
    const chanPanels = [];
    const sel = page.locator('#channel');
    for (const [ch, wireOn, label] of [
      ['beauty', true, '成片叠加线框'],
      ['clay', false, '白模'],
      ['albedo', false, '基础色'],
      ['normal', false, '法线'],
      ['roughness', false, '粗糙度'],
      ['metalness', false, '金属度'],
      ['ao', false, '环境遮蔽'],
      ['wire', false, '纯线框'],
    ]) {
      const prevFrame = await page.locator('#walker').getAttribute('data-frame');
      await sel.selectOption(ch, { force: true });
      const currentWire = (await page.locator('#walker').getAttribute('data-wire')) === 'true';
      if (ch !== 'wire' && currentWire !== wireOn) {
        await page.evaluate(() => document.querySelector('#wire').click());
      }
      await page.waitForFunction(prev => document.querySelector('#walker').dataset.frame !== prev, prevFrame);
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      const s = await page.screenshot({ type: 'png' });
      chanPanels.push({ label, b64: s.toString('base64') });
    }
    const chanB64 = await page.evaluate(
      async ({ panels, w, h }) => {
        const pw = 480;
        const ph = Math.round((pw * h) / w);
        const cap = 34;
        const c = document.createElement('canvas');
        c.width = pw * 4;
        c.height = (ph + cap) * 2;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#181c1a';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.font = '600 17px "Microsoft YaHei",sans-serif';
        for (const [i, p] of panels.entries()) {
          const img = new Image();
          img.src = 'data:image/png;base64,' + p.b64;
          await img.decode();
          const x = (i % 4) * pw;
          const y = Math.floor(i / 4) * (ph + cap);
          ctx.fillStyle = '#e4efe7';
          ctx.fillText(p.label, x + 12, y + 23);
          ctx.drawImage(img, x, y + cap, pw, ph);
        }
        return c.toDataURL('image/png').split(',')[1];
      },
      { panels: chanPanels, w: REF_W, h: REF_H },
    );
    await writeFile(join(outDir, '渲染通道与线框.png'), Buffer.from(chanB64, 'base64'));

    // 3. 打包单文件离线展台 HTML
    const packed = await esbuild.build({
      entryPoints: ['src/exhibits/walker/main.js'],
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
    const compressed = gzipSync(scriptBytes, { level: 9 }).toString('base64');
    const [tpl, threeLic, fontLic] = await Promise.all([
      readFile('pages/walker.html', 'utf8'),
      readFile('node_modules/three/LICENSE', 'utf8'),
      readFile('node_modules/@fontsource/barlow-condensed/LICENSE', 'utf8'),
    ]);
    const portable = tpl
      .replace('<link rel="stylesheet" href="./walker.css">', () => '<style>' + inlineCss + '</style>')
      .replace(
        '<script type="module" src="./walker.js"></script>',
        () => `<script>(${startOffline.toString()})("${compressed}");</script>`,
      )
      .replace('</html>', () => `<!--\n${threeLic}\n${fontLic}\n-->\n</html>`);
    await writeFile(join(outDir, 'D350四足机甲.html'), portable);
    const sampleDir = join(outDir, '外观样件');
    await mkdir(sampleDir, { recursive: true });
    await writeFile(join(sampleDir, '四足机甲外观样件.html'),
      portable.replace('<canvas id="walker"', '<canvas id="walker" data-default-clip="static"'));

    // 4. 生成「导弹发射分镜关键帧.png」6 格图版（全流程关键高光时刻）
    const kfSpecs = [
      ['1.0', '01 · 参考定场 (1.0s)'],
      ['6.8', '02 · 沉腰驻锄部署 (6.8s)'],
      ['11.0', '03 · 翼舱上仰开舱锁定 (11.0s)'],
      ['12.42', '04 · 首弹冷弹与点火爆燃 (12.42s)'],
      ['14.35', '05 · 交替齐射火药烟弧 (14.35s)'],
      ['18.0', '06 · 散热排烟与余烟 (18.0s)'],
    ];
    const kfPanels = [];
    for (const [sec, label] of kfSpecs) {
      const s = await snap(`clip=salvo&time=${sec}`);
      kfPanels.push({ label, b64: s.toString('base64') });
    }
    const kfB64 = await page.evaluate(
      async ({ panels, w, h }) => {
        const pw = 560;
        const ph = Math.round((pw * h) / w);
        const cap = 34;
        const c = document.createElement('canvas');
        c.width = pw * 2;
        c.height = (ph + cap) * 3;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#181c1a';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.font = '600 17px "Microsoft YaHei",sans-serif';
        for (const [i, p] of panels.entries()) {
          const img = new Image();
          img.src = 'data:image/png;base64,' + p.b64;
          await img.decode();
          const x = (i % 2) * pw;
          const y = Math.floor(i / 2) * (ph + cap);
          ctx.fillStyle = '#e4efe7';
          ctx.fillText(p.label, x + 14, y + 24);
          ctx.drawImage(img, x, y + cap, pw, ph);
        }
        return c.toDataURL('image/png').split(',')[1];
      },
      { panels: kfPanels, w: REF_W, h: REF_H },
    );
    await writeFile(join(outDir, '导弹发射分镜关键帧.png'), Buffer.from(kfB64, 'base64'));

    // 4.5 生成「机械连杆结构验收.png」4 格图版（专检正后/后上/后斜/低侧视角下的摇臂、油缸、滑轨与四足刚体 IK）
    const mechSpecs = [
      ['14.2', [0.0, 1.85, -4.45], [0.0, 1.55, -0.35], '01 · 正后平视 展开齐射 (14.2s)'],
      ['14.2', [1.55, 3.65, -3.55], [0.0, 1.65, -0.25], '02 · 后上斜视 展开齐射 (14.2s)'],
      ['11.0', [-2.15, 2.35, -3.75], [0.0, 1.68, -0.15], '03 · 右后斜视 开舱锁定 (11.0s)'],
      ['6.8', [4.25, 1.15, -0.15], [0.0, 1.05, -0.05], '04 · 左侧低视 沉腰驻锄 (6.8s)'],
    ];
    const mechPanels = [];
    for (const [sec, eye, target, label] of mechSpecs) {
      await enter(`clip=salvo&time=${sec}&view=rear`);
      await page.evaluate(
        ({ eyePos, targetPos, secNum }) => {
          const dbg = window.__walkerDebug;
          dbg.camera.position.fromArray(eyePos);
          dbg.controls.target.fromArray(targetPos);
          dbg.controls.update();
          dbg.fx?.update(dbg.rig, 'salvo', secNum, dbg.camera);
        },
        { eyePos: eye, targetPos: target, secNum: Number(sec) },
      );
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      const s = await page.screenshot({ type: 'png' });
      mechPanels.push({ label, b64: s.toString('base64') });
    }
    const mechB64 = await page.evaluate(
      async ({ panels, w, h }) => {
        const pw = 560;
        const ph = Math.round((pw * h) / w);
        const cap = 34;
        const c = document.createElement('canvas');
        c.width = pw * 2;
        c.height = (ph + cap) * 2;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#181c1a';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.font = '600 17px "Microsoft YaHei",sans-serif';
        for (const [i, p] of panels.entries()) {
          const img = new Image();
          img.src = 'data:image/png;base64,' + p.b64;
          await img.decode();
          const x = (i % 2) * pw;
          const y = Math.floor(i / 2) * (ph + cap);
          ctx.fillStyle = '#e4efe7';
          ctx.fillText(p.label, x + 14, y + 24);
          ctx.drawImage(img, x, y + cap, pw, ph);
        }
        return c.toDataURL('image/png').split(',')[1];
      },
      { panels: mechPanels, w: REF_W, h: REF_H },
    );
    await writeFile(join(outDir, '机械连杆结构验收.png'), Buffer.from(mechB64, 'base64'));

    // 5. 断网环境自动验证离线展台的默认自播、接管/恢复运镜、音效开关与静态复位/通道切换
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(join(outDir, 'D350四足机甲.html')).href);
    await page.locator('#walker[data-ready="true"][data-clip="sequence"]').waitFor();
    await page.waitForFunction(() => document.querySelector('#motion-time').valueAsNumber > 0.2);

    // 验证接管相机显示「恢复运镜」后再点回恢复
    await page.locator('#walker').focus();
    await page.keyboard.press('ArrowRight');
    await page.locator('#resume-tour').waitFor({ state: 'visible' });
    await page.locator('#resume-tour').click();
    await page.locator('#resume-tour').waitFor({ state: 'hidden' });

    // 验证音效按钮点击不报错
    await page.locator('#sound-toggle').click();

    // 验证静态复位、机位、通道与线框切换
    await page.getByRole('button', { name: '静态复位' }).click();
    await page.locator('#walker[data-clip="static"]').waitFor();
    await page.getByRole('button', { name: '正面' }).click();
    await page.locator('#walker[data-view="front"]').waitFor();
    await page.getByRole('button', { name: '参考机位' }).click();
    await page.locator('#walker[data-view="hero"]').waitFor();
    await page.getByRole('combobox', { name: '显示通道' }).selectOption('clay');
    await page.locator('#walker[data-channel="clay"]').waitFor();
    await page.getByRole('button', { name: '叠加线框' }).click();
    await page.locator('#walker[data-wire="true"]').waitFor();
    await page.getByRole('combobox', { name: '显示通道' }).selectOption('beauty');
    await page.getByRole('button', { name: '叠加线框' }).click();
    console.log('已验证离线展台默认自播、分镜运镜接管与恢复、音效按钮、静态复位与全部通道切换。');
  }

  if (errors.length) throw new Error('渲染报错:\n' + errors.join('\n'));
  console.log('视觉验收图已导出至:', outDir);
} finally {
  await browser?.close();
  await server.dispose();
}
