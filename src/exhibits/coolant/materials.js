import * as T from 'three';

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

function makeCanvasTexture(width, height, draw, { srgb = true, repeat = [1, 1], anisotropy = 4 } = {}) {
  if (typeof document === 'undefined') {
    const tex = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

// 注塑 HDPE 微颗粒纹理：roughnessMap 在 0.84~0.98 范围波动，配合 material.roughness=0.38 得到真实的 ~0.35 缎面注塑质感
function createHdpeTextures() {
  const rand = mulberry32(76060);
  const roughMap = makeCanvasTexture(256, 256, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const n = (rand() - 0.5) * 32;
      const v = Math.max(195, Math.min(252, Math.round(230 + n)));
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v;
      img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, { srgb: false, repeat: [6, 4] });

  const bumpMap = makeCanvasTexture(256, 256, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const v = Math.max(0, Math.min(255, Math.round(128 + (rand() - 0.5) * 34)));
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v;
      img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, { srgb: false, repeat: [8, 5] });

  return { roughMap, bumpMap };
}

// 透明编织 PVC 软管：斜向菱形纤维增强网（参考 排放管_编织软管快接头.jpg）
function createBraidedHoseTextures() {
  const colorMap = makeCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#c4dfd0';
    ctx.fillRect(0, 0, w, h);

    // 淡青绿透明 PVC 基底上的清晰白色斜向加强编织纤维网
    ctx.strokeStyle = 'rgba(252, 255, 253, 0.92)';
    ctx.lineWidth = 4.6;
    const step = 24;
    for (let x = -h; x < w + h; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h, h);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x + h, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    // 编织纤维间柔和阴影线，增强浅色棚内辨识度
    ctx.strokeStyle = 'rgba(92, 134, 114, 0.28)';
    ctx.lineWidth = 1.6;
    for (let x = -h; x < w + h; x += step) {
      ctx.beginPath();
      ctx.moveTo(x + 4, 0);
      ctx.lineTo(x + h + 4, h);
      ctx.stroke();
    }

    // 工业耐压软管红/蓝双色追踪线
    ctx.strokeStyle = 'rgba(195, 76, 66, 0.42)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.24);
    ctx.lineTo(w, h * 0.24);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(34, 132, 108, 0.36)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.74);
    ctx.lineTo(w, h * 0.74);
    ctx.stroke();
  }, { srgb: true, repeat: [18, 1.5] });

  const bumpMap = makeCanvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#505050';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#f0f0f0';
    ctx.lineWidth = 2.6;
    const step = 12;
    for (let x = -h; x < w + h; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h, h);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x + h, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  }, { srgb: false, repeat: [18, 1.5] });

  return { colorMap, bumpMap };
}

// 滚花金属快速接头菱形网纹贴图
function createKnurlTexture() {
  return makeCanvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#242424';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#f2f2f2';
    ctx.lineWidth = 3.4;
    const step = 16;
    for (let x = -h; x < w + h; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h, h);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x + h, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  }, { srgb: false, repeat: [4, 1] });
}

// 蓝色耐压硅胶过渡套管 + 白色新能源电池冷却液维护标签（参考 Tesla 1133843-00-C）
function createSleeveLabelTexture() {
  return makeCanvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1540a8';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 1);

    ctx.fillStyle = '#f2f5f7';
    ctx.fillRect(0, 72, w, 112);
    ctx.fillStyle = '#cad3dc';
    ctx.fillRect(0, 72, w, 4);
    ctx.fillRect(0, 180, w, 4);

    ctx.fillStyle = '#121a22';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 28px "Consolas", "Arial", sans-serif';
    ctx.fillText('EV-COOLANT DRAIN', w * 0.5, 112);
    ctx.font = '600 19px "Consolas", "Arial", sans-serif';
    ctx.fillStyle = '#28415a';
    ctx.fillText('BATTERY LOOP · LOW COND.', w * 0.5, 148);
  }, { srgb: true, repeat: [1, 1] });
}

