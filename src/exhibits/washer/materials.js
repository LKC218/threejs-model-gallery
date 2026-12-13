import * as T from 'three';

// 确定性伪随机，保证程序化表面纹理在各次渲染中完全一致
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. 吹塑 HDPE 半透明乳白塑料微磨砂粗糙度与微小颗粒凹凸贴图
function createHdpeMaps() {
  if (typeof document === 'undefined') return { bumpMap: null, roughnessMap: null };
  const size = 256;
  const rand = mulberry32(20260301);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');
  const bImg = bCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);

  // 低频模具吹塑肌理 + 高频细腻雾面颗粒
  const grid = 16;
  const low = new Float32Array(grid * grid);
  for (let i = 0; i < low.length; i++) low[i] = rand();

  const sampleLow = (u, v) => {
    const gx = u * grid;
    const gy = v * grid;
    const x0 = Math.floor(gx) % grid;
    const y0 = Math.floor(gy) % grid;
    const x1 = (x0 + 1) % grid;
    const y1 = (y0 + 1) % grid;
    const fx = gx - Math.floor(gx);
    const fy = gy - Math.floor(gy);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = low[y0 * grid + x0] * (1 - sx) + low[y0 * grid + x1] * sx;
    const b = low[y1 * grid + x0] * (1 - sx) + low[y1 * grid + x1] * sx;
    return a * (1 - sy) + b * sy;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nLow = sampleLow(x / size, y / size);
      const nFine = rand();
      const bump = Math.round(112 + nLow * 26 + nFine * 14);
      const rough = Math.round(102 + nLow * 18 + nFine * 12); // ~0.40 - 0.52
      bImg.data[idx] = bump;
      bImg.data[idx + 1] = bump;
      bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;

      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
    }
  }
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const bumpMap = new T.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = T.RepeatWrapping;
  bumpMap.repeat.set(3, 3);

  const roughnessMap = new T.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = T.RepeatWrapping;
  roughnessMap.repeat.set(3, 3);

  return { bumpMap, roughnessMap };
}

// 2. PA66-GF 工程黑塑喷砂咬花法线贴图（细腻 512px 汽车级微磨砂咬花）
function createPa66NormalMap() {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const rand = mulberry32(8842107);
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) {
    h[i] = rand() * 0.65 + rand() * 0.35;
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const strength = 0.85;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (h[y * size + xp] - h[y * size + xm]) * strength;
      const dy = (h[yp * size + x] - h[ym * size + x]) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = invLen;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const normalMap = new T.CanvasTexture(canvas);
  normalMap.wrapS = normalMap.wrapT = T.RepeatWrapping;
  normalMap.repeat.set(6, 6);
  return normalMap;
}

