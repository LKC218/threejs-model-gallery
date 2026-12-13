import * as T from 'three';
import { material } from './model.js';

function canvasAtlas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const texture = new T.CanvasTexture(c);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return { ctx, texture };
}
function finish(texture) {
  const m = material(0xffffff, 0.37, 0.17);
  m.map = texture;
  texture.needsUpdate = true;
  return m;
}
function path(ctx, points, fill, stroke, width = 1) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}
function hull(sign) {
  const w = 6144,
    h = 768,
    { ctx, texture } = canvasAtlas(w, h),
    sx = w / 76.25,
    sy = h / 9;
  const X = (x) => x * sx,
    Y = (y) => (5 - y) * sy;
  ctx.fillStyle = '#edece7';
  ctx.fillRect(0, 0, w, h);
  if (sign < 0) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  const rise = (x) => Math.max(0, x - 54) ** 1.63 * 0.012;
  function band(y, color) {
    const points = Array.from({ length: 154 }, (_, i) => [X(i * 0.5), Y(y + rise(i * 0.5))]);
    path(ctx, [...points, [w, h], [0, h]], color);
  }
  band(0.57, '#94222c');
  band(-0.23, '#f3efe5');
  band(-0.36, '#aa2932');
  band(-0.56, '#eadfc9');
  band(-0.63, '#bf975c');
  band(-0.76, '#182b48');
  function rounded(x, y, width, height, r, fill, stroke, weight = 0.035) {
    ctx.beginPath();
    ctx.roundRect(X(x), Y(y), X(width), height * sy, X(r));
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.lineWidth = X(weight);
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }
  for (const [start, count, level] of [
    [6.7, 6, 0.34],
    [13.1, 7, 0.34],
    [21.2, 8, 0.34],
    [30, 4, 0.34],
    [38.5, 8, 0.34],
    [48.9, 10, 0.34],
    [60.4, 5, 0.34],
    [9.6, 3, 3.05],
    [14.1, 7, 3.05],
    [20.4, 8, 3.05],
  ]) {
    for (let i = 0; i < count; i++) {
      const x = start + i * 0.56,
        y = level + (level < 1 ? rise(x) : 0);
      rounded(x, y, 0.28, 0.39, 0.12, '#b0a89a');
      rounded(x + 0.035, y - 0.038, 0.21, 0.3, 0.09, level < 1 ? '#768897' : '#283a4b');
    }
  }
  for (const x of [7.75, 23.1, 34.8, 46.9, 61.1]) {
    const y = 0.97 + rise(x);
    rounded(x, y, 0.9, 1.94, 0.14, null, '#9a9591', 0.033);
    rounded(x + 0.29, y - 0.32, 0.22, 0.27, 0.085, '#475969');
    rounded(x + 0.15, y - 1.04, 0.23, 0.045, 0.016, '#acaeaa');
  }
  const reflection = ctx.createLinearGradient(0, Y(3.5), X(0.12), Y(2.6));
  reflection.addColorStop(0, '#8395a0');
  reflection.addColorStop(0.38, '#334a5a');
  reflection.addColorStop(0.49, '#243746');
  reflection.addColorStop(1, '#172632');
  const glass = (pts) =>
    path(
      ctx,
      pts.map(([x, y]) => [X(x), Y(y)]),
      reflection,
      '#717b81',
      X(0.055),
    );
  glass([
    [3.64, 2.58],
    [4.88, 3.38],
    [5.12, 3.4],
    [4.79, 2.89],
  ]);
  glass([
    [4.94, 2.91],
    [5.27, 3.41],
    [6.17, 3.48],
    [6.16, 2.98],
  ]);
  glass([
    [6.32, 3.0],
    [6.33, 3.49],
    [6.94, 3.47],
    [6.99, 3.06],
  ]);
  // 两侧用各自的阅读方向书写实机可见的机身字样。
  ctx.save();
  ctx.translate(X(29.3), Y(1.23));
  ctx.scale(sign, 1);
  ctx.fillStyle = '#202631';
  ctx.textAlign = 'center';
  ctx.font = '600 ' + Math.round(0.94 * sy) + 'px Georgia,serif';
  ctx.letterSpacing = '2px';
  const lettering = 'UNITED STATES OF AMERICA';
  ctx.scale(X(23.5) / ctx.measureText(lettering).width, 1);
  ctx.fillText(lettering, 0, 0);
  ctx.restore();
  // 简化圆徽、国籍标志和维护分缝，均作为外观纹理。
  const cx = X(15.9),
    cy = Y(-1.66),
    rr = X(0.6);
  ctx.fillStyle = '#cfa971';
  ctx.beginPath();
  ctx.arc(cx, cy, rr, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#22364b';
  ctx.beginPath();
  ctx.arc(cx, cy, rr * 0.78, 0, 7);
  ctx.fill();
  path(
    ctx,
    [
      [-0.61, -0.31],
      [-0.21, -0.12],
      [0.04, -0.38],
      [0.23, -0.13],
      [0.61, -0.32],
      [0.4, 0.06],
      [0.1, 0.2],
      [0, 0.5],
      [-0.19, 0.23],
      [-0.43, 0.1],
    ].map(([a, b]) => [cx + a * rr, cy + b * rr]),
    '#d3b586',
  );
  const nx = X(61.5),
    ny = Y(1.92);
  ctx.fillStyle = '#273747';
  ctx.fillRect(nx - X(0.86), ny - X(0.11), X(1.72), X(0.22));
  ctx.beginPath();
  ctx.arc(nx, ny, X(0.32), 0, 7);
  ctx.fill();
  star(ctx, nx, ny, X(0.25), '#e6e7df');
  return finish(texture);
}
function star(ctx, x, y, r, color) {
  path(
    ctx,
    Array.from({ length: 10 }, (_, i) => {
      const a = (i * Math.PI) / 5 - Math.PI / 2,
        rad = r * (i % 2 ? 0.42 : 1);
      return [x + rad * Math.cos(a), y + rad * Math.sin(a)];
    }),
    color,
  );
}
function tailFinish() {
  const { ctx, texture } = canvasAtlas(1400, 840);
  const X = (x) => (x - 57) * 70,
    Y = (y) => (14 - y) * 70;
  ctx.fillStyle = '#e8e9e5';
  ctx.fillRect(0, 0, 1400, 840);
  const P = (u, v) => [
    X(68.35 + 6.45 * u + 1.68 * v),
    Y(7.95 + 2.65 * v + 0.36 * u + 0.16 * Math.sin(7 * u)),
  ];
  for (let i = 0; i < 13; i++) {
    const a = Array.from({ length: 49 }, (_, j) => P(j / 48, 1 - i / 13));
    const b = Array.from({ length: 49 }, (_, j) => P(j / 48, 1 - (i + 1) / 13)).reverse();
    path(ctx, [...a, ...b], i % 2 ? '#f2efe4' : '#a42c37');
  }
  const canton = [];
  for (let i = 0; i <= 30; i++) canton.push(P((i / 30) * 0.42, 1));
  for (let i = 30; i >= 0; i--) canton.push(P((i / 30) * 0.42, 6 / 13));
  path(ctx, canton, '#263d57');
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < (row % 2 ? 5 : 6); col++) {
      const [x, y] = P((col + (row % 2 ? 1 : 0.5)) * 0.069, 1 - (row + 1) * 0.053);
      star(ctx, x, y, 2.05, '#fff6e6');
    }
  // 方向舵铰线随翼面后掠，从旗面连续延伸至根部。
  ctx.beginPath();
  ctx.moveTo(X(69.6), Y(3.05));
  ctx.lineTo(X(72.05), Y(7));
  ctx.lineTo(X(75.15), Y(13.23));
  ctx.strokeStyle = '#8a969980';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  return finish(texture);
}
export function paintAircraft(aircraft) {
  aircraft.halves.forEach((m) => (m.material = hull(m.userData.sign)));
  aircraft.tail.material = tailFinish();
}
