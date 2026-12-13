import { chromium } from 'playwright';
import * as esbuild from 'esbuild';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { buildProduction } from '../build.mjs';
import { verifyGlbHeader } from '../../src/exhibits/scout/geometry-audit.mjs';
import { VIEWS } from '../../src/exhibits/scout/specs.js';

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

const DEFAULT_FBX = process.env.SCOUT_FBX_PATH || '';

const { values } = parseArgs({
  options: {
    fbx: { type: 'string', default: DEFAULT_FBX },
    out: { type: 'string', default: '交付/荒漠侦察四足机器人' },
    quick: { type: 'boolean', default: false },
  },
});

const out = resolve(values.out);
const deliverables = new Map();
const errors = [];

await buildProduction();

// 仅用于同机位视觉对比的临时原版 FBX 渲染束（绝不打包进 dist 或离线 HTML）
const fbxViewerBuild = await esbuild.build({
  stdin: {
    contents: `
      import * as THREE from 'three';
      import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
      import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
      import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
      import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
      import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
      import { surfaceChannels, WireOverlay } from './src/exhibits/scout/channels.js';
      import { setupStudio } from './src/exhibits/scout/studio.js';

      window.initOrigFbx = async function() {
        const resp = await fetch('/__orig.fbx');
        const ab = await resp.arrayBuffer();
        const group = new FBXLoader().parse(ab, '');
        group.updateMatrixWorld(true);
        const rb = new THREE.Box3().setFromObject(group);
        const rc = new THREE.Vector3(); rb.getCenter(rc);
        const S = 0.01;
        group.scale.setScalar(S);
        group.position.set(-rc.x * S, -rb.min.y * S, -rc.z * S);

        const origMats = new Map();
        const clayMat = new THREE.MeshStandardMaterial({ color: 0xd9dcdf, roughness: 0.78, metalness: 0.0 });
        group.traverse(o => {
          if (!o.isMesh) return;
          const old = o.material;
          const std = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: old.map || null,
            normalMap: old.normalMap || null,
            roughness: 0.65,
            metalness: 0.12,
            side: THREE.DoubleSide,
          });
          if (std.map) std.map.colorSpace = THREE.SRGBColorSpace;
          origMats.set(o, std);
          o.material = std;
          o.castShadow = true;
          o.receiveShadow = true;
        });

        const canvas = document.getElementById('c');
        const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
        renderer.setSize(900, 620, false);
        renderer.setPixelRatio(1);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.02;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x20262e);
        const studio = setupStudio(scene, renderer);
        scene.add(group);
        const camera = new THREE.PerspectiveCamera(28, 900 / 620, 0.04, 30);
        const channels = surfaceChannels(scene, group, camera, studio);

        const composer = new EffectComposer(renderer);
        const renderPass = new RenderPass(scene, camera);
        const output = new OutputPass();
        const wire = new WireOverlay(group, camera);
        composer.addPass(renderPass);
        composer.addPass(output);
        composer.addPass(wire);
        composer.setSize(900, 620);

        // 等待嵌入式贴图完成解码
        await new Promise(r => setTimeout(r, 700));

        window.renderFbxShot = ({ pos, target, fov = 28, style = 'beauty', w = 900, h = 620 }) => {
          renderer.setSize(w, h, false);
          composer.setSize(w, h);
          camera.aspect = w / h;
          camera.fov = fov;
          camera.position.set(...pos);
          camera.lookAt(...target);
          camera.updateProjectionMatrix();

          const isClay = style === 'clay';
          const isWireOnly = style === 'wire';
          const isNormal = style === 'normal';

          if (isNormal) {
            channels.select('normal');
            renderer.toneMapping = THREE.NoToneMapping;
            renderPass.enabled = true;
            output.enabled = true;
            wire.enabled = false;
            wire.uniforms.wireOnly.value = false;
          } else {
            channels.select('beauty');
            studio.setMode(isClay ? 'clay' : isWireOnly ? 'hidden' : 'beauty');
            scene.background = new THREE.Color(isClay ? 0xeaeef2 : isWireOnly ? 0x1f242c : 0x20262e);
            renderer.toneMapping = isWireOnly ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
            renderPass.enabled = !isWireOnly;
            output.enabled = !isWireOnly;
            wire.enabled = isWireOnly || style === 'wireover';
            wire.uniforms.wireOnly.value = isWireOnly;

            for (const [mesh, mat] of origMats) {
              mesh.material = isClay ? clayMat : mat;
            }
          }
          composer.render();
        };
      };
    `,
    resolveDir: process.cwd(),
    loader: 'js',
  },
  bundle: true,
  format: 'iife',
  write: false,
});

