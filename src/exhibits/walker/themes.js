import * as T from 'three';
import { paintedTexture } from './surfaces.js';

// D350 运输车（src/carrier/surfaces.js）生化隔离核心色值基准
export const CARRIER_BIO_COLORS = {
  ochreBody: 0xbf922f,     // 赭黄舱漆
  ochrePanel: 0xd5a63e,    // 检修盖黄漆
  ochreStripe: '#d9a434',  // 斜切警示黄
  ochreInk: '#dfad40',     // 标识黄
  pineDark: 0x424b46,      // 后舱深松石绿灰
  pineDarkHex: '#424b46',
  pineDeep: 0x343d39,      // 暗松石战术绿灰
  pineDeepHex: '#343d39',
  noseBlack: 0x293230,     // 石墨绿黑前脸
  collarDark: 0x303632,    // 接口防护带暗绿灰
  frameDark: 0x22282a,     // 炭黑底盘
  insetBlack: 0x11171b,    // 深色凹槽
  railPutty: 0xa9a896,     // 护管粉末涂层灰绿
  utilityGrey: 0x788078,   // 灰绿附件漆
  steel: 0x66686a,         // 加工钢
  rubber: 0x242629,        // 硫化橡胶
  lampWhite: 0xfff9eb,     // 冷白主灯
  amber: 0xff751e,         // 琥珀警示灯
  creamInk: '#f3efcd',     // 暖米白字
  darkInk: '#18211e',      // 生化墨黑字
  nxInk: '#343b2e',        // NX05 深墨绿字
};

export const WALKER_THEMES = {
  original: {
    id: 'original',
    code: '原版',
    name: '原版薄荷绿',
    tagline: '薄荷绿灰主甲 + 工业砖橙鼻头 + 暗黑拼接棚拍',
    studio: 'dark-original',
    ui: 'original',
  },
  'bio-escort-dark': {
    id: 'bio-escort-dark',
    code: '方案 A',
    name: '隔离护卫型 · 暗棚',
    tagline: '复刻运输车斜切赭黄/深松石双色翼舱 + 石墨绿黑鼻头与双灯 + 暗黑黄线棚拍',
    studio: 'dark-bio',
    ui: 'bio-dark',
  },
  'bio-escort-bay': {
    id: 'bio-escort-bay',
    code: '方案 B',
    name: '隔离护卫型 · 混凝土库房',
    tagline: '方案 A 同款斜切拼色机甲 + 运输车同款灰绿预制混凝土隔离库房与斜射日光',
    studio: 'concrete-bay',
    ui: 'bio-bay',
  },
  'bio-tactical-dark': {
    id: 'bio-tactical-dark',
    code: '方案 C',
    name: '暗绿重装型 · 战术斜带',
    tagline: '深松石绿灰重装主调 + 翼舱锐利赭黄斜切警示带 + 赭黄胫甲与动力鼓黄环',
    studio: 'dark-bio',
    ui: 'bio-dark',
  },
  'bio-hazmat-bay': {
    id: 'bio-hazmat-bay',
    code: '方案 D',
    name: '全甲勤务型 · NX05 库房',
    tagline: '高可视全赭黄主舱与翼舱 + NX 05 折角框线铭牌 + 石墨绿黑腿甲与灰绿库房',
    studio: 'concrete-bay',
    ui: 'bio-bay',
  },
};

export const DEFAULT_THEME_ID = 'bio-escort-dark';

export function resolveThemeId(raw) {
  return raw && Object.hasOwn(WALKER_THEMES, raw) ? raw : DEFAULT_THEME_ID;
}

