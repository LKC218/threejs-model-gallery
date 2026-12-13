import { parts } from '../content/parts.js';

// 把标牌排在画面上下两侧，引线末端跟随网格的局部锚点。
export function mountPartLabels(container) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'part-leaders');
  svg.setAttribute('aria-hidden', 'true');
  container.append(svg);
  const labels = parts.map(part => {
    const leader = document.createElementNS(ns, 'g');
    leader.dataset.part = part.id;
    const path = document.createElementNS(ns, 'path'), dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('r', '2.2');
    leader.append(path, dot);
    svg.append(leader);
    const button = document.createElement('button');
    button.className = 'part-pin';
    button.dataset.part = part.id;
    button.setAttribute('aria-label', part.number + ' ' + part.title);
    const number = document.createElement('b'), title = document.createElement('span');
    number.textContent = part.number;
    title.textContent = part.title;
    button.append(number, title);
    container.append(button);
    return { part, button, leader, path, dot, width: 0 };
  });
  return (project, selected) => {
    const width = container.clientWidth, height = container.clientHeight;
    if (!width || !height) return;
    const visible = [];
    for (const item of labels) {
      const { part, button, leader } = item;
      const [x, y] = project(part.id);
      item.x = x * width / 100;
      item.y = y * height / 100;
      const inside = x >= 0 && x <= 100 && y >= 0 && y <= 100;
      button.hidden = !inside;
      leader.style.display = inside ? '' : 'none';
      const active = part.id === selected;
      button.setAttribute('aria-pressed', String(active));
      leader.classList.toggle('active', active);
      if (inside) visible.push(item);
    }
    for (const item of visible) item.width = item.button.offsetWidth;
    visible.sort((a, b) => a.y - b.y);
    const middle = Math.ceil(visible.length / 2);
    for (const [row, upper] of [[visible.slice(0, middle), true], [visible.slice(middle), false]]) {
      row.sort((a, b) => a.x - b.x);
      const margin = 9, gap = 4;
      let right = width - margin;
      for (let i = row.length - 1; i >= 0; i--) {
        const item = row[i];
        const slot = width * (i + 0.5) / row.length;
        const center = 0.55 * item.x + 0.45 * slot;
        item.left = Math.min(center - item.width / 2, right - item.width);
        right = item.left - gap;
      }
      let left = margin;
      const y = upper ? 66 : height - 44;
      for (const item of row) {
        item.left = Math.max(left, item.left);
        left = item.left + item.width + gap;
        const center = item.left + item.width / 2;
        item.button.style.left = item.left + 'px';
        item.button.style.top = y + 'px';
        const startY = y + (upper ? 10 : -10);
        item.path.setAttribute('d', 'M' + center + ' ' + startY + ' L' + item.x + ' ' + item.y);
        item.dot.setAttribute('cx', item.x);
        item.dot.setAttribute('cy', item.y);
      }
    }
  };
}
