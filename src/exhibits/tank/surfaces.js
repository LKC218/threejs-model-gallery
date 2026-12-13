import * as T from 'three';
import { TANK, PAINT, STAGE } from './specs.js';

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

function makeCanvasTexture(width, height, draw, { srgb = true, anisotropy = 8 } = {}) {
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
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

// 贴图纵轴为环向，自上而下为 后 → 顶 → 前 → 底 → 后（接缝在背面）。
// 返回朝前方（+Z）罐面上高度为 yr·R 的纵坐标：yr = 1 顶、0 前方中线、-1 底。
function ring(yr, H) {
  return H / 2 - Math.asin(yr) * (H / 2) / Math.PI;
}

// 侧板上边缘对应的罐面高度比，深灰带与右封头深灰都以它为界
const SKIRT_YR = (TANK.skirt.top - TANK.centerY) / TANK.radius;

// 筒体涂装：横轴为轴向（-X → +X），纵轴为环向。两轴像素密度不同，
// 文字、十字与图标在 scale(KX/KY, 1) 下按环向像素单位绘制，映射到罐面才是正常比例。
function createShellTexture() {
  const W = 4096, H = 2048;
  const L = TANK.length;
  const circumference = 2 * Math.PI * TANK.radius;
  const KX = W / L, KY = H / circumference;
  const px = x => (x + L / 2) * KX;
  const c = PAINT.colors;
  const [sageBand, ringBand, stripeBand, crossBand] = PAINT.bands;
  const stripeX0 = px(-L / 2 + sageBand.length + ringBand.length);
  const stripeX1 = stripeX0 + stripeBand.length * KX;
  const crossX1 = stripeX1 + crossBand.length * KX;

  return makeCanvasTexture(W, H, ctx => {
    // 五段分带底色
    let x0 = -L / 2;
    for (const band of PAINT.bands) {
      ctx.fillStyle = band.key === 'orange' ? c.orange : c.sage;
      ctx.fillRect(px(x0), 0, band.length * KX + 1, H);
      x0 += band.length;
    }

    // 黑斜纹：从罐底绕到罐顶（半圈）轴向偏移 -slant，"/" 方向；整圈偏移为两倍
    const period = (PAINT.stripe.width + PAINT.stripe.gap) * KX;
    const width = PAINT.stripe.width * KX;
    const slant = PAINT.stripe.slant * KX * 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(stripeX0, 0, stripeX1 - stripeX0, H);
    ctx.clip();
    ctx.fillStyle = c.ink;
    for (let i = -3; i < 10; i++) {
      const base = stripeX0 + i * period + period * 0.5;
      ctx.beginPath();
      ctx.moveTo(base, H);
      ctx.lineTo(base + width, H);
      ctx.lineTo(base + width - slant, 0);
      ctx.lineTo(base - slant, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 十字纹：固定种子的抖动网格，覆盖整个环向
    const rand = mulberry32(75000);
    const cross = PAINT.cross;
    ctx.save();
    ctx.beginPath();
    ctx.rect(stripeX1, 0, crossX1 - stripeX1, H);
    ctx.clip();
    ctx.strokeStyle = c.ink;
    ctx.lineCap = 'butt';
    const rows = Math.ceil(crossBand.length / cross.stepX) + 1;
    const cols = Math.ceil(circumference / cross.stepY) + 1;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const cx = stripeX1 + (i + 0.5) * cross.stepX * KX + (rand() - 0.5) * 2 * cross.jitter * KX;
        const cy = j * cross.stepY * KY + (rand() - 0.5) * 2 * cross.jitter * KY;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(KX / KY, 1);
        const half = cross.size * KY / 2;
        ctx.lineWidth = cross.stroke * KY;
        ctx.beginPath();
        ctx.moveTo(-half, 0); ctx.lineTo(half, 0);
        ctx.moveTo(0, -half); ctx.lineTo(0, half);
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();

    // 下部深灰带：侧板左端以东的筒体下部，以罐底（0.75H）为中心对称连成一圈
    const darkTop = ring(SKIRT_YR, H);
    const darkHeight = 2 * (H * 0.75 - darkTop);
    const skirtX = px(TANK.skirt.x0);
    ctx.fillStyle = c.charcoal;
    ctx.fillRect(skirtX, darkTop, W - skirtX, darkHeight);

    // 纵焊缝与分带环焊缝
    ctx.strokeStyle = 'rgba(60, 70, 62, 0.3)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, ring(0.82, H));
    ctx.lineTo(skirtX, ring(0.82, H));
    ctx.stroke();
    ctx.strokeStyle = 'rgba(60, 70, 62, 0.22)';
    for (const bx of [px(-L / 2 + sageBand.length), stripeX0, crossX1]) {
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx, H);
      ctx.stroke();
    }

    // 标识：文字、图标、小斜纹、铆钉与浮雕折线，位于橙右段朝前上方
    const inkLabel = '#1f1f1f';
    const labelX = px(PAINT.label.fromX);
    const unit = KY;
    const inUnits = (x, y, draw) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(KX / KY, 1);
      draw();
      ctx.restore();
    };

    ctx.fillStyle = inkLabel;
    inUnits(labelX, ring(0.29, H), () => {
      ctx.font = `700 ${Math.round(PAINT.label.height * unit)}px Arial, "Helvetica Neue", sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(PAINT.label.rows[0], 0, 0);
      ctx.fillText(PAINT.label.rows[1], 0, PAINT.label.height * unit * 1.15);
    });

    const iconSize = 0.19 * unit;
    const iconGap = 0.23 * unit;
    ctx.strokeStyle = inkLabel;
    inUnits(labelX, ring(-0.02, H), () => {
      ctx.lineWidth = 0.014 * unit;
      ctx.lineJoin = 'miter';
      ['scan', 'branch', 'layers', 'face'].forEach((kind, i) => {
        const ox = i * iconGap;
        ctx.strokeRect(ox, -iconSize / 2, iconSize, iconSize);
        const mx = ox + iconSize / 2, r = iconSize * 0.26;
        ctx.beginPath();
        if (kind === 'scan') {
          ctx.setLineDash([iconSize * 0.12, iconSize * 0.08]);
          ctx.strokeRect(ox + iconSize * 0.22, -iconSize * 0.28, iconSize * 0.56, iconSize * 0.56);
          ctx.setLineDash([]);
          ctx.moveTo(mx + r * 0.35, 0);
          ctx.arc(mx, 0, r * 0.35, 0, Math.PI * 2);
        } else if (kind === 'branch') {
          ctx.moveTo(ox + iconSize * 0.2, 0);
          ctx.lineTo(ox + iconSize * 0.8, 0);
          ctx.moveTo(mx, 0);
          ctx.lineTo(ox + iconSize * 0.68, -iconSize * 0.28);
          ctx.moveTo(mx, 0);
          ctx.lineTo(ox + iconSize * 0.68, iconSize * 0.28);
          ctx.moveTo(ox + iconSize * 0.6, -iconSize * 0.28);
          ctx.lineTo(ox + iconSize * 0.72, -iconSize * 0.28);
          ctx.moveTo(ox + iconSize * 0.6, iconSize * 0.28);
          ctx.lineTo(ox + iconSize * 0.72, iconSize * 0.28);
        } else if (kind === 'layers') {
          for (let k = -1; k <= 1; k++) {
            ctx.moveTo(mx - r, k * r * 0.7);
            ctx.lineTo(mx, k * r * 0.7 - r * 0.45);
            ctx.lineTo(mx + r, k * r * 0.7);
          }
        } else {
          ctx.arc(mx, 0, r, 0, Math.PI * 2);
          ctx.arc(mx, r * 0.12, r * 0.5, 0.3, Math.PI - 0.3);
        }
        ctx.stroke();
        if (kind === 'face') {
          ctx.beginPath();
          ctx.arc(mx - r * 0.38, -r * 0.25, r * 0.11, 0, Math.PI * 2);
          ctx.arc(mx + r * 0.38, -r * 0.25, r * 0.11, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    });

    const stripY = ring(-0.18, H);
    ctx.save();
    ctx.beginPath();
    ctx.rect(labelX, stripY - 0.035 * unit, 0.82 * KX, 0.07 * unit);
    ctx.clip();
    ctx.fillStyle = c.ink;
    for (let x = labelX - 0.06 * unit; x < labelX + 0.82 * KX + 0.06 * unit; x += 0.07 * unit) {
      ctx.beginPath();
      ctx.moveTo(x, stripY + 0.035 * unit);
      ctx.lineTo(x + 0.035 * unit, stripY + 0.035 * unit);
      ctx.lineTo(x + 0.035 * unit + 0.07 * unit, stripY - 0.035 * unit);
      ctx.lineTo(x + 0.07 * unit, stripY - 0.035 * unit);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.fillStyle = '#d9551f';
    for (let i = 0; i < 10; i++) {
      inUnits(px(3.15), ring(0.24 - i * 0.067, H), () => {
        ctx.beginPath();
        ctx.arc(0, 0, 0.018 * unit, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.strokeStyle = '#d9551f';
    ctx.lineJoin = 'round';
    inUnits(px(3.25), ring(0.36, H), () => {
      ctx.lineWidth = 0.045 * unit;
      ctx.beginPath();
      ctx.moveTo(0, 0.2 * unit);
      ctx.lineTo(0.2 * unit, 0.2 * unit);
      ctx.lineTo(0.2 * unit, 0.02 * unit);
      ctx.lineTo(0.36 * unit, 0.02 * unit);
      ctx.stroke();
    });
  });
}

// 封头贴图：横轴为径向（中心 → 边缘），纵轴为环向，与筒体同约定
function createHeadTexture(side) {
  const W = 1024, H = 2048;
  const c = PAINT.colors;
  return makeCanvasTexture(W, H, ctx => {
    ctx.fillStyle = side === 'left' ? c.sage : c.orange;
    ctx.fillRect(0, 0, W, H);
    if (side === 'right') {
      const top = ring(SKIRT_YR, H);
      ctx.fillStyle = c.charcoal;
      ctx.fillRect(0, top, W, 2 * (H * 0.75 - top));
      return;
    }
    const bossR = TANK.headBoss.radius / TANK.radius * W;
    ctx.strokeStyle = 'rgba(60, 70, 62, 0.6)';
    ctx.lineWidth = 3;
    for (let k = 0; k < TANK.headSegments; k++) {
      const y = Math.round(k / TANK.headSegments * H) + 0.5;
      ctx.beginPath();
      ctx.moveTo(bossR, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(bossR, 0);
    ctx.lineTo(bossR, H);
    ctx.stroke();
    ctx.fillStyle = 'rgba(60, 70, 62, 0.18)';
    ctx.fillRect(W - W * 0.045, 0, W * 0.045, H);
  });
}

// 背景墙：深灰面板与分缝线，面板尺寸按米换算为像素
function createWallTexture() {
  const W = 2048, H = 1024;
  const { width, height, panelX, panelY } = STAGE.wall;
  const c = PAINT.colors;
  return makeCanvasTexture(W, H, ctx => {
    ctx.fillStyle = c.wall;
    ctx.fillRect(0, 0, W, H);
    const sx = panelX / width * W, sy = panelY / height * H;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
    for (let x = 0; x <= W; x += sx) {
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); ctx.stroke();
    }
    for (let y = 0; y <= H; y += sy) {
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.stroke();
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    for (let x = 0; x <= W; x += sx) {
      ctx.beginPath(); ctx.moveTo(x + 3.5, 0); ctx.lineTo(x + 3.5, H); ctx.stroke();
    }
  });
}

export function createTankMaterials() {
  const c = PAINT.colors;
  const paint = (name, map) => new T.MeshPhysicalMaterial({
    name, map, roughness: 0.5, metalness: 0.02, clearcoat: 0.06, clearcoatRoughness: 0.6,
  });

  return {
    shell: paint('罐体漆面', createShellTexture()),
    headLeft: paint('左封头漆面', createHeadTexture('left')),
    headRight: paint('右封头漆面', createHeadTexture('right')),
    weld: new T.MeshStandardMaterial({ name: '环焊缝', color: new T.Color('#8f9a8c'), roughness: 0.5, metalness: 0.3 }),
    skirt: new T.MeshStandardMaterial({ name: '鞍座侧板', color: new T.Color('#45484a'), roughness: 0.62, metalness: 0.08 }),
    cradle: new T.MeshStandardMaterial({ name: '弧形托板', color: new T.Color('#2e3333'), roughness: 0.66, metalness: 0.1 }),
    rod: new T.MeshStandardMaterial({ name: '支腿活塞杆', color: new T.Color('#cdd6cb'), roughness: 0.26, metalness: 0.6 }),
    barrel: new T.MeshStandardMaterial({ name: '支腿筒体', color: new T.Color(c.charcoal), roughness: 0.5, metalness: 0.2 }),
    rail: new T.MeshStandardMaterial({ name: '护栏与桁架', color: new T.Color('#bfc9ba'), roughness: 0.5, metalness: 0.04 }),
    wheel: new T.MeshStandardMaterial({ name: '手轮阀', color: new T.Color(c.wheel), roughness: 0.42, metalness: 0.42 }),
    panel: new T.MeshStandardMaterial({ name: '控制面板', color: new T.Color('#161618'), roughness: 0.36, metalness: 0.12 }),
    lamp: new T.MeshStandardMaterial({ name: '指示灯', color: new T.Color('#ff8a1e'), emissive: new T.Color('#ff8a1e'), emissiveIntensity: 2.6 }),
    cable: new T.MeshStandardMaterial({ name: '电缆', color: new T.Color('#1a1a1c'), roughness: 0.72, metalness: 0.0 }),
    plug: new T.MeshStandardMaterial({ name: '插头', color: new T.Color(c.orange), roughness: 0.4, metalness: 0.02 }),
    platform: new T.MeshStandardMaterial({ name: '平台', color: new T.Color(c.deck), roughness: 0.7, metalness: 0.04 }),
    platformRail: new T.MeshStandardMaterial({ name: '平台栏杆', color: new T.Color('#3f4045'), roughness: 0.42, metalness: 0.32 }),
    ground: new T.MeshStandardMaterial({ name: '地面', color: new T.Color('#3a3839'), roughness: 0.88, metalness: 0.0 }),
    wall: new T.MeshStandardMaterial({ name: '背景墙', map: createWallTexture(), roughness: 0.86, metalness: 0.0 }),
  };
}
