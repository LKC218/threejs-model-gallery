import * as T from 'three';

export function paintedTexture(width, height, draw) {
  if (typeof document === 'undefined') {
    const tex = new T.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    tex.needsUpdate = true;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function randomStream(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function microGrainMap() {
  const rand = randomStream(3505);
  const map = paintedTexture(128, 128, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 128 + Math.round((rand() - 0.5) * 38);
      img.data.set([v, v, v, 255], i);
    }
    ctx.putImageData(img, 0, 0);
  });
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.colorSpace = T.NoColorSpace;
  map.repeat.set(8, 8);
  return map;
}

function std(name, color, roughness, metalness = 0.08) {
  return new T.MeshStandardMaterial({ name, color, roughness, metalness });
}

export function createPalette() {
  const grain = microGrainMap();
  const m = {
    // 饱和度与明度校准后的浅薄荷绿灰烤漆（受光不过曝发白，背光显沉稳深绿灰）
    mintBody: std('薄荷绿灰主装甲', 0x90b29a, 0.49, 0.06),
    mintLight: std('浅薄荷绿饰板', 0x9fbca7, 0.46, 0.05),
    mintTrim: std('中绿灰折边件', 0x769480, 0.54, 0.08),
    // 浓郁工业砖橙色鼻头与腰线
    orange: std('工业橙鼻头装甲', 0xeb5619, 0.42, 0.04),
    orangeDeep: new T.MeshStandardMaterial({
      name: '格栅内壁深橙',
      color: 0xdc561e,
      roughness: 0.47,
      metalness: 0.02,
      emissive: 0x381003,
      emissiveIntensity: 0.44,
    }),
    orangeAccent: std('关节橙色限位块', 0xf25e18, 0.34, 0.07),
    orangeTail: std('尾部暗橙饰块', 0x9c3a14, 0.62, 0.04),
    // 深石墨灰腿部大护盾（偏暖微绿调，外正面窄甲板略呈受光灰绿）
    armorDark: std('深石墨灰腿甲', 0x3b3f3c, 0.54, 0.12),
    armorFront: std('灰绿腿甲正面', 0x555d56, 0.50, 0.10),
    armorMid: std('中石墨灰机械臂', 0x525753, 0.48, 0.24),
    // 炭黑骨架、关节、天线盒与凹槽
    chassisDark: std('炭黑底盘骨架', 0x202324, 0.54, 0.34),
    jointMetal: std('加工深灰关节', 0x3a3d3f, 0.44, 0.46),
    pistonMetal: std('哑光钛银活塞钢', 0x9aa4a0, 0.28, 0.72),
    cavityDark: std('深暗凹槽内壁', 0x101314, 0.74, 0.12),
    // 下腹部大动力鼓与暗砖红根部法兰环（收敛过亮，保留温润哑光梯次体积感）
    drumBody: std('动力鼓深棕灰主体', 0x322926, 0.64, 0.08),
    drumCopper: std('动力鼓暗砖红法兰环', 0xb84828, 0.42, 0.12),
    drumRim: std('动力鼓外厚灰环', 0x373b3a, 0.60, 0.10),
    drumCavity: std('动力鼓内凹暗环', 0x17191a, 0.74, 0.06),
    // 天线与金属小件
    antennaRod: std('碳纤鞭状天线', 0x1a1d1f, 0.36, 0.42),
    antennaTip: std('天线银灰球头', 0xc9d2ce, 0.25, 0.70),
    rubberFoot: std('防滑橡胶足爪', 0x151718, 0.78, 0.08),
    seamLine: std('装甲刻线暗缝', 0x3e5246, 0.66, 0.05),
    // 导弹与火控系统材质
    missileBody: std('导弹浅灰白弹体', 0xd4ded8, 0.36, 0.14),
    missileNose: std('导弹橙色导引头', 0xee5518, 0.30, 0.08),
    missileFin: std('导弹深灰折翼', 0x262a2c, 0.48, 0.38),
    lockLed: new T.MeshStandardMaterial({
      name: '火控锁定提示灯',
      color: 0x331208,
      roughness: 0.25,
      metalness: 0.10,
      emissive: 0xff4814,
      emissiveIntensity: 0,
    }),
  };

  for (const key of ['mintBody', 'mintLight', 'orange', 'armorDark', 'armorFront', 'chassisDark', 'drumBody']) {
    m[key].bumpMap = grain;
    m[key].bumpScale = key === 'armorDark' || key === 'armorFront' || key === 'chassisDark' ? 0.0026 : 0.0015;
  }

  return m;
}

// 绘制参考图风格的斜切粗黑几何字体 "D350"（带斜杠的 0，更扁平锐利）
function drawD350Glyphs(ctx, x0, y0, scaleX, scaleY, color) {
  ctx.save();
  ctx.translate(x0, y0);
  ctx.scale(scaleX, scaleY);
  ctx.strokeStyle = color;
  ctx.lineWidth = 13.5;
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

export function createMarkings() {
  const decalMat = (name, w, h, draw, roughness = 0.5) => {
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
  };

  return {
    // 翼舱顶面 D350 丝印（扁平锐利比例）
    podTopD350: decalMat('翼舱顶面D350丝印', 768, 256, ctx => {
      drawD350Glyphs(ctx, 48, 86, 1.24, 0.80, '#17211c');
    }, 0.58),

    // 翼舱外侧面三个圆形标识：双弧信号 + 细锐四向风车准星 + 实心圆镂空四角星
    podSideIcons: decalMat('翼舱侧面三圆标识', 768, 256, ctx => {
      const ink = '#141d19';
      const cy = 128;

      ctx.save();
      ctx.translate(152, cy);
      ctx.strokeStyle = ink;
      ctx.fillStyle = ink;
      ctx.lineWidth = 14.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 5, 66, Math.PI * 0.88, Math.PI * 2.12);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 5, 39, Math.PI * 0.92, Math.PI * 2.08);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 15, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 中间：细锐四向旋叶风车准星
      ctx.save();
      ctx.translate(384, cy);
      ctx.strokeStyle = ink;
      ctx.fillStyle = ink;
      ctx.lineWidth = 12.5;
      ctx.beginPath();
      ctx.arc(0, 0, 67, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 2 + Math.PI / 4);
        ctx.beginPath();
        ctx.moveTo(-4, -15);
        ctx.lineTo(13, -19);
        ctx.lineTo(16, -54);
        ctx.lineTo(-9, -52);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // 右侧：实心圆镂空细锐四角星
      ctx.save();
      ctx.translate(616, cy);
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(0, 0, 68, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? 48 : 13;
        const a = (i * Math.PI) / 4;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }, 0.58),

    // 前额溜背斜面【清晰细腻的圆角凹槽刻线贴图】（深沉哑光刻线，凸显双圆角矩形检修板）
    foreheadSeams: decalMat('前额精细装甲刻线', 768, 768, ctx => {
      const drawGroove = pathFn => {
        ctx.save();
        ctx.strokeStyle = 'rgba(20, 34, 26, 0.96)';
        ctx.lineWidth = 11.5;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        pathFn();
        ctx.stroke();
        ctx.restore();
      };

      // 上方横分缝与中央纵分缝
      drawGroove(() => {
        ctx.moveTo(64, 148);
        ctx.lineTo(704, 148);
      });
      drawGroove(() => {
        ctx.moveTo(384, 148);
        ctx.lineTo(384, 488);
      });
      // 左右并排两个大圆角矩形检修板（紧贴橙色鼻头上方）
      drawGroove(() => {
        ctx.roundRect(96, 446, 264, 250, 38);
      });
      drawGroove(() => {
        ctx.roundRect(408, 446, 264, 250, 38);
      });
      // 上方左右定位小圆凹坑
      for (const [cx, cy, r] of [
        [102, 200, 16],
        [666, 200, 16],
        [80, 88, 12],
        [688, 88, 12],
      ]) {
        ctx.fillStyle = 'rgba(24, 38, 30, 0.85)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }, 0.80),

    // 顶盖翻盖上的橙黑双段小贴标
    hatchBadge: decalMat('顶盖橙黑贴标', 256, 128, ctx => {
      ctx.fillStyle = '#e8581a';
      ctx.fillRect(10, 14, 118, 100);
      ctx.fillStyle = '#181e1c';
      ctx.fillRect(128, 14, 118, 100);
    }),

    // 腿甲下角三道斜向散热槽
    legVents: decalMat('腿甲三道散热槽', 256, 256, ctx => {
      ctx.fillStyle = '#121514';
      ctx.save();
      ctx.translate(128, 128);
      ctx.rotate(-0.18);
      for (const x of [-44, 0, 44]) {
        ctx.beginPath();
        ctx.roundRect(x - 11, -56, 22, 112, 10);
        ctx.fill();
      }
      ctx.restore();
    }),
  };
}

export function addDecal(parent, material, position, width, height, rotation = [0, 0, 0]) {
  const plane = new T.Mesh(new T.PlaneGeometry(width, height), material);
  plane.name = material.name;
  plane.position.set(...position);
  plane.rotation.set(...rotation);
  plane.castShadow = false;
  plane.receiveShadow = true;
  plane.layers.set(1);
  parent.add(plane);
  return plane;
}
