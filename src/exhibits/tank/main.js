import './exhibit.css';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VIEWS } from './specs.js';
import { buildTankAssembly } from './model.js';
import { setupStudio, createPipeline } from './studio.js';
import { surfaceChannels } from './channels.js';
import { mountFourViewReview } from './four-view.js';

const PARTS = ['scene', 'vessel'];
const VIEWS_KEYS = ['hero', 'front', 'side', 'top', 'valve', 'label'];

const params = new URLSearchParams(location.search);
const capture = params.get('capture') === '1';
const captureMode = params.get('mode'); // 'blockout' | 'matte' | null
if (capture) document.body.classList.add('capture');

const canvas = document.getElementById('tank');
const statusEl = document.getElementById('status');
const channelSelect = document.getElementById('channel');
const channelHint = document.getElementById('channel-hint');
const wireBtn = document.getElementById('wire');
const effectsBtn = document.getElementById('effects');
const fourViewBtn = document.getElementById('four-view-btn');
const fourViewModal = document.getElementById('four-view-modal');
const fourViewHost = document.getElementById('four-view-host');
const fourViewClose = document.getElementById('four-view-close');
const partBtns = [...document.querySelectorAll('.part-tabs button[data-part]')];
const viewBtns = [...document.querySelectorAll('nav button[data-view]')];

const renderer = new T.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: capture,
});
renderer.setPixelRatio(capture ? 1 : Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;

const scene = new T.Scene();
// 场景约 13m 宽，近裁面 0.1 避免远处薄板闪点
const camera = new T.PerspectiveCamera(30, 1, 0.1, 160);

const assembly = buildTankAssembly();
setupStudio(scene, renderer, assembly.materials);
scene.add(assembly.root);

const channels = surfaceChannels(scene, assembly.root, camera);
const pipe = createPipeline(renderer, scene, camera, assembly.root);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = !capture;
controls.dampingFactor = 0.08;
controls.minDistance = 5;
controls.maxDistance = 45;
controls.maxPolarAngle = Math.PI * 0.495;

let currentPart = params.get('part') || 'scene';
if (!PARTS.includes(currentPart)) currentPart = 'scene';
let currentView = params.get('view') || 'hero';
if (!VIEWS_KEYS.includes(currentView)) currentView = 'hero';
let currentChannel = params.get('channel') || 'beauty';
let wireOverlay = params.get('wire') === '1';
let effectsOn = params.get('effects') !== 'off';
let frameCount = 0;
let needsRender = true;
let fourViewInstance = null;

function applyCamera(partMode, viewKey) {
  const preset = (VIEWS[partMode] && VIEWS[partMode][viewKey]) || VIEWS.scene.hero;
  camera.fov = preset.fov;
  camera.position.set(...preset.pos);
  controls.target.set(...preset.target);
  camera.updateProjectionMatrix();
  controls.update();
  canvas.dataset.view = viewKey;
  for (const btn of viewBtns) {
    btn.setAttribute('aria-pressed', String(btn.dataset.view === viewKey));
  }
}

function syncDisplay() {
  canvas.dataset.part = currentPart;
  canvas.dataset.channel = captureMode || currentChannel;
  canvas.dataset.wire = String(wireOverlay);

  channelSelect.value = currentChannel;
  const opt = channelSelect.selectedOptions[0];
  const hint = opt?.dataset?.hint || '';
  channelHint.textContent = hint;
  channelHint.hidden = !hint;

  wireBtn.setAttribute('aria-pressed', String(wireOverlay));
  wireBtn.disabled = currentChannel === 'wire';
  effectsBtn.setAttribute('aria-pressed', String(effectsOn));
  effectsBtn.disabled = currentChannel !== 'beauty' && currentChannel !== 'clay';

  for (const btn of partBtns) {
    btn.setAttribute('aria-pressed', String(btn.dataset.part === currentPart));
  }

  channels.select(currentChannel, captureMode);
  pipe.configure(currentChannel, effectsOn, wireOverlay, captureMode);
  needsRender = true;
}

function setPart(mode, resetView = true) {
  currentPart = mode;
  assembly.setPartMode(mode);
  if (resetView) {
    currentView = 'hero';
    applyCamera(currentPart, currentView);
  } else {
    applyCamera(currentPart, currentView);
  }
  syncDisplay();
}

function resize() {
  const w = Math.max(1, canvas.clientWidth);
  const h = Math.max(1, canvas.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  pipe.composer.setSize(w, h);
  needsRender = true;
}

function renderOnce() {
  if (currentChannel === 'depth') channels.updateDepth();
  pipe.composer.render();
  frameCount += 1;
  canvas.dataset.frame = String(frameCount);
}

for (const btn of partBtns) {
  btn.addEventListener('click', () => setPart(btn.dataset.part, true));
}
for (const btn of viewBtns) {
  btn.addEventListener('click', () => {
    currentView = btn.dataset.view;
    applyCamera(currentPart, currentView);
    needsRender = true;
  });
}
channelSelect.addEventListener('change', () => {
  currentChannel = channelSelect.value;
  syncDisplay();
});
wireBtn.addEventListener('click', () => {
  wireOverlay = !wireOverlay;
  syncDisplay();
});
effectsBtn.addEventListener('click', () => {
  effectsOn = !effectsOn;
  syncDisplay();
});

function openFourView() {
  fourViewModal.hidden = false;
  fourViewBtn.setAttribute('aria-pressed', 'true');
  if (!fourViewInstance) {
    fourViewInstance = mountFourViewReview(fourViewHost, {
      parts: assembly.buildFourViewParts(),
      initialPart: currentPart,
    });
  } else {
    fourViewInstance.selectPart(currentPart);
    fourViewInstance.redraw();
  }
}

function closeFourView() {
  fourViewModal.hidden = true;
  fourViewBtn.setAttribute('aria-pressed', 'false');
}

fourViewBtn.addEventListener('click', () => {
  if (fourViewModal.hidden) openFourView();
  else closeFourView();
});
fourViewClose.addEventListener('click', closeFourView);

controls.addEventListener('change', () => { needsRender = true; });
window.addEventListener('resize', resize);
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !fourViewModal.hidden) {
    closeFourView();
  } else if ((e.key === 'r' || e.key === 'R') && fourViewModal.hidden) {
    applyCamera(currentPart, currentView);
    needsRender = true;
  }
});

assembly.setPartMode(currentPart);
applyCamera(currentPart, currentView);
syncDisplay();
resize();
renderOnce();
statusEl.hidden = true;
canvas.dataset.ready = 'true';

if (params.get('fourview') === '1') {
  openFourView();
}

// 调试与验收钩子：便于同机位脚本读取相机状态与模型包围
window.__TANK_DEBUG__ = {
  getState() {
    return {
      part: currentPart,
      view: currentView,
      channel: currentChannel,
      wire: wireOverlay,
      effects: effectsOn,
      cameraPos: camera.position.toArray().map(n => Number(n.toFixed(4))),
      target: controls.target.toArray().map(n => Number(n.toFixed(4))),
      fov: camera.fov,
    };
  },
  setCamera(pos, target, fov) {
    if (fov !== undefined) camera.fov = fov;
    camera.position.set(...pos);
    controls.target.set(...target);
    camera.updateProjectionMatrix();
    controls.update();
    needsRender = true;
  },
  openFourView,
  closeFourView,
};

function tick() {
  requestAnimationFrame(tick);
  if (controls.enableDamping) controls.update();
  if (needsRender) {
    needsRender = false;
    renderOnce();
  }
}
tick();
