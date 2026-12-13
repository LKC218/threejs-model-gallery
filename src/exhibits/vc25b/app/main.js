import '../ui/styles.css';
import { cabinZones, capabilities, viewNames } from '../content/data.js';
import { buildCabin } from '../scene/cabin.js';
import { paintAircraft } from '../scene/livery.js';
import { createViewer } from '../scene/viewer.js';
import { emblem, icon, thumbnail } from '../ui/graphics.js';
import { createMission } from '../ui/mission.js';
import { mountPartLabels } from '../ui/part-labels.js';
import { partDetail, renderCards, renderPanel, renderSources } from './panel.js';
import { createInitialState, nextSelection } from './state.js';
import { createFlightExhibit } from './flight-exhibit.js';

const $ = (s) => document.querySelector(s);
const panel = $('#panel'),
  plane = $('#plane'),
  concept = $('#concept'),
  field = $('#field'),
  dialog = $('#sources');

$('#brand-mark').innerHTML = emblem();
$('#cards').innerHTML = renderCards();
const repaintCards = () =>
  document
    .querySelectorAll('.card')
    .forEach((b) => thumbnail(b.querySelector('canvas'), b.dataset.mode));
new ResizeObserver(repaintCards).observe($('#cards'));
$('#source-list').innerHTML = renderSources();
$('[data-close]').innerHTML = icon('close');
$('#restart').innerHTML = icon('rotate');
for (const name of ['expand', 'plus', 'minus', 'reset'])
  $(`[data-action="${name}"]`).innerHTML =
    name === 'reset' ? icon('rotate', 15) + '复位' : icon(name, 16);