// 3. 洗涤泵壳体浅灰激光打标纹理（对应 B01 壳体标识工艺）
function createPumpLaserMarkMap() {
  if (typeof document === 'undefined') return null;
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(182, 190, 196, 0.58)';
  ctx.font = '600 32px "Consolas", "Courier New", monospace';
  ctx.fillText('XP-M03  12V DC', w / 2, 74);

  ctx.fillStyle = 'rgba(166, 174, 182, 0.48)';
  ctx.font = '500 24px "Consolas", "Courier New", monospace';
  ctx.fillText('SL/W-12V-01', w / 2, 126);
  ctx.fillText('PA66-GF30  260418', w / 2, 172);

  // 细微极性标识（+ / -）
  ctx.strokeStyle = 'rgba(176, 184, 190, 0.42)';
  ctx.lineWidth = 2;
  ctx.strokeRect(w * 0.22, 34, w * 0.56, 176);

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

// 4. 镀锌金属嵌件衬套细拉丝贴图
function createBrushedMetalMap() {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const rand = mulberry32(44192);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  for (let y = 0; y < size; y++) {
    const v = Math.round(168 + rand() * 44);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(0, y, size, 1);
  }
  const tex = new T.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

export function createWasherMaterials() {
  const hdpeMaps = createHdpeMaps();
  const pa66Normal = createPa66NormalMap();
  const pumpLabelMap = createPumpLaserMarkMap();
  const brushedMap = createBrushedMetalMap();

  // 1) 吹塑乳白半透明 HDPE 洗涤壶主材质（增强吹塑圆角层次感与柔和半透光，避免过曝发白）
  const tankHdpe = new T.MeshPhysicalMaterial({
    name: 'HDPE_Translucent_White',
    color: new T.Color('#d4dae0'),
    roughness: 0.45,
    metalness: 0.0,
    bumpMap: hdpeMaps.bumpMap,
    bumpScale: 0.00022,
    roughnessMap: hdpeMaps.roughnessMap,
    clearcoat: 0.16,
    clearcoatRoughness: 0.38,
    sheen: 0.28,
    sheenRoughness: 0.60,
    sheenColor: new T.Color('#f0f4f8'),
    transmission: 0.05,
    thickness: 0.014,
    ior: 1.52,
  });

  // 2) 洗涤泵 PA66-GF30 喷砂咬花工程黑塑
  const pumpPa66 = new T.MeshStandardMaterial({
    name: 'PA66_GF30_MatteBlack',
    color: new T.Color('#1d2025'),
    roughness: 0.54,
    metalness: 0.04,
    normalMap: pa66Normal,
    normalScale: new T.Vector2(0.16, 0.16),
  });

  // 3) 泵体浅灰激光打标透明贴片材质
  const pumpLaserMark = new T.MeshStandardMaterial({
    name: 'Pump_LaserMarking',
    map: pumpLabelMap,
    transparent: true,
    opacity: 0.85,
    roughness: 0.62,
    metalness: 0.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // 4) EPDM 深黑哑光密封橡胶（加液口胶圈、泵进水胶圈）
  const epdmRubber = new T.MeshStandardMaterial({
    name: 'EPDM_Seal_Rubber',
    color: new T.Color('#141619'),
    roughness: 0.72,
    metalness: 0.0,
    normalMap: pa66Normal,
    normalScale: new T.Vector2(0.14, 0.14),
  });

  // 5) 前风窗洗涤软管（实车为极低光泽深黑软管，微光滑于 EPDM 胶圈）
  const hoseRubber = new T.MeshStandardMaterial({
    name: 'WasherHose_EPDM',
    color: new T.Color('#1a1d21'),
    roughness: 0.62,
    metalness: 0.02,
    normalMap: pa66Normal,
    normalScale: new T.Vector2(0.08, 0.08),
  });

  // 6) 安装耳镀锌金属嵌件衬套
  const zincBushing = new T.MeshStandardMaterial({
    name: 'ZincSteel_Bushing',
    color: new T.Color('#c2c8ce'),
    map: brushedMap,
    roughness: 0.34,
    metalness: 0.86,
  });

  // 7) 泵顶 2 针插座内部镀锡铜插片
  const terminalMetal = new T.MeshStandardMaterial({
    name: 'TinBrass_TerminalPin',
    color: new T.Color('#d2c5a3'),
    roughness: 0.28,
    metalness: 0.90,
  });

  // 8) 内部暗腔封口材质（加液管内孔底、喷嘴内孔深处）
  const darkCavity = new T.MeshStandardMaterial({
    name: 'Cavity_InteriorDark',
    color: new T.Color('#0c0e11'),
    roughness: 0.92,
    metalness: 0.0,
  });

  // --- 手册蓝高亮模式专用对照材质（还原 A01 / A02 D01-WM2024-13-0068 视觉） ---
  const manualBlueTank = new T.MeshStandardMaterial({
    name: 'ManualBlue_Tank',
    color: new T.Color('#1b94be'),
    roughness: 0.44,
    metalness: 0.02,
  });
  const manualBluePump = new T.MeshStandardMaterial({
    name: 'ManualBlue_Pump',
    color: new T.Color('#1484ac'),
    roughness: 0.48,
    metalness: 0.02,
  });
  const manualBlueHose = new T.MeshStandardMaterial({
    name: 'ManualBlue_Hose',
    color: new T.Color('#24a6d2'),
    roughness: 0.42,
    metalness: 0.02,
  });
  const manualBlueSeal = new T.MeshStandardMaterial({
    name: 'ManualBlue_Detail',
    color: new T.Color('#137a9e'),
    roughness: 0.55,
    metalness: 0.02,
  });

  return {
    tankHdpe,
    pumpPa66,
    pumpLaserMark,
    epdmRubber,
    hoseRubber,
    zincBushing,
    terminalMetal,
    darkCavity,
    manualBlue: {
      tank: manualBlueTank,
      pump: manualBluePump,
      hose: manualBlueHose,
      seal: manualBlueSeal,
    },
  };
}
