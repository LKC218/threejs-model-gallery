import * as T from 'three';
import { PALETTE } from './specs.js';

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

function makeCanvasTexture(width, height, draw, { srgb = true, repeat = false, anisotropy = 8 } = {}) {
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
  tex.wrapS = repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping;
  tex.wrapT = repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createMicroGrainBump() {
  return makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      const rand = mulberry32(202612);
      const img = ctx.createImageData(w, h);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = 124 + Math.round((rand() - 0.5) * 14);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    },
    { srgb: false, repeat: true, anisotropy: 4 },
  );
}

function createSatinRoughnessMap() {
  return makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      const rand = mulberry32(88421);
      ctx.fillStyle = '#9a9a9a';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const r = 14 + rand() * 44;
        const lum = Math.round(146 + (rand() - 0.5) * 24);
        const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, `rgba(${lum},${lum},${lum},0.16)`);
        grad.addColorStop(1, `rgba(${lum},${lum},${lum},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { srgb: false, repeat: true, anisotropy: 4 },
  );
}

function createAnodizedLimeTexture() {
  return makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      const lenGrad = ctx.createLinearGradient(0, 0, 0, h);
      lenGrad.addColorStop(0.0, '#4a6409');
      lenGrad.addColorStop(0.32, '#7da114');
      lenGrad.addColorStop(0.62, '#62820e');
      lenGrad.addColorStop(1.0, '#3a4e07');
      ctx.fillStyle = lenGrad;
      ctx.fillRect(0, 0, w, h);

      const hGrad = ctx.createLinearGradient(0, 0, w, 0);
      hGrad.addColorStop(0.0, 'rgba(12, 18, 4, 0.22)');
      hGrad.addColorStop(0.5, 'rgba(220, 250, 75, 0.10)');
      hGrad.addColorStop(1.0, 'rgba(225, 252, 80, 0.20)');
      ctx.fillStyle = hGrad;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(10, 14, 4, 0.45)';
      ctx.fillRect(0, h * 0.54, w, 2.5);
    },
    { srgb: true },
  );
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawHexagon(ctx, cx, cy, r, lineWidth) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

// 前端黑晶 OLED 显示屏（支持静姿 100% 原图复现 + 行进/锚定/电容过载/EMP脉冲/冷却实时动态绘制！）
function createFrontScreenTextures() {
  const fullW = 1280;
  const fullH = 1050;

  const drawUI = (ctx, isEmissive, state = { mode: 'static' }) => {
    const w = 1024;
    const h = 840;
    const mode = state.mode || 'static';
    const progress = state.progress ?? 1;
    const rotorAngle = state.rotorAngle ?? 0;
    const chargeLevel = state.chargeLevel ?? 0;
    const glitch = state.glitch ?? 0;
    const time = state.time ?? 0;

    ctx.save();
    ctx.scale(fullW / w, fullH / h);

    ctx.fillStyle = isEmissive ? '#000000' : PALETTE.screenBlack;
    ctx.fillRect(0, 0, w, h);

    if (!isEmissive) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0.0, '#101310');
      g.addColorStop(0.48, '#080a08');
      g.addColorStop(1.0, '#0c0f0b');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // 过载/爆发时在黑屏中央叠加柔和径向能量底光（静姿/待机保持纯粹黑晶深黑！）
    if (chargeLevel > 0.01 || glitch > 0.01) {
      const glowAlpha = isEmissive
        ? Math.min(0.65, chargeLevel * 0.24 + glitch * 0.55)
        : Math.min(0.45, chargeLevel * 0.16 + glitch * 0.40);
      const rad = ctx.createRadialGradient(w * 0.5, h * 0.47, 18, w * 0.5, h * 0.47, 370);
      rad.addColorStop(0, glitch > 0.15 ? `rgba(248,255,210,${glowAlpha})` : `rgba(216,248,28,${glowAlpha})`);
      rad.addColorStop(0.55, `rgba(216,248,28,${glowAlpha * 0.28})`);
      rad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, w, h);
    }

    const boost = mode === 'charge' || mode === 'emp';
    const lime = isEmissive ? (boost ? '#e2ff2e' : '#c4e014') : '#d8f618';
    const limeRing = isEmissive ? (boost ? '#ecff58' : '#d0ee18') : '#dcf81c';
    const limeDim = isEmissive ? '#7c9412' : '#9ab316';
    const orange = isEmissive ? (boost ? '#ff7d24' : '#df5a12') : '#ef6216';
    const white = isEmissive ? (boost ? '#f2fae8' : '#c8d4c0') : '#e6eee0';
    const cutout = isEmissive ? '#000000' : '#10130a';

    // 1. 左上角青柠圆角徽章（过载或退缆时切换警示色闪烁）
    const px = 112, py = 74, pw = 174, ph = 52;
    const badgeWarn = (mode === 'charge' && chargeLevel > 0.72 && Math.sin(time * 28) > 0) || mode === 'unlatch';
    roundRectPath(ctx, px, py, pw, ph, 9);
    ctx.fillStyle = badgeWarn ? orange : lime;
    ctx.fill();

    ctx.fillStyle = cutout;
    const fx = px + 56, fy = py + ph / 2;
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2 + rotorAngle * 0.5;
      ctx.save();
      ctx.translate(fx + Math.cos(a) * 7.2, fy + Math.sin(a) * 7.2);
      ctx.rotate(a);
      ctx.fillRect(-5.6, -3.8, 11.2, 7.6);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(fx, fy, 3.0, 0, Math.PI * 2);
    ctx.fillStyle = badgeWarn ? orange : lime;
    ctx.fill();

    const ax = px + 118, ay = py + ph / 2;
    ctx.strokeStyle = cutout;
    ctx.lineWidth = 6.8;
    ctx.lineCap = 'square';
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(ax + 12, ay - 12);
    ctx.lineTo(ax - 10, ay + 10);
    ctx.moveTo(ax - 10, ay - 6);
    ctx.lineTo(ax - 10, ay + 10);
    ctx.lineTo(ax + 6, ay + 10);
    ctx.stroke();

    ctx.fillStyle = white;
    ctx.font = '700 21px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(mode === 'charge' || mode === 'emp' ? 'E M P // A R M' : 'X 1 C R H G', px + pw / 2, py + ph + 36);
    ctx.fillStyle = limeDim;
    ctx.fillRect(px + 12, py + ph + 26, 5, 5);
    ctx.fillRect(px + pw - 17, py + ph + 26, 5, 5);
    ctx.fillRect(px + 28, py + ph + 46, 16, 3);
    ctx.fillRect(px + pw - 44, py + ph + 46, 16, 3);
    ctx.fillStyle = isEmissive ? '#445034' : '#5d6949';
    ctx.fillRect(px + 48, py + ph + 52, pw - 96, 2);

    // 2. 右上角精致双环圆形指示器（动画中带外环充能弧与脉冲呼吸）
    const rx = 838, ry = 130;
    const ringPulse = mode === 'static' ? 0 : Math.sin(time * (mode === 'charge' ? 18 : 3.2)) * 2.4;
    ctx.beginPath();
    ctx.arc(rx, ry, 51 + ringPulse, 0, Math.PI * 2);
    ctx.strokeStyle = mode === 'charge' ? orange : isEmissive ? '#4e6010' : '#657816';
    ctx.lineWidth = mode === 'charge' ? 4 : 2.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(rx, ry, 40, 0, Math.PI * 2);
    ctx.fillStyle = mode === 'emp' ? '#364408' : isEmissive ? '#141a03' : '#1b2109';
    ctx.fill();
    ctx.strokeStyle = limeRing;
    ctx.lineWidth = 8.5;
    ctx.stroke();

    if (mode !== 'static' && mode !== 'idle') {
      ctx.beginPath();
      ctx.arc(rx, ry, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.08, progress));
      ctx.strokeStyle = mode === 'charge' ? white : limeRing;
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // === 中央战术遥测可视化区域（仅在行进/锚定/充能/EMP 阶段浮现，静姿与待机保持纯粹留白！） ===
    if (mode === 'walk' || mode === 'unlatch') {
      const cyMid = 408;
      ctx.strokeStyle = limeDim;
      ctx.lineWidth = 2;
      ctx.strokeRect(236, cyMid - 42, 552, 84);
      ctx.fillStyle = lime;
      ctx.font = '700 26px "Barlow Condensed", "Arial Narrow", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        mode === 'unlatch' ? 'DOCK UNLATCHING // CABLE RELEASE' : 'AUTONOMIC TRANSIT // TARGET ACQUIRED',
        w * 0.5,
        cyMid - 6,
      );
      // 距离标尺推进条
      const barW = 460;
      const bxMid = (w - barW) * 0.5;
      ctx.fillStyle = '#333d24';
      ctx.fillRect(bxMid, cyMid + 14, barW, 8);
      ctx.fillStyle = mode === 'unlatch' ? orange : limeRing;
      ctx.fillRect(bxMid, cyMid + 14, barW * T.MathUtils.clamp(progress, 0, 1), 8);
    } else if (mode === 'anchor') {
      const cyMid = 408;
      const spread = 140 - progress * 48;
      ctx.strokeStyle = limeRing;
      ctx.lineWidth = 5;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const cxB = w * 0.5 + sx * spread;
          const cyB = cyMid + sy * (spread * 0.52);
          ctx.beginPath();
          ctx.moveTo(cxB - sx * 24, cyB);
          ctx.lineTo(cxB, cyB);
          ctx.lineTo(cxB, cyB - sy * 24);
          ctx.stroke();
        }
      }
      ctx.fillStyle = white;
      ctx.font = '700 32px "Barlow Condensed", "Arial Narrow", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ANCHOR LOCKED // STANCE LOW', w * 0.5, cyMid + 10);
    } else if (mode === 'charge' || mode === 'emp') {
      const cyMid = 396;
      const lvl = mode === 'emp' ? 1 : chargeLevel;
      // 同心电容蓄能环 + 高频电磁示波器波形
      for (let k = 0; k < 3; k++) {
        const rr = 58 + k * 46 - ((time * 120 + k * 42) % 90) * 0.45;
        if (rr > 18) {
          ctx.beginPath();
          ctx.arc(w * 0.5, cyMid, rr, 0, Math.PI * 2);
          ctx.strokeStyle = k === 0 ? white : k === 1 ? limeRing : orange;
          ctx.lineWidth = k === 0 ? 4.5 : 2.5;
          ctx.stroke();
        }
      }

      // 横向高压示波器曲线
      ctx.beginPath();
      const waveW = 590;
      const wx0 = (w - waveW) * 0.5;
      const amp = 14 + lvl * 58 + glitch * 45;
      for (let i = 0; i <= 64; i++) {
        const u = i / 64;
        const env = Math.sin(u * Math.PI);
        const yOff =
          Math.sin(u * 26 + time * 38) * amp * env * 0.65 +
          Math.sin(u * 62 - time * 55) * amp * env * 0.35;
        const x = wx0 + u * waveW;
        const y = cyMid + yOff;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = glitch > 0.2 ? '#ffffff' : limeRing;
      ctx.lineWidth = 4.2;
      ctx.stroke();

      ctx.fillStyle = glitch > 0.2 ? '#ffffff' : orange;
      ctx.font = '700 34px "Barlow Condensed", "Arial Narrow", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        mode === 'emp' ? 'EMP PULSE DISCHARGE' : `CAPACITOR OVERCHARGE ${Math.round(100 + lvl * 80)}%`,
        w * 0.5,
        cyMid - 122,
      );
    } else if (mode === 'cooldown') {
      const cyMid = 408;
      ctx.strokeStyle = limeDim;
      ctx.lineWidth = 2;
      ctx.strokeRect(276, cyMid - 34, 472, 68);
      ctx.fillStyle = lime;
      ctx.font = '700 28px "Barlow Condensed", "Arial Narrow", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DISCHARGE COMPLETE // COOLDOWN', w * 0.5, cyMid + 9);
    }

    // 3. 左下角四叶几何叶轮图标（支持按秒旋转！）
    const cx = 160, cy = 702;
    ctx.fillStyle = mode === 'emp' ? white : lime;
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2 + rotorAngle;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(10, -7.5);
      ctx.lineTo(41, -23);
      ctx.quadraticCurveTo(54, -11, 54, 0);
      ctx.quadraticCurveTo(54, 11, 41, 23);
      ctx.lineTo(10, 7.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 4. 左下角百分比 / 状态文案 / 进度条
    const bx = 236;
    ctx.textAlign = 'left';
    let pctText = '100%';
    let subText = 'CHARGING COMPLETE';
    let barFill = 1.0;
    if (mode === 'unlatch') {
      pctText = '100%';
      subText = 'RELEASING DOCK CABLES';
    } else if (mode === 'walk') {
      pctText = `${Math.round(progress * 100)}%`;
      subText = 'TRANSIT TO TARGET';
      barFill = progress;
    } else if (mode === 'anchor') {
      pctText = 'LOCK';
      subText = 'STANCE ANCHORING';
      barFill = progress;
    } else if (mode === 'charge') {
      pctText = `${Math.round(100 + chargeLevel * 80)}%`;
      subText = 'EMP CAPACITOR CHARGING';
      barFill = 1.0;
    } else if (mode === 'emp') {
      pctText = 'MAX!';
      subText = 'ELECTROMAGNETIC PULSE';
      barFill = 1.0;
    } else if (mode === 'cooldown') {
      pctText = `${Math.round(28 + progress * 72)}%`;
      subText = 'THERMAL RECOVERY';
      barFill = 0.28 + progress * 0.72;
    }

    ctx.fillStyle = mode === 'charge' && chargeLevel > 0.75 ? orange : limeRing;
    ctx.font = '700 29px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.fillText(pctText, bx, 680);

    ctx.fillStyle = isEmissive ? '#4a553a' : '#626f50';
    ctx.fillRect(bx, 690, 224, 2.2);

    ctx.fillStyle = white;
    ctx.font = '600 13px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.fillText(subText, bx, 709);

    ctx.fillStyle = isEmissive ? '#404b30' : '#536040';
    ctx.fillRect(bx, 717, 224, 2.2);

    ctx.fillStyle = mode === 'charge' && chargeLevel > 0.7 ? orange : limeRing;
    ctx.fillRect(bx, 730, 224 * T.MathUtils.clamp(barFill, 0, 1), 9);

    // 待机呼吸模式下的微光扫描高亮条
    if (mode === 'idle') {
      const scanX = bx + ((time * 110) % 210);
      ctx.fillStyle = white;
      ctx.fillRect(scanX, 730, 18, 9);
    }

    ctx.fillStyle = isEmissive ? '#5a683a' : '#798952';
    ctx.fillRect(bx, 744, 224, 2.2);
    for (let i = 0; i <= 8; i++) {
      ctx.fillRect(bx + i * (222 / 8), 746, 2, 5);
    }

    // 5. 右下角三个状态图标
    const iy = 720;
    const ox = 640;
    roundRectPath(ctx, ox - 23, iy - 23, 46, 46, 11);
    ctx.fillStyle = orange;
    ctx.fill();
    ctx.fillStyle = cutout;
    ctx.fillRect(ox - 2.8, iy - 24, 5.6, 48);
    ctx.fillRect(ox - 24, iy - 2.8, 48, 5.6);

    const dx = 724;
    ctx.fillStyle = mode === 'charge' && Math.sin(time * 22) > 0 ? white : lime;
    const dOffs = [[0, -15.5], [15.5, 0], [0, 15.5], [-15.5, 0]];
    for (const [ox2, oy2] of dOffs) {
      ctx.save();
      ctx.translate(dx + ox2, iy + oy2);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-7.2, -7.2, 14.4, 14.4);
      ctx.restore();
    }

    const vx = 812;
    const cell = 11.2;
    const pixels = [
      [-1.5, -1.5], [1.5, -1.5],
      [-2.0, -0.5], [-1.0, -0.5], [1.0, -0.5], [2.0, -0.5],
      [-1.5, 0.5], [0.0, 0.5], [1.5, 0.5],
      [-0.5, 1.5], [0.5, 1.5],
      [0.0, 2.3],
    ];
    ctx.fillStyle = mode === 'emp' ? white : lime;
    for (const [gx, gy] of pixels) {
      ctx.fillRect(vx + gx * cell - cell * 0.44, iy - 4 + gy * cell - cell * 0.44, cell * 0.88, cell * 0.88);
    }

    // EMP 爆发瞬间的高频横向扫描干扰条（EMI Glitch Flash）
    if (glitch > 0.05) {
      const rand = mulberry32(Math.floor(time * 90) + 77);
      for (let s = 0; s < 14; s++) {
        const sy = rand() * h;
        const sh = 4 + rand() * 18;
        ctx.fillStyle = rand() > 0.45
          ? `rgba(244, 255, 200, ${glitch * 0.55})`
          : `rgba(220, 251, 26, ${glitch * 0.42})`;
        ctx.fillRect(0, sy, w, sh);
      }
    }

    ctx.restore();
  };

  if (typeof document === 'undefined') {
    const dummy = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    dummy.needsUpdate = true;
    return { map: dummy, emissiveMap: dummy, renderScreen() {} };
  }

  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = fullW;
  mapCanvas.height = fullH;
  const mapCtx = mapCanvas.getContext('2d');

  const emCanvas = document.createElement('canvas');
  emCanvas.width = fullW;
  emCanvas.height = fullH;
  const emCtx = emCanvas.getContext('2d');

  drawUI(mapCtx, false, { mode: 'static' });
  drawUI(emCtx, true, { mode: 'static' });

  const map = new T.CanvasTexture(mapCanvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;

  const emissiveMap = new T.CanvasTexture(emCanvas);
  emissiveMap.colorSpace = T.SRGBColorSpace;
  emissiveMap.anisotropy = 8;
  emissiveMap.needsUpdate = true;

  let lastKey = 'static';
  function renderScreen(state) {
    const mode = state?.mode || 'static';
    const qTime = Math.round((state?.time ?? 0) * 30);
    const qProg = Math.round((state?.progress ?? 1) * 100);
    const qCharge = Math.round((state?.chargeLevel ?? 0) * 100);
    const qGlitch = Math.round((state?.glitch ?? 0) * 40);
    const key = mode === 'static' ? 'static' : `${mode}:${qTime}:${qProg}:${qCharge}:${qGlitch}`;
    if (key === lastKey) return;
    lastKey = key;
    drawUI(mapCtx, false, state);
    drawUI(emCtx, true, state);
    map.needsUpdate = true;
    emissiveMap.needsUpdate = true;
  }

  return { map, emissiveMap, renderScreen };
}

function createSideGraphicsTexture(mirror = false) {
  return makeCanvasTexture(
    2048,
    1024,
    (ctx, W, H) => {
      ctx.fillStyle = PALETTE.hullMint;
      ctx.fillRect(0, 0, W, H);

      const panelGrad = ctx.createLinearGradient(0, 0, 0, H);
      panelGrad.addColorStop(0.0, 'rgba(246, 252, 240, 0.08)');
      panelGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.0)');
      panelGrad.addColorStop(1.0, 'rgba(22, 30, 18, 0.06)');
      ctx.fillStyle = panelGrad;
      ctx.fillRect(0, 0, W, H);

      const ink = '#222720';
      const inkSoft = '#3b4338';
      const seamHair = 'rgba(42, 50, 38, 0.34)';
      const seamHi = 'rgba(248, 253, 244, 0.32)';
      const placeX = (x, width) => (mirror ? W - x - width : x);

      ctx.save();
      ctx.lineWidth = 2.4;
      const seamX1 = placeX(W * 0.72, 0);
      ctx.strokeStyle = seamHair;
      ctx.beginPath();
      ctx.moveTo(seamX1, 0);
      ctx.lineTo(seamX1, H * 0.25);
      ctx.lineTo(placeX(W * 0.69, 0), H * 0.31);
      ctx.lineTo(placeX(W * 0.69, 0), H * 0.73);
      ctx.stroke();

      ctx.strokeStyle = seamHi;
      ctx.beginPath();
      ctx.moveTo(seamX1 + (mirror ? -2.5 : 2.5), 0);
      ctx.lineTo(seamX1 + (mirror ? -2.5 : 2.5), H * 0.25);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.fillStyle = ink;
      const topY = H * 0.115;
      const botY = H * 0.340;
      const chH = botY - topY;
      const stroke = 46;
      const tw = 225, rw = 225, aw = 248, gap = 22;
      const totalWordW = tw + gap + rw + gap + aw;
      const tx = placeX(W * 0.135, totalWordW);

      ctx.fillRect(tx, topY, tw, stroke);
      ctx.fillRect(tx + (tw - stroke) / 2, topY + stroke - 2, stroke, chH - stroke + 2);

      const rx = tx + tw + gap;
      ctx.fillRect(rx, topY, stroke, chH);
      ctx.beginPath();
      ctx.moveTo(rx + stroke + 16, topY);
      ctx.lineTo(rx + rw - 42, topY);
      ctx.lineTo(rx + rw, topY + 38);
      ctx.lineTo(rx + rw, topY + chH * 0.46);
      ctx.lineTo(rx + rw - 38, topY + chH * 0.58);
      ctx.lineTo(rx + stroke + 62, topY + chH * 0.58);
      ctx.lineTo(rx + rw + 8, botY);
      ctx.lineTo(rx + rw - 52, botY);
      ctx.lineTo(rx + stroke + 16, topY + chH * 0.53);
      ctx.lineTo(rx + stroke + 16, topY + chH * 0.39);
      ctx.lineTo(rx + rw - 46, topY + chH * 0.39);
      ctx.lineTo(rx + rw - 44, topY + 46);
      ctx.lineTo(rx + rw - 58, topY + stroke);
      ctx.lineTo(rx + stroke + 16, topY + stroke);
      ctx.closePath();
      ctx.fill();

      const ax = rx + rw + gap;
      ctx.beginPath();
      ctx.moveTo(ax + aw * 0.36, topY);
      ctx.lineTo(ax + aw * 0.64, topY);
      ctx.lineTo(ax + aw, botY);
      ctx.lineTo(ax + aw - 52, botY);
      ctx.lineTo(ax + aw * 0.78, topY + chH * 0.77);
      ctx.lineTo(ax + aw * 0.22, topY + chH * 0.77);
      ctx.lineTo(ax + 52, botY);
      ctx.lineTo(ax, botY);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = PALETTE.hullMint;
      ctx.beginPath();
      ctx.moveTo(ax + aw * 0.5, topY + stroke * 1.15);
      ctx.lineTo(ax + aw * 0.67, topY + chH * 0.58);
      ctx.lineTo(ax + aw * 0.33, topY + chH * 0.58);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const subBlockW = 360;
      const subX = placeX(W * 0.138, subBlockW);
      const subY = H * 0.405;
      ctx.fillStyle = ink;
      for (let i = 0; i < 5; i++) {
        ctx.fillRect(subX, subY + i * 12, 26, 6.5);
      }
      ctx.font = '700 60px "Barlow Condensed", "Arial Narrow", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('AUTONOMIC', subX + 52, subY + 40);
      ctx.fillText('STRIDER', subX + 52, subY + 100);

      ctx.fillStyle = inkSoft;
      ctx.fillRect(placeX(W * 0.155, 28), H * 0.555, 28, 5);
      ctx.fillRect(placeX(W * 0.382, 28), H * 0.555, 28, 5);
      ctx.fillRect(placeX(W * 0.515, 28), H * 0.555, 28, 5);
      ctx.fillRect(placeX(W * 0.515, 24), H * 0.752, 24, 4.5);
      ctx.fillRect(placeX(W * 0.515, 24), H * 0.764, 24, 4.5);

      ctx.save();
      const hzW = 36, hzH = 178;
      const hzX = placeX(W * 0.044, hzW), hzY = H * 0.592;
      ctx.beginPath();
      ctx.rect(hzX, hzY, hzW, hzH);
      ctx.clip();
      ctx.fillStyle = ink;
      for (let y = hzY - 40; y < hzY + hzH + 40; y += 22) {
        ctx.beginPath();
        ctx.moveTo(hzX - 10, y + 26);
        ctx.lineTo(hzX + hzW + 10, y - 10);
        ctx.lineTo(hzX + hzW + 10, y + 1);
        ctx.lineTo(hzX - 10, y + 37);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      const bw = W * 0.305, bh = 166;
      const bx = placeX(W * 0.095, bw), by = H * 0.592;
      roundRectPath(ctx, bx, by, bw, bh, 8);
      ctx.strokeStyle = inkSoft;
      ctx.lineWidth = 3.2;
      ctx.stroke();

      const i1x = bx + bw * 0.24, i1y = by + bh * 0.5;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 7.5;
      ctx.lineCap = 'round';
      for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.beginPath();
        ctx.moveTo(i1x + dx * 10, i1y + dy * 10);
        ctx.lineTo(i1x + dx * 28, i1y + dy * 28);
        ctx.stroke();
      }
      ctx.fillStyle = ink;
      for (const [dx, dy] of [[0, -24], [24, 0], [0, 24], [-24, 0]]) {
        ctx.beginPath();
        ctx.arc(i1x + dx, i1y + dy, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }

      const i2x = bx + bw * 0.50, i2y = by + bh * 0.5;
      ctx.strokeStyle = ink;
      drawHexagon(ctx, i2x, i2y - 16, 13.5, 6);
      drawHexagon(ctx, i2x - 16, i2y + 13, 13.5, 6);
      drawHexagon(ctx, i2x + 16, i2y + 13, 13.5, 6);

      const i3x = bx + bw * 0.78, i3y = by + bh * 0.5;
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(i3x, i3y - 24, 7.2, 0, Math.PI * 2);
      ctx.arc(i3x, i3y + 24, 7.2, 0, Math.PI * 2);
      ctx.fill();

      roundRectPath(ctx, placeX(W * 0.768, 112), H * 0.135, 112, 13, 6);
      ctx.fillStyle = ink;
      ctx.fill();

      const hsW = 190, hsH = 248;
      const hsX = placeX(W * 0.768, hsW), hsY = H * 0.398;
      roundRectPath(ctx, hsX, hsY, hsW, hsH, 4);
      ctx.strokeStyle = inkSoft;
      ctx.lineWidth = 3.2;
      ctx.stroke();

      ctx.fillStyle = ink;
      ctx.font = '700 24px "Barlow Condensed", "Arial Narrow", sans-serif';
      ctx.fillText('HIGHLY', hsX + 20, hsY + 42);
      ctx.fillText('SENSITIVE', hsX + 20, hsY + 68);

      roundRectPath(ctx, hsX, hsY + hsH + 30, 88, 13, 6);
      ctx.fill();
      roundRectPath(ctx, hsX + 102, hsY + hsH + 30, 32, 13, 6);
      ctx.fill();

      ctx.fillStyle = '#4f574b';
      for (const [sx, sy] of [[placeX(W * 0.042, 12) + 6, H * 0.08], [placeX(W * 0.042, 12) + 6, H * 0.90]]) {
        ctx.beginPath();
        ctx.arc(sx, sy, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { srgb: true },
  );
}

function createRearDecalTexture() {
  return makeCanvasTexture(
    1024,
    512,
    (ctx, W, H) => {
      ctx.fillStyle = PALETTE.hullMint;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#252a23';
      ctx.font = '700 58px "Barlow Condensed", "Arial Narrow", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TRA // UNIT-04', W * 0.5, H * 0.36);

      ctx.strokeStyle = '#3a4237';
      ctx.lineWidth = 4;
      ctx.strokeRect(W * 0.22, H * 0.48, W * 0.56, H * 0.28);

      ctx.font = '600 26px "Barlow Condensed", "Arial Narrow", sans-serif';
      ctx.fillText('AUTONOMIC FIELD STRIDER · SERVICE ACCESS', W * 0.5, H * 0.65);
    },
    { srgb: true },
  );
}

export function createMaterials() {
  const grainBump = createMicroGrainBump();
  grainBump.repeat.set(6, 6);

  const satinRough = createSatinRoughnessMap();
  satinRough.repeat.set(3, 3);

  const screenTex = createFrontScreenTextures();
  const sideGraphicRight = createSideGraphicsTexture(false);
  const sideGraphicLeft = createSideGraphicsTexture(true);
  const rearDecal = createRearDecalTexture();
  const railAnodized = createAnodizedLimeTexture();

  const satinHullBase = {
    roughness: 0.60,
    roughnessMap: satinRough,
    metalness: 0.02,
    clearcoat: 0.26,
    clearcoatRoughness: 0.30,
    bumpMap: grainBump,
    bumpScale: 0.00055,
  };

  // 侧壁 2×3 胶囊状态灯分级材质（静姿与 limeBright 完全一致，蓄能阶段逐级由下至上点亮！）
  const capsuleLevelMats = Array.from({ length: 6 }, (_, idx) => new T.MeshPhysicalMaterial({
    name: `侧壁胶囊指示灯_${idx}`,
    color: PALETTE.limeBright,
    emissive: new T.Color(PALETTE.ledLime),
    emissiveIntensity: 0.0,
    roughness: 0.30,
    metalness: 0.16,
    clearcoat: 0.22,
    clearcoatRoughness: 0.28,
  }));

  const materials = {
    hullMint: new T.MeshPhysicalMaterial({
      name: '浅薄荷白复合装甲漆',
      color: PALETTE.hullMint,
      ...satinHullBase,
    }),
    hullMintPanel: new T.MeshPhysicalMaterial({
      name: '装甲护板浅色漆',
      color: PALETTE.hullMintPanel,
      ...satinHullBase,
      clearcoat: 0.24,
      clearcoatRoughness: 0.32,
    }),
    hullSeam: new T.MeshStandardMaterial({
      name: '暗缝凹槽底漆',
      color: PALETTE.hullSeam,
      roughness: 0.70,
      metalness: 0.14,
    }),
    sideGraphicRight: new T.MeshPhysicalMaterial({
      name: '主侧壁 TRA 涂装装甲板',
      map: sideGraphicRight,
      ...satinHullBase,
    }),
    sideGraphicLeft: new T.MeshPhysicalMaterial({
      name: '远侧壁 TRA 涂装装甲板',
      map: sideGraphicLeft,
      ...satinHullBase,
    }),
    rearDecal: new T.MeshPhysicalMaterial({
      name: '尾端服务装甲板',
      map: rearDecal,
      ...satinHullBase,
    }),
    screenFace: new T.MeshPhysicalMaterial({
      name: '前端黑晶显示屏',
      map: screenTex.map,
      emissive: new T.Color('#ffffff'),
      emissiveMap: screenTex.emissiveMap,
      emissiveIntensity: 1.06,
      roughness: 0.07,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      reflectivity: 0.92,
      envMapIntensity: 1.35,
    }),
    screenFrameDark: new T.MeshStandardMaterial({
      name: '黑屏深色内框',
      color: '#131612',
      roughness: 0.42,
      metalness: 0.18,
    }),
    orangeRecess: new T.MeshPhysicalMaterial({
      name: '警示橙凹槽把手',
      color: PALETTE.orangeRecess,
      roughness: 0.32,
      metalness: 0.04,
      clearcoat: 0.24,
      clearcoatRoughness: 0.28,
    }),
    orangeTrim: new T.MeshPhysicalMaterial({
      name: '工业橙下缘饰条',
      color: PALETTE.orangeTrim,
      roughness: 0.36,
      metalness: 0.06,
      clearcoat: 0.18,
      clearcoatRoughness: 0.32,
    }),
    underGrey: new T.MeshPhysicalMaterial({
      name: '冷灰底裙护板',
      color: PALETTE.underGrey,
      roughness: 0.44,
      metalness: 0.14,
      clearcoat: 0.12,
      clearcoatRoughness: 0.38,
    }),
    limeBright: new T.MeshPhysicalMaterial({
      name: '亮青柠线缆座与结构件',
      color: PALETTE.limeBright,
      roughness: 0.30,
      metalness: 0.16,
      clearcoat: 0.22,
      clearcoatRoughness: 0.28,
    }),
    limeInner: new T.MeshPhysicalMaterial({
      name: '腿部青柠内梁',
      color: PALETTE.limeInner,
      roughness: 0.34,
      metalness: 0.18,
      clearcoat: 0.16,
      clearcoatRoughness: 0.32,
    }),
    limeAnodized: new T.MeshPhysicalMaterial({
      name: '阳极氧化橄榄青柠纵轨',
      map: railAnodized,
      roughness: 0.28,
      metalness: 0.52,
      clearcoat: 0.20,
      clearcoatRoughness: 0.26,
    }),
    chassisDark: new T.MeshStandardMaterial({
      name: '深炭黑底盘金属',
      color: PALETTE.chassisDark,
      roughness: 0.50,
      metalness: 0.32,
    }),
    chassisOlive: new T.MeshPhysicalMaterial({
      name: '深橄榄绿机械壳体',
      color: PALETTE.chassisOlive,
      roughness: 0.34,
      metalness: 0.38,
      clearcoat: 0.18,
      clearcoatRoughness: 0.30,
    }),
    heatsinkBronze: new T.MeshStandardMaterial({
      name: '散热鳍片古铜金属',
      color: PALETTE.heatsinkBronze,
      roughness: 0.30,
      metalness: 0.76,
    }),
    cableRubber: new T.MeshPhysicalMaterial({
      name: '黑色哑光线缆护套',
      color: PALETTE.cableRubber,
      roughness: 0.30,
      metalness: 0.06,
      clearcoat: 0.24,
      clearcoatRoughness: 0.34,
    }),
    cableBoot: new T.MeshStandardMaterial({
      name: '线缆接头护套',
      color: '#232623',
      roughness: 0.42,
      metalness: 0.16,
    }),
    plugMetal: new T.MeshStandardMaterial({
      name: '滚花金属连接器插头',
      color: PALETTE.plugMetal,
      roughness: 0.24,
      metalness: 0.86,
    }),
    limeWire: new T.MeshPhysicalMaterial({
      name: '亮青柠跨接线',
      color: PALETTE.limeWire,
      roughness: 0.32,
      metalness: 0.06,
      clearcoat: 0.22,
      clearcoatRoughness: 0.30,
    }),
    footRubber: new T.MeshStandardMaterial({
      name: '深灰防滑橡胶足垫',
      color: PALETTE.footRubber,
      roughness: 0.80,
      metalness: 0.06,
    }),
    buttonGrey: new T.MeshStandardMaterial({
      name: '尾部维护按钮灰',
      color: '#636861',
      roughness: 0.42,
      metalness: 0.22,
    }),
    ledLime: new T.MeshStandardMaterial({
      name: '黄绿状态灯带',
      color: PALETTE.ledLime,
      emissive: new T.Color(PALETTE.ledLime),
      emissiveIntensity: 2.35,
      roughness: 0.18,
      metalness: 0.0,
      toneMapped: false,
    }),
    ledChinLime: new T.MeshStandardMaterial({
      name: '前端下颌黄绿灯带',
      color: PALETTE.ledLime,
      emissive: new T.Color(PALETTE.ledLime),
      emissiveIntensity: 2.35,
      roughness: 0.18,
      metalness: 0.0,
      toneMapped: false,
    }),
    ledOrange: new T.MeshStandardMaterial({
      name: '暖橙状态指示灯',
      color: PALETTE.ledOrange,
      emissive: new T.Color(PALETTE.ledOrange),
      emissiveIntensity: 2.45,
      roughness: 0.18,
      metalness: 0.0,
      toneMapped: false,
    }),
    ledBayOrange: new T.MeshStandardMaterial({
      name: '接口舱暖橙指示灯',
      color: PALETTE.ledOrange,
      emissive: new T.Color(PALETTE.ledOrange),
      emissiveIntensity: 2.45,
      roughness: 0.18,
      metalness: 0.0,
      toneMapped: false,
    }),
    ledTailOrange: new T.MeshStandardMaterial({
      name: '尾端警示橙灯带',
      color: PALETTE.ledOrange,
      emissive: new T.Color(PALETTE.ledOrange),
      emissiveIntensity: 2.45,
      roughness: 0.18,
      metalness: 0.0,
      toneMapped: false,
    }),
    capsuleLevelMats,
  };

  materials.setVisualState = function setVisualState({
    screen = { mode: 'static' },
    screenGlow = 1.06,
    chinIntensity = 2.35,
    neckIntensity = 2.35,
    bayIntensity = 2.45,
    tailIntensity = 2.45,
    capsuleGlows = [0, 0, 0, 0, 0, 0],
  } = {}) {
    screenTex.renderScreen(screen);
    materials.screenFace.emissiveIntensity = screenGlow;
    materials.ledChinLime.emissiveIntensity = chinIntensity;
    materials.ledLime.emissiveIntensity = neckIntensity;
    materials.ledBayOrange.emissiveIntensity = bayIntensity;
    materials.ledOrange.emissiveIntensity = bayIntensity;
    materials.ledTailOrange.emissiveIntensity = tailIntensity;
    for (let i = 0; i < 6; i++) {
      const g = capsuleGlows[i] || 0;
      capsuleLevelMats[i].emissiveIntensity = g;
      capsuleLevelMats[i].toneMapped = g < 1.8;
    }
  };

  materials.resetStaticVisuals = function resetStaticVisuals() {
    materials.setVisualState({
      screen: { mode: 'static' },
      screenGlow: 1.06,
      chinIntensity: 2.35,
      neckIntensity: 2.35,
      bayIntensity: 2.45,
      tailIntensity: 2.45,
      capsuleGlows: [0, 0, 0, 0, 0, 0],
    });
  };

  return materials;
}