let state = createInitialState();
let viewer = null;
let updatePartLabels = null, spreadFrame = 0, spreadTarget = null;
const mission = createMission(concept, ({ elapsed, playing, duration, description }) => {
  const btn = $('#play'),
    label = playing ? '暂停' : elapsed >= duration ? '重播' : '播放';
  if (btn.textContent !== label) {
    btn.innerHTML = icon(playing ? 'pause' : 'play', 16) + label;
  }
  $('progress').value = elapsed;
  $('#clock').textContent = Math.floor(elapsed / 1000) + ' / 12 秒';
  concept.setAttribute('aria-label', description);
});
function syncProjection(camera, cameraState) {
  if (state.mode === 'mission') return;
  plane.dataset.ready = 'true';
  plane.dataset.zoom = camera.zoom.toFixed(3);
  plane.dataset.pose = camera.position
    .toArray()
    .map((n) => n.toFixed(2))
    .join(',');
  const mpp = camera.isPerspectiveCamera
    ? 2*camera.position.distanceTo(viewer.controls.target)*Math.tan(camera.fov*Math.PI/360)/camera.zoom/plane.clientHeight
    : (camera.right - camera.left) / camera.zoom / plane.clientWidth;
  const length = [0.5, 1, 2, 5, 10, 20, 50].reduce((a, b) =>
    Math.abs(a / mpp - 65) < Math.abs(b / mpp - 65) ? a : b,
  );
  $('#ruler i').style.width = length / mpp + 'px';
  $('#ruler span').textContent = length + ' 米';
  updatePartLabels?.(viewer.partProjection, state.part);
  if (state.mode === 'flight') flightExhibit.project();
  document.querySelectorAll('.pin').forEach((btn) => {
    const hit = cabinZones.find((o) => o.id === btn.dataset.zone),
      p = viewer.project([hit.x, cameraState.view === 'upper' ? 3.7 : 1.6, 1.5]);
    btn.style.left = p[0] + '%';
    btn.style.top = p[1] + '%';
  });
}
try {
  viewer = createViewer(plane, syncProjection);
  paintAircraft(viewer.aircraft);
  viewer.setInterior(buildCabin());
} catch (error) {
  console.error('三维展台初始化失败', error);
}
const flightExhibit = createFlightExhibit(viewer);
function refresh(announce = true) {
  stopSpread();
  flightExhibit.exit();
  updatePartLabels = null;
  const { mode, view, zone, overlay, topic } = state;
  const focused = document.activeElement;
  const focusKey = panel.contains(focused)
    ? Array.from(focused.attributes).find((a) => a.name.startsWith('data-'))
    : null;
  panel.innerHTML = renderPanel(state);
  if (focusKey) {
    const target = panel.querySelector(`[${focusKey.name}="${focusKey.value}"]`);
    (target || panel.querySelector('button'))?.focus({ preventScroll: true });
  }
  const conceptMode = mode === 'mission',
    formal = mode === 'ortho';
  plane.hidden = conceptMode;
  concept.hidden = !conceptMode;
  $('#tools').hidden = conceptMode;
  $('#assembly-controls').hidden = mode !== 'parts';
  $('#playbar').hidden = !conceptMode;
  $('#ruler').hidden = conceptMode;
  field.dataset.formal = formal;
  field.dataset.mode = mode;
  field.dataset.view = view;
  field.dataset.zone = zone || '';
  field.dataset.overlay = String(formal && overlay);
  const item = cabinZones.find((o) => o.id === zone);
  $('#view-title').textContent = conceptMode
    ? capabilities.find((o) => o.id === topic).title
    : item?.title || viewNames[view];
  $('#camera-label').textContent = conceptMode
    ? '概念动画'
    : formal
      ? overlay
        ? '灰模 · 图纸叠合'
        : '正交投影'
      : mode === 'cabin'
        ? zone
          ? '家具近景'
          : '纵向侧剖'
        : '自由观察';
  $('#hint').innerHTML =
    icon(formal ? 'grid' : 'pointer', 15) +
    (formal
      ? '正交观察 · 滚轮缩放'
      : matchMedia('(pointer: coarse)').matches
        ? '单指旋转 · 双指缩放'
        : '拖动旋转 · 滚轮缩放');
  $('#pins').innerHTML =
    mode === 'cabin' && !zone
      ? cabinZones
          .filter((o) => o.deck === view)
          .map(
            (o) =>
              `<button class="pin" data-zone="${o.id}" aria-label="近看${o.title}">${o.title}</button>`,
          )
          .join('')
      : '';
  if (mode === 'parts') updatePartLabels = mountPartLabels($('#pins'));
  document
    .querySelectorAll('.card')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  if (conceptMode) mission.set(topic);
  else {
    mission.reset();
    if (viewer) {
      viewer.show(view, zone, formal && overlay);
      if (mode === 'flight') flightExhibit.enter();
      if (mode === 'parts') inspect(state.amount, state.part);
    }
    else $('#camera-label').textContent = '三维画布不可用，请启用 WebGL 2 后刷新。';
  }
  if (announce) $('#announcer').textContent = '当前展项为' + $('#view-title').textContent;
}
function inspect(amount, part) {
  const changed = part !== state.part;
  state = { ...state, amount, part };
  viewer?.inspect(amount, part);
  $('#spread').value = amount;
  $('#spread-value').value = amount + '%';
  $('#spread-toggle').textContent = (spreadTarget === null ? amount >= 100 : spreadTarget === 100) ? '全部合拢' : '全部展开';
  $('#camera-label').textContent = amount === 0 ? '合拢状态' : '示意展开';
  if (changed) {
    $('#part-detail').innerHTML = partDetail(part);
    panel.querySelectorAll('[data-part]').forEach(button =>
      button.setAttribute('aria-pressed', String(button.dataset.part === part)));
  }
}
function stopSpread() {
  cancelAnimationFrame(spreadFrame);
  spreadFrame = 0;
  spreadTarget = null;
}
function toggleSpread() {
  const target = (spreadTarget === null ? state.amount >= 100 : spreadTarget === 100) ? 0 : 100;
  stopSpread();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    inspect(target, state.part);
    return;
  }
  spreadTarget = target;
  const start = state.amount, time = performance.now();
  function step(now) {
    const t = Math.max(0, Math.min(1, (now - time) / 500));
    if (t === 1) stopSpread();
    inspect(Math.round(start + (target - start) * t * t * (3 - 2 * t)), state.part);
    if (t < 1) spreadFrame = requestAnimationFrame(step);
  }
  spreadFrame = requestAnimationFrame(step);
}
$('#spread').addEventListener('input', event => {
  stopSpread();
  inspect(event.target.valueAsNumber, state.part);
});
// 位移超过阈值或出现第二个触点，就把这次手势完整交给轨道控制器。
let tap = null;
plane.addEventListener('pointerdown', event => {
  if (!['parts','flight'].includes(state.mode) || event.button !== 0 || !event.isPrimary) { tap = null; return; }
  tap = { id: event.pointerId, x: event.clientX, y: event.clientY };
});
plane.addEventListener('pointermove', event => {
  if (tap?.id === event.pointerId && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 5)
    tap = null;
});
plane.addEventListener('pointercancel', () => { tap = null; });
plane.addEventListener('pointerup', event => {
  if (tap?.id === event.pointerId &&
      Math.hypot(event.clientX - tap.x, event.clientY - tap.y) <= 5) {
    if (state.mode==='flight') {
      const gear=viewer?.pickGear(event.clientX,event.clientY);
      if(gear) flightExhibit.selectGear(gear);
    } else if (state.mode==='parts') {
      const part = viewer?.partAt(event.clientX, event.clientY);
      if (part) inspect(state.amount, part);
    }
  }
  tap = null;
});
let opener = null;
document.addEventListener('click', async (event) => {
  const b = event.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.part) { inspect(state.amount, d.part); return; }
  if (b.id === 'spread-toggle') { toggleSpread(); return; }
  if (d.dialog) {
    opener = b;
    dialog.showModal();
    return;
  }
  if (b.hasAttribute('data-close')) {
    dialog.close();
    return;
  }
  const next = nextSelection(state, d);
  if (next !== state) {
    state = next;
    refresh();
    if (d.mode) {
      const narrow = matchMedia('(max-width:680px)').matches;
      $('#stage').scrollIntoView({ block: narrow ? 'start' : 'nearest' });
    }
    if (d.zone && b.classList.contains('pin')) {
      panel.querySelector('[aria-pressed="true"][data-zone]')?.focus({ preventScroll: true });
    }
    return;
  }
  if (d.action === 'plus') viewer?.zoom(1.2);
  if (d.action === 'minus') viewer?.zoom(1 / 1.2);
  if (d.action === 'reset') viewer?.reset();
  if (d.action === 'expand') {
    const box = $('#viewport');
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (box.classList.contains('enlarged')) box.classList.remove('enlarged');
    else {
      try {
        await box.requestFullscreen();
      } catch {
        box.classList.add('enlarged');
      }
    }
    fullscreenLabel();
    return;
  }
  if (b.id === 'play') mission.toggle();
  if (b.id === 'restart') mission.reset();
});
function fullscreenLabel() {
  const expanded = document.fullscreenElement || $('#viewport').classList.contains('enlarged'),
    button = $('[data-action="expand"]');
  const detail = $('#part-detail');
  if (detail) (expanded ? $('#viewport') : panel).append(detail);
  button.setAttribute('aria-label', expanded ? '收起视窗' : '展开视窗');
  button.title = button.getAttribute('aria-label');
}
document.addEventListener('fullscreenchange', fullscreenLabel);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    $('#viewport').classList.remove('enlarged');
    fullscreenLabel();
  }
});
dialog.addEventListener('close', () => opener?.focus());
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      dialog.close();
  }
});
plane.addEventListener('keydown', (e) => {
  const action = {
    ArrowLeft: () => viewer.rotate(-0.13, 0),
    ArrowRight: () => viewer.rotate(0.13, 0),
    ArrowUp: () => viewer.rotate(0, -0.12),
    ArrowDown: () => viewer.rotate(0, 0.12),
    '+': () => viewer.zoom(1.2),
    '=': () => viewer.zoom(1.2),
    '-': () => viewer.zoom(1 / 1.2),
    r: () => viewer.reset(),
    R: () => viewer.reset(),
  }[e.key];
  if (action && viewer) {
    e.preventDefault();
    action();
  }
});
new ResizeObserver(() => {
  if (state.mode === 'mission') mission.draw();
}).observe(field);
refresh(false);
