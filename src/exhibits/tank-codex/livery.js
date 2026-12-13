import * as T from 'three';
import { left, right, radius, bottom, turn } from './geometry.js';

function symbol(ctx, index) {
  ctx.lineWidth = 0.008;
  ctx.strokeRect(-0.079, -0.078, 0.158, 0.156);
  ctx.beginPath();
  if (index === 0) {
    for (const sign of [-1, 1])
      for (const side of [-1, 1]) {
        ctx.moveTo(sign * 0.034, side * 0.013);
        ctx.lineTo(sign * 0.034, side * 0.034);
        ctx.lineTo(sign * 0.013, side * 0.034);
      }
    ctx.moveTo(-0.012, 0);
    ctx.lineTo(0.012, 0);
    ctx.moveTo(0, -0.012);
    ctx.lineTo(0, 0.012);
  } else if (index === 1) {
    for (const x of [-0.017, 0.017]) {
      ctx.moveTo(x, 0.001);
      ctx.quadraticCurveTo(x - 0.024, 0.033, x, 0.03);
      ctx.quadraticCurveTo(x + 0.021, 0.027, x, 0.001);
    }
    ctx.moveTo(-0.027, -0.03);
    ctx.lineTo(0.032, 0.021);
    ctx.moveTo(0.01, -0.034);
    ctx.lineTo(0.01, -0.008);
    ctx.moveTo(-0.003, -0.021);
    ctx.lineTo(0.023, -0.021);
  } else if (index === 2) {
    for (const y of [-0.023, -0.003, 0.014]) {
      ctx.moveTo(-0.036, y);
      ctx.lineTo(0, y + 0.021);
      ctx.lineTo(0.036, y);
      if (y === -0.023) {
        ctx.lineTo(0, y - 0.02);
        ctx.closePath();
      }
    }
  } else {
    ctx.arc(0, 0, 0.032, 0, turn);
    for (let i = 0; i < 3; i++) {
      const a = (i * turn) / 3;
      ctx.moveTo(0.008 * Math.cos(a), 0.008 * Math.sin(a));
      ctx.lineTo(0.023 * Math.cos(a), 0.023 * Math.sin(a));
    }
  }
  ctx.stroke();
}

export function makeLivery(renderer) {
  const sheet = document.createElement('canvas');
  sheet.width = 4096;
  sheet.height = 4096;
  const c = sheet.getContext('2d');
  const sx = sheet.width / (right - left),
    sy = sheet.height / (turn * radius);
  // 使用展开米制坐标。横向沿罐轴，纵向朝罐底，零点位于可见侧中线。
  c.setTransform(sx, 0, 0, sy, -left * sx, (bottom + turn) * radius * sy);
  const fillBand = (x0, x1, color) => {
    c.fillStyle = color;
    c.fillRect(x0, -8.02, x1 - x0, 10.72);
  };
  const coat = c.createLinearGradient(-3.23, 0, -2.07, 0);
  coat.addColorStop(0, '#84958f');
  coat.addColorStop(0.68, '#82948c');
  coat.addColorStop(1, '#a0ad9e');
  fillBand(left, right, coat);
  fillBand(-2.088, -1.855, '#f66124');
  fillBand(0.404, right, '#f95e23');
  const ink = '#1a1a1b';
  c.fillStyle = ink;
  c.save();
  c.beginPath();
  c.rect(-1.855, -8.02, 1.38, 10.72);
  c.clip();
  // 环向连续的螺旋纹，每周正好跨过十六个节距。
  const period = 0.663,
    slope = (period * 16) / turn;
  for (let i = -22; i <= 14; i++) {
    const start = -1.465 + period * i;
    c.beginPath();
    for (const [a, dx] of [
      [bottom, 0],
      [bottom + turn, 0],
      [bottom + turn, 0.335],
      [bottom, 0.335],
    ]) {
      c.lineTo(start + a * slope + dx, -a * radius);
    }
    c.closePath();
    c.fill();
  }
  c.restore();
  c.strokeStyle = ink;
  c.lineWidth = 0.009;
  c.save();
  c.beginPath();
  c.rect(-0.475, -8.02, 0.879, 10.72);
  c.clip();
  for (let j = -29; j <= 10; j++)
    for (let i = 0; i < 3; i++) {
      const x = -0.34 + 0.31 * i,
        y = 0.008 + j * 0.287;
      c.beginPath();
      c.moveTo(x - 0.049, y);
      c.lineTo(x + 0.049, y);
      c.moveTo(x, y - 0.046);
      c.lineTo(x, y + 0.046);
      c.stroke();
    }
  c.restore();

  for (const a of [0, Math.PI]) {
    c.save();
    if (a !== 0) {
      c.translate(2 * 1.01, -Math.PI * radius);
      c.scale(-1, -1);
    }
    c.translate(0.535, -0.687);
    c.fillStyle = ink;
    c.strokeStyle = ink;
    // 先以大字号栅格化，再缩放到铭文字高，保留曲面上的笔画。
    c.save();
    c.scale(0.001, 0.001);
    c.font = 'bold 120px Arial, sans-serif';
    c.fillText('CAPACITY', 0, 100, 670);
    c.fillText('75,000 LITERS', 0, 216, 826);
    c.restore();
    for (let i = 0; i < 4; i++) {
      c.save();
      c.translate(0.082 + i * 0.204, 0.388);
      symbol(c, i);
      c.restore();
    }
    c.save();
    c.beginPath();
    c.rect(0, 0.532, 0.81, 0.085);
    c.clip();
    for (let i = -1; i < 7; i++) {
      const x = i * 0.12;
      c.beginPath();
      c.moveTo(x, 0.617);
      c.lineTo(x + 0.062, 0.617);
      c.lineTo(x + 0.13, 0.532);
      c.lineTo(x + 0.068, 0.532);
      c.fill();
    }
    c.restore();
    c.restore();
  }
  const texture = new T.CanvasTexture(sheet);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}