export function drawBiohazard(ctx, x, y, size, color = '#18211e') {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `${size}px "Segoe UI Symbol","Apple Symbols","Noto Sans Symbols 2",sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('☣︎', x, y);
  ctx.restore();
}

// 翼舱主壳（z: -1.50 .. +0.76, y: 1.54 .. 2.30）UV 映射为 u=(z+1.50)/2.26, v=(y-1.54)/0.76
// 在 Canvas 中 cx = u * w (左为尾部 -1.50，右为前端 +0.76)，cy = (1 - v) * h (上为顶 y=2.30，下为底 y=1.54)
function createPodLiveryMap(mode) {
  return paintedTexture(1024, 512, (ctx, w, h) => {
    const u = z => ((z + 1.50) / 2.26) * w;
    const v = y => (1 - (y - 1.54) / 0.76) * h;

    if (mode === 'escort-diagonal') {
      // 后段深松石绿灰底 + 前中段大斜切工业赭黄（严格复刻运输车正侧视图 `/` 方向斜切构图）
      ctx.fillStyle = CARRIER_BIO_COLORS.pineDarkHex;
      ctx.fillRect(0, 0, w, h);

      // 宽斜切赭黄主带：自前下向后上斜切（z=-0.32 @底 -> z=-0.94 @顶），生化标稳落前黄区，白字稳落后下深绿区
      ctx.fillStyle = CARRIER_BIO_COLORS.ochreStripe;
      ctx.beginPath();
      ctx.moveTo(u(-0.32), v(1.54));
      ctx.lineTo(u(-0.94), v(2.30));
      ctx.lineTo(w, v(2.30));
      ctx.lineTo(w, v(1.54));
      ctx.closePath();
      ctx.fill();

      // 尾部竖向收边黄条（呼应运输车尾端黄色竖护角）
      ctx.fillStyle = '#c89830';
      ctx.fillRect(0, 0, u(-1.37), h);

      // 细微机械板缝与斜边压线
      ctx.strokeStyle = 'rgba(20, 28, 25, 0.44)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(u(-0.32), v(1.54));
      ctx.lineTo(u(-0.94), v(2.30));
      ctx.stroke();

      ctx.strokeStyle = 'rgba(20, 28, 25, 0.28)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(u(+0.26), 0);
      ctx.lineTo(u(+0.26), h);
      ctx.stroke();
    } else if (mode === 'tactical-band') {
      // 深松石绿灰重装底色 + 锐利斜切赭黄警示带 + 前端石墨绿黑包口
      ctx.fillStyle = CARRIER_BIO_COLORS.pineDeepHex;
      ctx.fillRect(0, 0, w, h);

      // 锐利斜切赭黄带（中线精准包裹 z=-0.35 处的黑色 ☣︎ 标识）
      ctx.fillStyle = CARRIER_BIO_COLORS.ochreStripe;
      ctx.beginPath();
      ctx.moveTo(u(-0.82), v(1.54));
      ctx.lineTo(u(-0.26), v(2.30));
      ctx.lineTo(u(+0.20), v(2.30));
      ctx.lineTo(u(-0.36), v(1.54));
      ctx.closePath();
      ctx.fill();

      // 细并行副警示条
      ctx.beginPath();
      ctx.moveTo(u(-0.95), v(1.54));
      ctx.lineTo(u(-0.39), v(2.30));
      ctx.lineTo(u(-0.33), v(2.30));
      ctx.lineTo(u(-0.89), v(1.54));
      ctx.closePath();
      ctx.fill();

      // 前端暗色装甲包口
      ctx.fillStyle = '#252e2b';
      ctx.fillRect(u(+0.46), 0, w - u(+0.46), h);

      ctx.strokeStyle = 'rgba(15, 20, 18, 0.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(u(+0.46), 0);
      ctx.lineTo(u(+0.46), h);
      ctx.stroke();
    }
  });
}

function drawD350Stroke(ctx, x0, y0, scaleX, scaleY, color, lineWidth = 13) {
  ctx.save();
  ctx.translate(x0, y0);
  ctx.scale(scaleX, scaleY);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';
  const glyphs = [
    [[0, 0], [88, 0], [116, 24], [116, 66], [88, 90], [0, 90], [0, 0]],
    [[0, 0], [106, 0], [106, 40], [34, 45], [106, 50], [106, 90], [0, 90]],
    [[108, 0], [2, 0], [2, 42], [96, 42], [110, 54], [110, 80], [96, 90], [0, 90]],
    [[18, 0], [94, 0], [112, 16], [112, 74], [94, 90], [16, 90], [0, 74], [0, 16], [18, 0], [98, 82]],
  ];
  for (const pts of glyphs) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
    ctx.translate(142, 0);
  }
  ctx.restore();
}

function decalMat(name, w, h, draw, roughness = 0.54) {
  const map = paintedTexture(w, h, draw);
  return new T.MeshStandardMaterial({
    name,
    map,
    transparent: true,
    depthWrite: false,
    roughness,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

function setMat(mat, color, roughness, metalness, emissive = 0x000000, emissiveIntensity = 0) {
  mat.color.setHex(color);
  if (roughness !== undefined) mat.roughness = roughness;
  if (metalness !== undefined) mat.metalness = metalness;
  mat.emissive.setHex(emissive);
  mat.emissiveIntensity = emissiveIntensity;
  mat.needsUpdate = true;
}

export function applyThemeToPalette(materials, themeId) {
  const id = resolveThemeId(themeId);
  const C = CARRIER_BIO_COLORS;

  // 默认添加通用扩展材质槽（原版下直接指向现有材质，零视觉变化）
  materials.podShell = materials.mintBody;
  materials.hatchPlate = materials.mintLight;
  materials.hatchSide = materials.mintTrim;
  materials.shinPrimary = materials.mintLight;
  materials.shinStep = materials.mintBody;
  materials.legStrut = materials.mintTrim;
  materials.frontInsert = materials.mintLight;
  materials.podBump = materials.mintBody;
  materials.lampLed = new T.MeshStandardMaterial({
    name: '前鼻冷白主灯',
    color: C.lampWhite,
    roughness: 0.22,
    metalness: 0.05,
    emissive: 0xf4faf4,
    emissiveIntensity: 3.4,
  });
  materials.amberLed = new T.MeshStandardMaterial({
    name: '前鼻琥珀示宽灯',
    color: C.amber,
    roughness: 0.24,
    metalness: 0.08,
    emissive: 0xff5414,
    emissiveIntensity: 2.2,
  });

  if (id === 'original') return;

  const isEscort = id === 'bio-escort-dark' || id === 'bio-escort-bay';
  const isTactical = id === 'bio-tactical-dark';
  const isHazmat = id === 'bio-hazmat-bay';

  // 1. 公共骨架、深暗凹槽、关节、轮胎橡胶与金属件对齐 D350 运输车色系
  setMat(materials.chassisDark, C.frameDark, 0.58, 0.30);
  setMat(materials.cavityDark, C.insetBlack, 0.72, 0.10);
  setMat(materials.jointMetal, 0x3b4240, 0.44, 0.48);
  setMat(materials.pistonMetal, 0x9fa399, 0.30, 0.72);
  setMat(materials.rubberFoot, C.rubber, 0.82, 0.06);
  setMat(materials.antennaRod, 0x1d2321, 0.38, 0.40);
  setMat(materials.antennaTip, C.railPutty, 0.28, 0.60);

  // 2. 鼻头 2×2 格栅与腰线：全部摆脱工业砖橙，改运输车石墨绿黑前脸
  setMat(materials.orange, C.noseBlack, 0.48, 0.22);
  setMat(materials.orangeDeep, C.insetBlack, 0.66, 0.12);
  setMat(materials.orangeAccent, C.amber, 0.28, 0.08, 0xff5414, 1.35);
  setMat(materials.orangeTail, C.ochreBody, 0.46, 0.14);

  // 3. 腿部护盾体系（对齐运输车轮眉与后舱深松石绿灰）
  setMat(materials.armorDark, C.collarDark, 0.54, 0.15);
  setMat(materials.armorFront, C.pineDark, 0.48, 0.13);
  setMat(materials.armorMid, 0x3a433f, 0.50, 0.22);

  // 4. 下腹动力鼓：炭黑主筒 + 运输车轮毂同款赭黄法兰环！
  setMat(materials.drumBody, 0x252b29, 0.60, 0.16);
  setMat(materials.drumCopper, C.ochreBody, 0.45, 0.14);
  setMat(materials.drumRim, 0x38403d, 0.56, 0.18);
  setMat(materials.drumCavity, C.insetBlack, 0.74, 0.08);

  // 5. 导弹载荷：护管浅灰绿弹体 + 石墨黑导引头 + 赭黄/琥珀环
  setMat(materials.missileBody, C.railPutty, 0.40, 0.16);
  setMat(materials.missileNose, C.ochrePanel, 0.34, 0.14);
  setMat(materials.missileFin, C.noseBlack, 0.48, 0.36);

  // 6. 方案差异化主装甲分配
  if (isEscort) {
    // 方案 A / B：中央主舱赭黄 + 翼舱斜切双色（赭黄/深松石）+ 护管浅灰绿翻盖/胫甲/拉板
    setMat(materials.mintBody, C.ochreBody, 0.48, 0.12);
    setMat(materials.mintLight, C.railPutty, 0.44, 0.18);
    setMat(materials.mintTrim, C.railPutty, 0.46, 0.18);
    setMat(materials.seamLine, 0x262e2a, 0.66, 0.08);

    const podMat = new T.MeshStandardMaterial({
      name: '翼舱斜切生化涂装',
      color: 0xffffff,
      map: createPodLiveryMap('escort-diagonal'),
      roughness: 0.47,
      metalness: 0.10,
      bumpMap: materials.mintBody.bumpMap,
      bumpScale: 0.0014,
    });
    materials.podShell = podMat;
    materials.podBump = new T.MeshStandardMaterial({
      name: '翼舱侧面赭黄检修块',
      color: C.ochrePanel,
      roughness: 0.46,
      metalness: 0.12,
    });
    materials.hatchPlate = new T.MeshStandardMaterial({
      name: '顶盖护管灰绿翻盖',
      color: C.railPutty,
      roughness: 0.44,
      metalness: 0.18,
    });
    materials.hatchSide = new T.MeshStandardMaterial({
      name: '翻盖深松石侧壁',
      color: C.pineDark,
      roughness: 0.52,
      metalness: 0.14,
    });
    materials.shinPrimary = materials.mintLight;
    materials.shinStep = new T.MeshStandardMaterial({
      name: '胫甲赭黄上阶梯',
      color: C.ochrePanel,
      roughness: 0.46,
      metalness: 0.12,
    });
    materials.frontInsert = new T.MeshStandardMaterial({
      name: '前腿赭黄嵌片',
      color: C.ochrePanel,
      roughness: 0.45,
      metalness: 0.13,
    });
    materials.legStrut = materials.mintTrim;
  } else if (isTactical) {
    // 方案 C：暗绿重装主调 + 翼舱锐利赭黄斜带 + 赭黄翻盖/胫甲/嵌片
    setMat(materials.mintBody, C.pineDeep, 0.50, 0.16);
    setMat(materials.mintLight, C.ochrePanel, 0.45, 0.13);
    setMat(materials.mintTrim, C.utilityGrey, 0.50, 0.14);
    setMat(materials.seamLine, 0x181f1c, 0.68, 0.10);

    const podMat = new T.MeshStandardMaterial({
      name: '翼舱暗绿斜带涂装',
      color: 0xffffff,
      map: createPodLiveryMap('tactical-band'),
      roughness: 0.48,
      metalness: 0.12,
      bumpMap: materials.mintBody.bumpMap,
      bumpScale: 0.0016,
    });
    materials.podShell = podMat;
    materials.podBump = new T.MeshStandardMaterial({
      name: '翼舱侧面暗松石检修块',
      color: C.pineDeep,
      roughness: 0.50,
      metalness: 0.16,
    });
    materials.hatchPlate = materials.mintLight;
    materials.hatchSide = materials.armorDark;
    materials.shinPrimary = new T.MeshStandardMaterial({
      name: '胫甲赭黄护板',
      color: C.ochreBody,
      roughness: 0.46,
      metalness: 0.12,
    });
    materials.shinStep = new T.MeshStandardMaterial({
      name: '胫甲深绿上阶梯',
      color: C.pineDark,
      roughness: 0.50,
      metalness: 0.14,
    });
    materials.frontInsert = materials.mintLight;
    materials.legStrut = materials.mintTrim;
  } else if (isHazmat) {
    // 方案 D：全甲高可视赭黄勤务型（NX 05 风格）+ 石墨绿黑腿甲 + 护管灰绿拉板
    setMat(materials.mintBody, C.ochreBody, 0.48, 0.12);
    setMat(materials.mintLight, C.ochrePanel, 0.45, 0.13);
    setMat(materials.mintTrim, C.railPutty, 0.44, 0.18);
    setMat(materials.seamLine, 0x3b3118, 0.64, 0.08);
    setMat(materials.armorDark, C.noseBlack, 0.50, 0.22);
    setMat(materials.armorFront, C.collarDark, 0.48, 0.18);

    materials.podShell = materials.mintBody;
    materials.podBump = materials.mintLight;
    materials.hatchPlate = materials.mintLight;
    materials.hatchSide = new T.MeshStandardMaterial({
      name: '翻盖石墨绿黑侧壁',
      color: C.noseBlack,
      roughness: 0.50,
      metalness: 0.20,
    });
    materials.shinPrimary = materials.mintLight;
    materials.shinStep = materials.mintTrim;
    materials.frontInsert = materials.mintTrim;
    materials.legStrut = materials.mintTrim;
  }
}

export function createThemeMarkings(baseMarkings, themeId) {
  const id = resolveThemeId(themeId);
  if (id === 'original') return baseMarkings;

  const C = CARRIER_BIO_COLORS;
  const isEscort = id === 'bio-escort-dark' || id === 'bio-escort-bay';
  const isTactical = id === 'bio-tactical-dark';
  const isHazmat = id === 'bio-hazmat-bay';

  const result = { ...baseMarkings };

  // 1. 翼舱顶面 D350 丝印
  result.podTopD350 = decalMat(
    '翼舱顶面D350丝印',
    768,
    256,
    ctx => {
      const ink = isTactical ? C.ochreInk : C.darkInk;
      drawD350Stroke(ctx, 48, 86, 1.24, 0.80, ink, 14);
    },
    0.56,
  );

  // 2. 翼舱外侧面生化标识组合（宽幅贴花覆盖翼舱中后外侧面）
  if (isEscort) {
    // 方案 A/B：左（后段深松石区）暖米白 D350 / Escort 1 + 检修三圆，右（前中段赭黄区）赭黄圆底 ☣︎
    // 注意：贴花面向外侧时，对 +X 侧（rotY = +PI/2）canvas 左侧是 +Z（前）、右侧是 -Z（后）！
    // 对 -X 侧（rotY = -PI/2）canvas 左侧是 -Z（后）、右侧是 +Z（前）！
    // 因此分别生成左右镜像版本，保证无论哪一侧，生化标都在斜切黄区、白字编号都在深绿后区！
    const drawSide = (ctx, w, h, frontOnLeft) => {
      const bioX = frontOnLeft ? 215 : w - 215;
      const txtX = frontOnLeft ? 575 : 95;

      // 生化隔离标志（赭黄高亮圆底 + 墨黑 ☣︎，稳居前上黄区）
      ctx.fillStyle = '#e5b548';
      ctx.beginPath();
      ctx.arc(bioX, h * 0.46, 104, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(24, 33, 30, 0.22)';
      ctx.lineWidth = 4;
      ctx.stroke();
      drawBiohazard(ctx, bioX, h * 0.47, 176, C.darkInk);

      // 后下深松石区：暖米白 D350 / Escort 1 + 检修三符号（整体微下移贴合 `/` 斜切后下暗三角）
      ctx.fillStyle = ctx.strokeStyle = C.creamInk;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.font = 'bold 98px Arial, sans-serif';
      ctx.fillText('D350', txtX, 186);
      ctx.font = 'bold 68px Arial, sans-serif';
      ctx.fillText('Escort 1', txtX, 266);
      ctx.lineWidth = 6;
      const icons = ['+', '×', 'c'];
      icons.forEach((sym, i) => {
        const cx = txtX + 28 + i * 82;
        const cy = 326;
        ctx.beginPath();
        ctx.arc(cx, cy, 20, 0, Math.PI * 1.85);
        ctx.stroke();
        ctx.font = 'bold 31px Arial, sans-serif';
        ctx.fillText(sym, cx - 9, cy + 11);
      });
    };
    result.podSideLeft = decalMat('近侧翼舱生化标识', 1024, 384, (ctx, w, h) => drawSide(ctx, w, h, true), 0.54);
    result.podSideRight = decalMat('远侧翼舱生化标识', 1024, 384, (ctx, w, h) => drawSide(ctx, w, h, false), 0.54);
  } else if (isTactical) {
    const drawTacticalSide = (ctx, w, h, frontOnLeft) => {
      const bioX = frontOnLeft ? 235 : w - 235;
      const txtX = frontOnLeft ? 565 : 95;

      // 斜切黄带上的纯墨黑 ☣︎（极简凌厉）
      drawBiohazard(ctx, bioX, h * 0.50, 192, C.darkInk);

      // 后段深暗松石区：暖米白 D350 / BIO-SEC 01 + 细赭黄横条
      ctx.fillStyle = C.ochreInk;
      ctx.fillRect(txtX, 74, 280, 10);
      ctx.fillStyle = C.creamInk;
      ctx.font = 'bold 102px Arial, sans-serif';
      ctx.fillText('D350', txtX, 178);
      ctx.font = 'bold 54px Arial, sans-serif';
      ctx.fillStyle = '#c8cfc8';
      ctx.fillText('BIO-SEC 01', txtX, 250);
    };
    result.podSideLeft = decalMat('近侧翼舱战术生化标', 1024, 384, (ctx, w, h) => drawTacticalSide(ctx, w, h, true), 0.54);
    result.podSideRight = decalMat('远侧翼舱战术生化标', 1024, 384, (ctx, w, h) => drawTacticalSide(ctx, w, h, false), 0.54);
  } else if (isHazmat) {
    // 方案 D：复刻运输车前舱 NX 05 折角线框铭牌 + 生化标
    const drawHazmatSide = (ctx, w, h, frontOnLeft) => {
      const frameX = frontOnLeft ? 74 : 410;
      const bioX = frontOnLeft ? 810 : 210;

      // NX 05 折角框线铭牌（严格复刻 carrier/surfaces.js）
      ctx.save();
      ctx.translate(frameX, 58);
      ctx.strokeStyle = ctx.fillStyle = C.nxInk;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(540, 0);
      ctx.lineTo(540, 186);
      ctx.lineTo(436, 252);
      ctx.lineTo(0, 252);
      ctx.closePath();
      ctx.stroke();
      ctx.font = 'bold 118px Arial, sans-serif';
      ctx.fillText('NX 05', 26, 132);
      ctx.font = 'bold 38px Arial, sans-serif';
      ctx.fillText('BIO ESCORT', 30, 186);
      ctx.font = 'bold 40px Arial, sans-serif';
      ctx.fillText('01', 468, 68);
      ctx.restore();

      // 高亮圆底 ☣︎ 生化图标
      ctx.fillStyle = '#e5b548';
      ctx.beginPath();
      ctx.arc(bioX, h * 0.50, 108, 0, Math.PI * 2);
      ctx.fill();
      drawBiohazard(ctx, bioX, h * 0.51, 178, C.darkInk);
    };
    result.podSideLeft = decalMat('近侧翼舱NX05标识', 1024, 384, (ctx, w, h) => drawHazmatSide(ctx, w, h, true), 0.54);
    result.podSideRight = decalMat('远侧翼舱NX05标识', 1024, 384, (ctx, w, h) => drawHazmatSide(ctx, w, h, false), 0.54);
  }

  // 3. 前额精细刻线（按底色深浅调整刻线颜色，方案 C 在暗绿前额上加细赭黄定位角标）
  result.foreheadSeams = decalMat(
    '前额精细装甲刻线',
    768,
    768,
    ctx => {
      const grooveColor = isTactical ? 'rgba(12, 16, 15, 0.96)' : 'rgba(28, 34, 24, 0.88)';
      const drawGroove = pathFn => {
        ctx.save();
        ctx.strokeStyle = grooveColor;
        ctx.lineWidth = 11;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        pathFn();
        ctx.stroke();
        ctx.restore();
      };
      drawGroove(() => { ctx.moveTo(64, 148); ctx.lineTo(704, 148); });
      drawGroove(() => { ctx.moveTo(384, 148); ctx.lineTo(384, 488); });
      drawGroove(() => { ctx.roundRect(96, 446, 264, 250, 38); });
      drawGroove(() => { ctx.roundRect(408, 446, 264, 250, 38); });

      for (const [cx, cy, r] of [[102, 200, 16], [666, 200, 16], [80, 88, 12], [688, 88, 12]]) {
        ctx.fillStyle = isTactical ? '#d5a63e' : 'rgba(28, 34, 24, 0.82)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 前额上部精致小型生化警示条（低调有工业细节）
      if (isTactical) {
        ctx.fillStyle = C.ochreInk;
        ctx.fillRect(284, 58, 200, 26);
        drawBiohazard(ctx, 384, 294, 124, 'rgba(217, 164, 52, 0.92)');
      } else {
        ctx.fillStyle = C.darkInk;
        ctx.fillRect(306, 62, 156, 20);
      }
    },
    0.78,
  );

  // 4. 顶盖翻盖警示贴标（黄黑双段 / 黑黄斜纹）
  result.hatchBadge = decalMat('顶盖生化警示贴标', 256, 128, ctx => {
    ctx.fillStyle = '#d9a434';
    ctx.fillRect(10, 14, 118, 100);
    ctx.fillStyle = '#18211e';
    ctx.fillRect(128, 14, 118, 100);
    drawBiohazard(ctx, 69, 66, 66, '#18211e');
  });

  // 5. 前鼻上方细线赭黄 D350 型号字（直接呼应运输车前脸）
  result.noseD350 = decalMat(
    '前鼻型号D350',
    760,
    155,
    ctx => {
      drawD350Stroke(ctx, 42, 32, 1.18, 0.95, C.ochreInk, 12);
    },
    0.50,
  );

  return result;
}