const fbxJsText = fbxViewerBuild.outputFiles[0].text;
const hasFbx = Boolean(values.fbx) && existsSync(values.fbx);
const fbxBytes = hasFbx ? await readFile(values.fbx) : null;

// 同时提供 dist 静态文件与临时 FBX 对比路由
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/__fbx_compare.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><link rel="icon" href="data:,"></head><body style="margin:0"><canvas id="c" style="width:100vw;height:100vh;display:block"></canvas><script src="/__fbx_compare.js"></script></body></html>');
    return;
  }
  if (urlPath === '/__fbx_compare.js') {
    res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
    res.end(fbxJsText);
    return;
  }
  if (urlPath === '/__orig.fbx' && fbxBytes) {
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    res.end(fbxBytes);
    return;
  }
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const fp = resolve('dist', rel);
  if (!fp.startsWith(resolve('dist')) || !existsSync(fp)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = rel.slice(rel.lastIndexOf('.'));
  res.writeHead(200, { 'content-type': mime[ext] || 'application/octet-stream' });
  res.end(await readFile(fp));
});

await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
let browser;

try {
  const channel =
    process.env.EXHIBIT_BROWSER_CHANNEL ||
    (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined);
  browser = await chromium.launch({ channel, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  const cmpW = 900;
  const cmpH = 620;
  const page = await browser.newPage({ viewport: { width: cmpW, height: cmpH }, deviceScaleFactor: 1, locale: 'zh-CN' });
  page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('response', res => {
    if (res.status() >= 400) errors.push(`HTTP ${res.status()}: ${res.url()}`);
  });

  // 1. 抓取原始 FBX 多视角同机位截图（若存在）
  const origShots = new Map();
  if (hasFbx) {
    await page.goto(`http://127.0.0.1:${port}/__fbx_compare.html`);
    await page.evaluate(() => window.initOrigFbx());
    for (const [key, label] of [
      ['hero', '参考 3/4 视角'],
      ['front', '正面 (+Z 光学头)'],
      ['side', '右侧面 (+X)'],
      ['rear', '背面 (-Z 功能舱)'],
    ]) {
      const cam = VIEWS.scene[key];
      await page.evaluate(
        ({ cam, w, h }) => {
          window.renderFbxShot({ pos: cam.pos, target: cam.target, fov: cam.fov, style: 'beauty', w, h });
          return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        },
        { cam, w: cmpW, h: cmpH },
      );
      origShots.set(key, { label, buf: await page.screenshot({ type: 'png' }) });
    }
    // 原始 FBX 白模与纯线框
    const heroCam = VIEWS.scene.hero;
    await page.evaluate(
      ({ cam, w, h }) => {
        window.renderFbxShot({ pos: cam.pos, target: cam.target, fov: cam.fov, style: 'clay', w, h });
        return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      },
      { cam: heroCam, w: cmpW, h: cmpH },
    );
    origShots.set('clay', { label: '原 FBX 白模', buf: await page.screenshot({ type: 'png' }) });

    await page.evaluate(
      ({ cam, w, h }) => {
        window.renderFbxShot({ pos: cam.pos, target: cam.target, fov: cam.fov, style: 'wire', w, h });
        return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      },
      { cam: heroCam, w: cmpW, h: cmpH },
    );
    origShots.set('wire', { label: '原 FBX 散顶点网格 (62,550 角顶点)', buf: await page.screenshot({ type: 'png' }) });

    // 原始 FBX 前颊斜角特写（成片 / 白模 / 视图空间法线，与用户反馈同机位）
    const closeupCam = { pos: [0.46, 0.56, 0.54], target: [0.05, 0.37, 0.14], fov: 28 };
    for (const [stKey, stLabel] of [
      ['beauty', '原始 FBX · 前颊特写成片'],
      ['clay', '原始 FBX · 前颊特写白模'],
      ['normal', '原始 FBX · 视图空间法线'],
    ]) {
      await page.evaluate(
        ({ cam, st, w, h }) => {
          window.renderFbxShot({ pos: cam.pos, target: cam.target, fov: cam.fov, style: st, w, h });
          return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        },
        { cam: closeupCam, st: stKey, w: cmpW, h: cmpH },
      );
      origShots.set(`closeup_${stKey}`, { label: stLabel, buf: await page.screenshot({ type: 'png' }) });
    }
  }

  // 2. 抓取程序化重构模型同机位截图 + 网格审计
  const base = `http://127.0.0.1:${port}/scout.html`;
  await page.goto(`${base}?capture=1&part=scene&view=hero`);
  await page.locator('#scout[data-ready="true"]').waitFor();

  const auditReport = await page.evaluate(() => window.__SCOUT_DEBUG__.getAudit());
  console.log('=== 程序化重构网格与几何审计 ===');
  console.log(JSON.stringify(auditReport, null, 2));

  async function take(opts) {
    await page.evaluate(cfg => {
      window.__SCOUT_DEBUG__.setView(cfg);
      return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    }, opts);
    return page.screenshot({ type: 'png' });
  }

  const newShots = new Map();
  for (const key of ['hero', 'front', 'side', 'rear']) {
    newShots.set(key, await take({ part: 'scene', view: key, channel: 'beauty', wire: false }));
  }
  deliverables.set('重构主视角.png', newShots.get('hero'));

  // 合成「原 FBX vs 程序化重构 + 50% 叠图」四机位大对照图版
  if (hasFbx) {
    const rows = ['hero', 'front', 'side', 'rear'].map(key => ({
      label: origShots.get(key).label,
      orig: origShots.get(key).buf.toString('base64'),
      rebuilt: newShots.get(key).toString('base64'),
    }));
    const cmpSheet = await page.evaluate(
      async ({ rows, w, h, audit }) => {
        const cap = 38;
        const canvas = document.createElement('canvas');
        canvas.width = w * 3;
        canvas.height = (h + cap) * rows.length;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#14181e';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.font = '600 18px "Microsoft YaHei", sans-serif';
        const load = b64 =>
          new Promise((ok, fail) => {
            const img = new Image();
            img.onload = () => ok(img);
            img.onerror = fail;
            img.src = 'data:image/png;base64,' + b64;
          });
        for (let r = 0; r < rows.length; r++) {
          const y = r * (h + cap);
          const [imgO, imgN] = await Promise.all([load(rows[r].orig), load(rows[r].rebuilt)]);
          const titles = [
            `原始 FBX · ${rows[r].label} (仅 Base+Normal)`,
            `方案 A+2 · ${rows[r].label} (软硬边/加权法线/PBR)`,
            `50% 半透明叠图校形 · ${rows[r].label}`,
          ];
          for (let c = 0; c < 3; c++) {
            ctx.fillStyle = '#eef2f6';
            ctx.fillText(titles[c], c * w + 14, y + 25);
          }
          ctx.drawImage(imgO, 0, y + cap, w, h);
          ctx.drawImage(imgN, w, y + cap, w, h);
          ctx.drawImage(imgO, w * 2, y + cap, w, h);
          ctx.globalAlpha = 0.5;
          ctx.drawImage(imgN, w * 2, y + cap, w, h);
          ctx.globalAlpha = 1;
        }
        return canvas.toDataURL('image/png').split(',')[1];
      },
      { rows, w: 600, h: 413, audit: auditReport },
    );
    deliverables.set('对比_原FBX与程序化重构_多视角.png', Buffer.from(cmpSheet, 'base64'));

    // 合成「白模与线框拓扑对比」2x2 图版
    const newClay = await take({ part: 'scene', view: 'hero', channel: 'clay', wire: false });
    const newWire = await take({ part: 'scene', view: 'hero', channel: 'wire', wire: false });
    const topoSheet = await page.evaluate(
      async ({ items, w, h }) => {
        const cap = 40;
        const canvas = document.createElement('canvas');
        canvas.width = w * 2;
        canvas.height = (h + cap) * 2;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#14181e';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.font = '600 19px "Microsoft YaHei", sans-serif';
        for (let i = 0; i < items.length; i++) {
          const img = new Image();
          img.src = 'data:image/png;base64,' + items[i].b64;
          await img.decode();
          const x = (i % 2) * w;
          const y = Math.floor(i / 2) * (h + cap);
          ctx.fillStyle = '#eef2f6';
          ctx.fillText(items[i].label, x + 14, y + 26);
          ctx.drawImage(img, x, y + cap, w, h);
        }
        return canvas.toDataURL('image/png').split(',')[1];
      },
      {
        items: [
          { label: '原始 FBX · 白模（单一整体网格，后足悬空 +2.58mm）', b64: origShots.get('clay').buf.toString('base64') },
          { label: `方案 A+2 · 白模（57 子壳拆解，最大微平 ${auditReport.maxSmoothDispMm}mm）`, b64: newClay.toString('base64') },
          { label: `原始 FBX · 线框 (${auditReport.sourceCornerVerts.toLocaleString()} 非索引角顶点)`, b64: origShots.get('wire').buf.toString('base64') },
          { label: `方案 A+2 · 线框 (${auditReport.weldedVerts.toLocaleString()} 硬边分裂顶点, -${auditReport.vertexReductionPct}%)`, b64: newWire.toString('base64') },
        ],
        w: 680,
        h: 468,
      },
    );
    deliverables.set('对比_拓扑线框与白模优化.png', Buffer.from(topoSheet, 'base64'));

    // 合成「软硬边与前颊平滑优化」2x3 同机位特写对照图版
    const closeupCam = { pos: [0.46, 0.56, 0.54], target: [0.05, 0.37, 0.14], fov: 28 };
    async function takeCam(cam, display) {
      await page.evaluate(
        ({ cam, display }) => {
          window.__SCOUT_DEBUG__.setDisplay(display);
          window.__SCOUT_DEBUG__.setCamera(cam.pos, cam.target, cam.fov);
          return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        },
        { cam, display },
      );
      return page.screenshot({ type: 'png' });
    }
    const newCloseBeauty = await takeCam(closeupCam, { channel: 'beauty', wire: false });
    const newCloseClay = await takeCam(closeupCam, { channel: 'clay', wire: false });
    const newCloseNormal = await takeCam(closeupCam, { channel: 'normal', wire: false });
    await page.evaluate(() => window.__SCOUT_DEBUG__.setView({ part: 'scene', view: 'hero', channel: 'beauty', wire: false }));

    const hardSoftSheet = await page.evaluate(
      async ({ items, w, h }) => {
        const cap = 40;
        const canvas = document.createElement('canvas');
        canvas.width = w * 3;
        canvas.height = (h + cap) * 2;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#14181e';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.font = '600 17px "Microsoft YaHei", sans-serif';
        for (let i = 0; i < items.length; i++) {
          const img = new Image();
          img.src = 'data:image/png;base64,' + items[i].b64;
          await img.decode();
          const x = (i % 3) * w;
          const y = Math.floor(i / 3) * (h + cap);
          ctx.fillStyle = '#eef2f6';
          ctx.fillText(items[i].label, x + 12, y + 26);
          ctx.drawImage(img, x, y + cap, w, h);
        }
        return canvas.toDataURL('image/png').split(',')[1];
      },
      {
        items: [
          { label: '原始 FBX · 前颊成片（全软边跨棱模糊 + 褶皱碎面）', b64: origShots.get('closeup_beauty').buf.toString('base64') },
          { label: '原始 FBX · 白模（凹坑凸肋明暗混杂）', b64: origShots.get('closeup_clay').buf.toString('base64') },
          { label: `原始 FBX · 法线（平均偏离面法线 ${auditReport.avgNormalDevDegBefore}°）`, b64: origShots.get('closeup_normal').buf.toString('base64') },
          { label: '方案 2 优化 · 前颊成片（34°硬边锁棱 + 加权法线）', b64: newCloseBeauty.toString('base64') },
          { label: `方案 2 优化 · 白模（局部保边熨平 ≤${auditReport.maxSmoothDispMm}mm）`, b64: newCloseClay.toString('base64') },
          { label: `方案 2 优化 · 法线（硬边 ${auditReport.hardEdges} 条, 偏离降至 ${auditReport.avgNormalDevDegAfter}°）`, b64: newCloseNormal.toString('base64') },
        ],
        w: 620,
        h: 427,
      },
    );
    deliverables.set('对比_软硬边与前颊平滑优化.png', Buffer.from(hardSoftSheet, 'base64'));
  }

  if (!values.quick) {
    // 3. 九种显示通道与线框拼版
    await page.setViewportSize({ width: 900, height: 600 });
    const channelSpec = [
      { ch: 'beauty', wire: true, label: '成片叠加线框' },
      { ch: 'clay', wire: false, label: '白模（中性哑光）' },
      { ch: 'albedo', wire: false, label: '基础色' },
      { ch: 'normal', wire: false, label: '法线' },
      { ch: 'roughness', wire: false, label: '粗糙度' },
      { ch: 'metalness', wire: false, label: '金属度' },
      { ch: 'ao', wire: false, label: '环境遮蔽 (GTAO)' },
      { ch: 'depth', wire: false, label: '深度' },
      { ch: 'wire', wire: false, label: '纯线框' },
    ];
    const panels = [];
    for (const item of channelSpec) {
      const shot = await take({ part: 'scene', view: 'hero', channel: item.ch, wire: item.wire });
      panels.push({ label: item.label, image: shot.toString('base64') });
    }
    const channelSheet = await page.evaluate(async panels => {
      const w = 480, h = 320, cap = 38;
      const canvas = document.createElement('canvas');
      canvas.width = w * 3;
      canvas.height = (h + cap) * 3;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#14181e';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = '600 18px "Microsoft YaHei", sans-serif';
      for (const [i, p] of panels.entries()) {
        const img = new Image();
        img.src = 'data:image/png;base64,' + p.image;
        await img.decode();
        const x = (i % 3) * w;
        const y = Math.floor(i / 3) * (h + cap);
        ctx.fillStyle = '#eef2f6';
        ctx.fillText(p.label, x + 14, y + 25);
        ctx.drawImage(img, x, y + cap, w, h);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, panels);
    deliverables.set('渲染通道与线框.png', Buffer.from(channelSheet, 'base64'));

    // 4. 动画关键帧六格分镜（静姿 / 左扫 / 右扫 / 迈步A / 迈步B / 下蹲折叠收纳）
    await page.setViewportSize({ width: 900, height: 620 });
    const animShots = [
      { clip: null, t: 0, label: '静态参考基准（雷达后倾 -14.5°）' },
      { clip: 'scan', t: 2.0, label: '雷达巡检 · 左向扇扫 +50°' },
      { clip: 'scan', t: 6.0, label: '雷达巡检 · 右向扇扫 -50°' },
      { clip: 'walk', t: 0.4, label: '四足行进 · 前左腿离地迈步' },
      { clip: 'walk', t: 2.0, label: '四足行进 · 前右腿离地迈步' },
      { clip: 'stow', t: 2.4, label: '低姿潜伏 · 降姿 6.8cm 并折收雷达' },
    ];
    const animPanels = [];
    for (const item of animShots) {
      await page.evaluate(cfg => {
        window.__SCOUT_DEBUG__.setView({ part: 'scene', view: 'hero', channel: 'beauty', wire: false, effects: true });
        if (!cfg.clip) window.__SCOUT_DEBUG__.restoreStatic(false);
        else window.__SCOUT_DEBUG__.seekAnimation(cfg.clip, cfg.t);
        return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      }, item);
      animPanels.push({ label: item.label, image: (await page.screenshot({ type: 'png' })).toString('base64') });
    }
    await page.evaluate(() => window.__SCOUT_DEBUG__.restoreStatic(false));

    const animSheet = await page.evaluate(async panels => {
      const w = 600, h = 413, cap = 38;
      const canvas = document.createElement('canvas');
      canvas.width = w * 3;
      canvas.height = (h + cap) * 2;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#14181e';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = '600 18px "Microsoft YaHei", sans-serif';
      for (const [i, p] of panels.entries()) {
        const img = new Image();
        img.src = 'data:image/png;base64,' + p.image;
        await img.decode();
        const x = (i % 3) * w;
        const y = Math.floor(i / 3) * (h + cap);
        ctx.fillStyle = '#eef2f6';
        ctx.fillText(p.label, x + 14, y + 25);
        ctx.drawImage(img, x, y + cap, w, h);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }, animPanels);
    deliverables.set('动画关键帧分镜.png', Buffer.from(animSheet, 'base64'));

    // 5. 交互展台界面（1366x860 & 1280x720 双比例防遮挡验证）与正交四视图
    await page.setViewportSize({ width: 1366, height: 860 });
    await page.goto(`${base}?part=scene&view=hero`);
    await page.locator('#scout[data-ready="true"]').waitFor();
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    deliverables.set('交互展台界面.png', await page.screenshot({ type: 'png' }));

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    deliverables.set('交互展台_16比9.png', await page.screenshot({ type: 'png' }));

    await page.setViewportSize({ width: 1400, height: 900 });
    await page.getByRole('button', { name: '四视图检视' }).click();
    await page.locator('#four-view-modal:not([hidden])').waitFor();
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    deliverables.set('单体四视图.png', await page.screenshot({ type: 'png' }));
    await page.getByRole('button', { name: '关闭（Esc）' }).click();

    // 6. 导出并验证优化后 GLB
    const glbB64 = await page.evaluate(() => window.__SCOUT_DEBUG__.exportGlbBase64());
    const glbBuf = Buffer.from(glbB64, 'base64');
    const glbInfo = verifyGlbHeader(glbBuf);
    console.log('=== GLB 导出校验 (ReconBot_AR04_Optimized.glb) ===');
    console.log(JSON.stringify(glbInfo, null, 2));
    deliverables.set('ReconBot_AR04_Optimized.glb', glbBuf);

    // 7. 打包完全离线的单文件 HTML（内联 CSS + woff2 字体 + gzip 压缩 IIFE 脚本）
    const packed = await esbuild.build({
      entryPoints: ['src/exhibits/scout/main.js'],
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
      readFile('pages/scout.html', 'utf8'),
      readFile('node_modules/three/LICENSE', 'utf8'),
      readFile('node_modules/@fontsource/barlow-condensed/LICENSE', 'utf8'),
    ]);
    const portable = template
      .replace('<link rel="stylesheet" href="./scout.css">', () => `<style>${inlineCss}</style>`)
      .replace(
        '<script type="module" src="./scout.js"></script>',
        () => `<script>(${startOffline.toString()})("${compressedScript}");</script>`,
      )
      .replace('</html>', () => `<!--\n${threeLicense}\n${fontLicense}\n-->\n</html>`);
    const htmlBytes = Buffer.byteLength(portable, 'utf8');
    console.log(`=== 离线单文件 HTML 体积 === ${(htmlBytes / 1024 / 1024).toFixed(2)} MB (${htmlBytes.toLocaleString()} bytes)`);
    if (htmlBytes >= 10 * 1024 * 1024) {
      throw new Error(`离线单文件体积超过 10MB 限制: ${htmlBytes} bytes`);
    }
    deliverables.set('荒漠侦察四足机器人展台.html', portable);
  }

  await mkdir(out, { recursive: true });
  for (const [name, data] of deliverables) {
    await writeFile(join(out, name), data);
  }

  if (!values.quick) {
    // 8. 断网状态下 file:// 实测离线单文件全部核心交互 + 零漂移断言
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(join(out, '荒漠侦察四足机器人展台.html')).href);
    await page.locator('#scout[data-ready="true"]').waitFor();

    for (const view of ['front', 'side', 'rear', 'top', 'radar', 'leg', 'hero']) {
      await page.locator(`button[data-view="${view}"]`).click();
      await page.locator(`#scout[data-view="${view}"]`).waitFor();
    }
    for (const part of ['hull', 'radar', 'legs', 'scene']) {
      await page.locator(`button[data-part="${part}"]`).click();
      await page.locator(`#scout[data-part="${part}"]`).waitFor();
    }

    await page.getByRole('combobox', { name: '显示通道' }).selectOption('clay');
    await page.locator('#scout[data-channel="clay"]').waitFor();
    await page.getByRole('button', { name: '叠加线框' }).click();
    await page.locator('#scout[data-wire="true"]').waitFor();
    await page.getByRole('combobox', { name: '显示通道' }).selectOption('beauty');
    await page.getByRole('button', { name: '叠加线框' }).click();

    // 播放中段定格 -> 切通道和线框 -> 切回成片验证机位零漂移 -> 静态复位
    await page.locator('button[data-clip="walk"]').click();
    await page.locator('#anim-play').click();
    await page.waitForTimeout(350);
    await page.locator('#anim-play').click();
    const camBefore = await page.evaluate(() => window.__SCOUT_DEBUG__.getState().cameraPos);
    await page.getByRole('combobox', { name: '显示通道' }).selectOption('normal');
    await page.locator('#scout[data-channel="normal"]').waitFor();
    await page.getByRole('button', { name: '叠加线框' }).click();
    await page.getByRole('button', { name: '叠加线框' }).click();
    await page.getByRole('combobox', { name: '显示通道' }).selectOption('beauty');
    const camAfter = await page.evaluate(() => window.__SCOUT_DEBUG__.getState().cameraPos);
    if (camBefore.some((v, idx) => Math.abs(v - camAfter[idx]) > 1e-3)) {
      throw new Error(`定格切换通道后相机发生漂移: ${camBefore} -> ${camAfter}`);
    }
    await page.locator('#anim-reset').click();
    await page.locator('#scout[data-anim="static"]').waitFor();

    await page.getByRole('button', { name: '四视图检视' }).click();
    await page.locator('#four-view-modal:not([hidden])').waitFor();
    await page.getByRole('button', { name: '关闭（Esc）' }).click();
  }

  if (errors.length) throw new Error(errors.join('\n'));
  console.log(values.quick ? '快速对照图已输出。' : `全部对比图、GLB 校验与离线展台实测通过 -> ${out}`);
} finally {
  await browser?.close();
  server.close();
}