export function createCoolantMaterials() {
  const hdpeTex = createHdpeTextures();
  const braidTex = createBraidedHoseTextures();
  const knurlMap = createKnurlTexture();
  const sleeveMap = createSleeveLabelTexture();

  // 1. 绿色注塑 HDPE 塑料盆（精准贴近图1饱和鲜亮的冷却液祖母绿）
  const panHdpe = new T.MeshPhysicalMaterial({
    name: '绿色HDPE接液盆',
    color: new T.Color('#00873a'),
    roughness: 0.35,
    roughnessMap: hdpeTex.roughMap,
    bumpMap: hdpeTex.bumpMap,
    bumpScale: 0.00026,
    metalness: 0.0,
    clearcoat: 0.34,
    clearcoatRoughness: 0.24,
    side: T.FrontSide,
  });

  // 2. 透明编织 PVC 排放软管外壁
  const hoseOuter = new T.MeshPhysicalMaterial({
    name: '透明编织PVC软管',
    color: new T.Color('#def3e8'),
    map: braidTex.colorMap,
    bumpMap: braidTex.bumpMap,
    bumpScale: 0.0008,
    roughness: 0.22,
    metalness: 0.0,
    transparent: true,
    opacity: 0.78,
    clearcoat: 0.72,
    clearcoatRoughness: 0.14,
    depthWrite: false,
    side: T.FrontSide,
  });

  // 3. 软管内腔（淡青绿透明内壁）
  const hoseInner = new T.MeshPhysicalMaterial({
    name: '软管内腔壁',
    color: new T.Color('#9ecab6'),
    roughness: 0.28,
    metalness: 0.02,
    transparent: true,
    opacity: 0.52,
    side: T.DoubleSide,
  });

  // 4. 镀镍拉丝金属快速接头
  const couplerMetal = new T.MeshStandardMaterial({
    name: '镀镍快接头主体',
    color: new T.Color('#cfd6db'),
    roughness: 0.25,
    metalness: 0.88,
  });

  // 5. 滚花锁紧套筒
  const couplerKnurl = new T.MeshStandardMaterial({
    name: '快接头滚花套筒',
    color: new T.Color('#c2c9cf'),
    roughness: 0.36,
    metalness: 0.84,
    bumpMap: knurlMap,
    bumpScale: 0.0022,
  });

  // 6. 不锈钢喉箍与阀体
  const stainless = new T.MeshStandardMaterial({
    name: '不锈钢喉箍与阀体',
    color: new T.Color('#b8c1c8'),
    roughness: 0.30,
    metalness: 0.86,
  });

  // 7. 精车黄铜六角接头与宝塔嘴
  const brass = new T.MeshStandardMaterial({
    name: '黄铜六角接头',
    color: new T.Color('#c89c3d'),
    roughness: 0.28,
    metalness: 0.88,
  });

  // 8. 蓝色耐压硅胶过渡套管（带 EV 标签）
  const blueSilicone = new T.MeshStandardMaterial({
    name: '蓝色硅胶过渡管',
    map: sleeveMap,
    roughness: 0.48,
    metalness: 0.02,
  });

  // 9. 黑色 PA66-GF30 原厂 VDA 快插接头与球阀手柄
  const darkPolymer = new T.MeshStandardMaterial({
    name: '黑色工程塑料接头',
    color: new T.Color('#1f252b'),
    roughness: 0.56,
    metalness: 0.04,
  });

  // 10. VDA 快插锁止卡扣（绿色安全扣）
  const lockClip = new T.MeshStandardMaterial({
    name: '快插锁止卡扣',
    color: new T.Color('#16b868'),
    roughness: 0.40,
    metalness: 0.02,
  });

  // 11. 氟橡胶密封圈与深孔内壁
  const rubberSeal = new T.MeshStandardMaterial({
    name: '氟橡胶密封圈',
    color: new T.Color('#131619'),
    roughness: 0.72,
    metalness: 0.0,
  });

  return {
    panHdpe,
    hoseOuter,
    hoseInner,
    couplerMetal,
    couplerKnurl,
    stainless,
    brass,
    blueSilicone,
    darkPolymer,
    lockClip,
    rubberSeal,
  };
}
