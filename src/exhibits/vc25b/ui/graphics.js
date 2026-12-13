import { referenceLines } from '../content/reference.js';

const paths = {
  book: 'M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3z M12 6v15',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  external: 'M6 18 18 6M7 6h11v11',
  rotate: 'M3 10a9 9 0 1 1 1 7M3 4v6h6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  expand: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5',
  close: 'm5 5 14 14M19 5 5 19',
  layers: 'm2 8 10-5 10 5-10 5zM3 13l9 5 9-5M3 17l9 5 9-5',
  move: 'm2 12 3-3m-3 3 3 3m-3-3h20m0 0-3-3m3 3-3 3',
  cube: 'm3 7 9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10',
  info: 'M12 10v6m0-10v1',
  left: 'm14 5-7 7 7 7',
  play: 'm7 4 13 8-13 8z',
  pause: 'M8 4v16m8-16v16',
  list: 'M3 6h18M3 12h18M3 18h18',
  pointer: 'm4 3 14 8-6 1-3 6z',
  grid: 'M3 3h18v18H3zM3 12h18M12 3v18',
};
export function icon(name, size = 18) {
  return (
    '<svg aria-hidden="true" width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[name] +
    '"/></svg>'
  );
}
export function emblem() {
  return '<svg aria-hidden="true" width="44" height="32" viewBox="0 0 58 42" fill="currentColor"><path d="M1 6h21l6 7H9zm7 10h16l5 6H14zm7 9h10l4 5h-9zM57 6H36l-6 7h19zm-7 10H34l-5 6h15zm-7 9H33l-4 5h9z"/><path d="m29 7 4 7-1 15-3 7-3-7-1-15z"/></svg>';
}
function setup(canvas) {
  const rect = canvas.getBoundingClientRect(),
    d = Math.min(devicePixelRatio, 2);
  canvas.width = Math.max(1, Math.round(rect.width * d));
  canvas.height = Math.max(1, Math.round(rect.height * d));
  const ctx = canvas.getContext('2d');
  ctx.scale(d, d);
  return [ctx, rect.width, rect.height];
}
export function thumbnail(canvas, kind) {
  const [c, w, h] = setup(canvas);
  if (!w) return;
  c.strokeStyle = '#647980';
  c.lineWidth = 1.35;
  c.lineJoin = 'round';
  const k = Math.min(w / 118, h / 69);
  c.translate(w / 2, h / 2);
  c.scale(k, k);
  const line = (points, close = false) => {
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    if (close) c.closePath();
    c.stroke();
  };
  if (kind === 'flight') {
    line([[-47,17],[0,17]]);
    c.setLineDash([3,3]);
    line([[-44,12],[-19,12],[4,6],[18,-1]]);
    c.setLineDash([]);
    c.rotate(-0.28);
    line([[-8,3],[1,2],[15,-6],[18,-6],[14,1],[34,0],[39,2],[32,4],[14,5],[4,12],[0,12],[5,5],[-8,6]],true);
  } else if (kind === 'parts') {
    c.rotate(-0.18);
    line([[-42, 0], [-36, -3], [30, -3], [42, 0], [30, 3], [-36, 3]], true);
    for (const side of [-1, 1]) {
      line([[-6, 9 * side], [7, 9 * side], [23, 28 * side], [19, 28 * side]], true);
      line([[25, 8 * side], [36, 8 * side], [43, 17 * side]], true);
      c.fillStyle = '#b85530';
      c.fillRect(-7, side * 17 - 1.5, 8, 3);
      c.fillRect(4, side * 24 - 1.5, 7, 3);
    }
  } else if (kind === 'ortho') {
    c.rotate(-0.19);
    for (const path of referenceLines('top')) line(path.map(([x, , z]) => [(x - 38) * 1.14, z * 0.92]));
    c.setLineDash([2, 3]);
    line([
      [-53, 0],
      [51, 0],
    ]);
  } else if (kind === 'cabin') {
    c.beginPath();
    c.moveTo(0, -29);
    c.bezierCurveTo(16, -29, 19, -13, 25, -2);
    c.bezierCurveTo(34, 18, 19, 31, 0, 31);
    c.bezierCurveTo(-19, 31, -34, 18, -25, -2);
    c.bezierCurveTo(-19, -13, -16, -29, 0, -29);
    c.stroke();
    line([
      [-18, -9],
      [18, -9],
    ]);
    line([
      [-24, 10],
      [24, 10],
    ]);
    line([
      [-17, 14],
      [17, 14],
      [13, 23],
      [-13, 23],
      [-17, 14],
    ]);
    for (const [x, y] of [
      [-10, -10],
      [4, -10],
      [-18, 9],
      [-7, 9],
      [5, 9],
      [16, 9],
    ])
      line([
        [x - 2, y],
        [x - 2, y - 8],
        [x, y - 8],
        [x, y - 3],
        [x + 5, y - 3],
        [x + 5, y],
      ]);
  } else {
    c.rotate(-0.18);
    for (const r of [12, 23, 34]) {
      c.beginPath();
      c.ellipse(0, 0, r * 1.34, r * 0.62, 0, 0, Math.PI * 2);
      c.stroke();
    }
    for (const [x, y] of [
      [0, 0],
      [22, 10],
      [-34, -13],
      [12, -20],
    ]) {
      c.fillStyle = x ? '#6c8388' : '#bd4a2c';
      c.beginPath();
      c.arc(x, y, 2.6, 0, Math.PI * 2);
      c.fill();
    }
  }
}
