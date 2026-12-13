import './exhibit.css';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { VIEWS } from './specs.js';
import { buildScoutAssembly } from './model.js';
import { setupStudio, createPipeline } from './studio.js';
import { evaluateAnimation, getClipMeta } from './motion.js';
import { surfaceChannels } from './channels.js';
import { mountFourViewReview } from './four-view.js';

const PARTS = ['scene', 'hull', 'radar', 'legs'];
const VIEWS_KEYS = ['hero', 'front', 'side', 'rear', 'top', 'radar', 'leg'];

const params = new URLSearchParams(location.search);
const capture = params.get('capture') === '1';
const captureMode = params.get('mode'); // 'blockout' | 'matte' | null
if (capture) document.body.classList.add('capture');

const canvas = document.getElementById('scout');
const statusEl = document.getElementById('status');
const channelSelect = document.getElementById('channel');
const channelHint = document.getElementById('channel-hint');
const wireBtn = document.getElementById('wire');
const effectsBtn = document.getElementById('effects');
const fourViewBtn = document.getElementById('four-view-btn');
const exportGlbBtn = document.getElementById('export-glb-btn');
const fourViewModal = document.getElementById('four-view-modal');
const fourViewHost = document.getElementById('four-view-host');
const fourViewClose = document.getElementById('four-view-close');
const partBtns = [...document.querySelectorAll('.part-tabs button[data-part]')];
const viewBtns = [...document.querySelectorAll('nav button[data-view]')];

const clipBtns = [...document.querySelectorAll('.clip-tabs button[data-clip]')];
const animPlayBtn = document.getElementById('anim-play');
const animResetBtn = document.getElementById('anim-reset');
const animScrub = document.getElementById('anim-scrub');
const animReadout = document.getElementById('anim-readout');

const renderer = new T.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: capture,
});
renderer.setPixelRatio(capture ? 1 : Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;

const scene = new T.Scene();
const camera = new T.PerspectiveCamera(28, 1, 0.04, 30);

const studio = setupStudio(scene, renderer);
const assembly = buildScoutAssembly();
scene.add(assembly.root);

const channels = surfaceChannels(scene, assembly.root, camera, studio);
const pipe = createPipeline(renderer, scene, camera, assembly.root);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = !capture;
controls.dampingFactor = 0.08;
controls.minDistance = 0.45;
controls.maxDistance = 5.5;
controls.maxPolarAngle = Math.PI * 0.494;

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

let animActive = false;
let animClip = 'scan';
let animPlaying = false;
let animTime = 0;
let lastFrameStamp = 0;
let lastPhaseLabel = '静态参考';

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

function syncMotionUI() {
  const meta = getClipMeta(animClip);
  for (const btn of clipBtns) {
    btn.setAttribute('aria-pressed', String(btn.dataset.clip === animClip));
  }
  animPlayBtn.setAttribute('aria-pressed', String(animPlaying));
  animPlayBtn.textContent = animPlaying ? '暂停' : '播放';
  animScrub.max = String(meta.duration);
  animScrub.value = String(Number(animTime.toFixed(2)));
  animReadout.textContent = `${animTime.toFixed(1)}s / ${meta.duration.toFixed(1)}s · ${lastPhaseLabel}`;
  canvas.dataset.anim = animActive ? `${animClip}:${animTime.toFixed(2)}` : 'static';
}

function applyAnimationFrame(clipId, seconds) {
  const state = evaluateAnimation(clipId, seconds);
  animActive = true;
  animClip = state.clipId;
  animTime = state.time;
  lastPhaseLabel = state.phaseLabel;

  assembly.applyMotionPose(state);
  assembly.materials.setVisualState(state.visuals);
  studio.setMotionState({
    bodyPos: state.bodyPos,
    feet: state.feet,
    ledIntensity: state.visuals.ledIntensity,
  });

  syncMotionUI();
  needsRender = true;
}

function restoreStatic({ keepCamera = true } = {}) {
  animPlaying = false;
  animActive = false;
  animTime = 0;
  lastPhaseLabel = '静态参考';
  assembly.resetStaticPose();
  studio.resetMotionState();
  if (!keepCamera) applyCamera(currentPart, currentView);
  syncMotionUI();
  needsRender = true;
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
  studio.setPartMode(currentPart);
  pipe.configure(currentChannel, effectsOn, wireOverlay, captureMode);
  needsRender = true;
}

function setPart(mode, resetView = true) {
  currentPart = mode;
  assembly.setPartMode(mode);
  if (resetView) currentView = 'hero';
  applyCamera(currentPart, currentView);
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

// 提取纯净可见节点树并导出二进制 GLB（过滤不可见辅助节点）
function exportCleanGlbArrayBuffer() {
  const exporter = new GLTFExporter();
  const exportRoot = new T.Group();
  exportRoot.name = 'ReconBot_AR04_Export';
  assembly.root.updateWorldMatrix(true, true);
  const clone = assembly.root.clone(true);
  // 移除不可见分支以确保产物干净
  clone.traverse(obj => {
    if (!obj.visible && obj.parent) {
      obj.userData._prune = true;
    }
  });
  const toRemove = [];
  clone.traverse(obj => {
    if (obj.userData._prune) toRemove.push(obj);
  });
  for (const obj of toRemove) obj.removeFromParent();
  exportRoot.add(clone);

  return new Promise((resolve, reject) => {
    exporter.parse(
      exportRoot,
      result => {
        if (result instanceof ArrayBuffer) resolve(result);
        else reject(new Error('GLB 导出未返回二进制缓冲'));
      },
      reject,
      { binary: true, onlyVisible: true },
    );
  });
}

async function triggerGlbDownload() {
  try {
    exportGlbBtn.disabled = true;
    exportGlbBtn.textContent = '正在导出…';
    const buf = await exportCleanGlbArrayBuffer();
    const blob = new Blob([buf], { type: 'model/gltf-binary' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ReconBot_AR04_Optimized.glb';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } finally {
    exportGlbBtn.disabled = false;
    exportGlbBtn.textContent = '导出 GLB';
  }
}

// === 事件绑定 ===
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
exportGlbBtn.addEventListener('click', triggerGlbDownload);

for (const btn of clipBtns) {
  btn.addEventListener('click', () => {
    const nextClip = btn.dataset.clip;
    if (nextClip !== animClip) {
      animClip = nextClip;
      animTime = 0;
      if (animActive) {
        applyAnimationFrame(animClip, 0);
      } else {
        lastPhaseLabel = '静态参考';
        syncMotionUI();
      }
    }
  });
}

animPlayBtn.addEventListener('click', () => {
  const meta = getClipMeta(animClip);
  if (!animPlaying) {
    if (!animActive || (!meta.loop && animTime >= meta.duration - 0.02)) {
      animTime = 0;
    }
    animPlaying = true;
    lastFrameStamp = performance.now();
    applyAnimationFrame(animClip, animTime);
  } else {
    animPlaying = false;
    syncMotionUI();
  }
});

animResetBtn.addEventListener('click', () => {
  restoreStatic({ keepCamera: true });
});

animScrub.addEventListener('input', () => {
  animPlaying = false;
  applyAnimationFrame(animClip, Number(animScrub.value));
});

controls.addEventListener('change', () => {
  needsRender = true;
});

function openFourView() {
  fourViewModal.hidden = false;
  fourViewBtn.setAttribute('aria-pressed', 'true');
  if (!fourViewInstance) {
    const parts = assembly.buildFourViewParts();
    fourViewInstance = mountFourViewReview(fourViewHost, {
      parts,
      initialPart: currentPart,
    });
    if (parts[0]?.ready) {
      parts[0].ready.then(() => fourViewInstance?.redraw());
    }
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

window.addEventListener('resize', resize);
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !fourViewModal.hidden) {
    closeFourView();
  } else if (e.key === ' ' && fourViewModal.hidden && document.activeElement?.tagName !== 'BUTTON') {
    e.preventDefault();
    animPlayBtn.click();
  } else if ((e.key === 'r' || e.key === 'R') && fourViewModal.hidden) {
    applyCamera(currentPart, currentView);
    needsRender = true;
  }
});

let initDone = false;

async function init() {
  assembly.setPartMode(currentPart);
  applyCamera(currentPart, currentView);
  syncDisplay();
  syncMotionUI();
  resize();
  await assembly.materials.ready;
  renderOnce();
  statusEl.hidden = true;
  canvas.dataset.ready = 'true';
  initDone = true;

  if (params.get('fourview') === '1') {
    openFourView();
  }
  requestAnimationFrame(tick);
}

init().catch(err => {
  statusEl.hidden = false;
  statusEl.textContent = '三维展台初始化失败';
  console.error(err);
});

window.__SCOUT_DEBUG__ = {
  getState() {
    return {
      part: currentPart,
      view: currentView,
      channel: currentChannel,
      wire: wireOverlay,
      effects: effectsOn,
      animActive,
      animClip,
      animPlaying,
      animTime: Number(animTime.toFixed(4)),
      cameraPos: camera.position.toArray().map(n => Number(n.toFixed(4))),
      target: controls.target.toArray().map(n => Number(n.toFixed(4))),
      fov: camera.fov,
    };
  },
  getAudit() {
    return assembly.audit();
  },
  setView({ part, view, channel, wire, effects } = {}) {
    if (part && PARTS.includes(part)) {
      currentPart = part;
      assembly.setPartMode(part);
    }
    if (view && VIEWS_KEYS.includes(view)) currentView = view;
    if (channel !== undefined) currentChannel = channel;
    if (wire !== undefined) wireOverlay = Boolean(wire);
    if (effects !== undefined) effectsOn = Boolean(effects);
    applyCamera(currentPart, currentView);
    syncDisplay();
    if (animActive) applyAnimationFrame(animClip, animTime);
    renderOnce();
  },
  setDisplay({ channel, wire, effects } = {}) {
    if (channel !== undefined) currentChannel = channel;
    if (wire !== undefined) wireOverlay = Boolean(wire);
    if (effects !== undefined) effectsOn = Boolean(effects);
    syncDisplay();
    renderOnce();
  },
  seekAnimation(clipId, seconds) {
    animPlaying = false;
    applyAnimationFrame(clipId, seconds);
    syncDisplay();
    renderOnce();
  },
  restoreStatic(keepCamera = true) {
    restoreStatic({ keepCamera });
    syncDisplay();
    renderOnce();
  },
  setCamera(pos, target, fov) {
    if (fov !== undefined) camera.fov = fov;
    camera.position.set(...pos);
    controls.target.set(...target);
    camera.updateProjectionMatrix();
    controls.update();
    renderOnce();
  },
  async exportGlbBase64() {
    const buf = await exportCleanGlbArrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  },
  openFourView,
  closeFourView,
};

function tick(now) {
  requestAnimationFrame(tick);
  if (animPlaying) {
    const dt = lastFrameStamp ? Math.min(0.05, Math.max(0, (now - lastFrameStamp) / 1000)) : 0;
    lastFrameStamp = now;
    const meta = getClipMeta(animClip);
    let nextT = animTime + dt;
    if (meta.loop) {
      nextT = nextT % meta.duration;
    } else if (nextT >= meta.duration) {
      nextT = meta.duration;
      animPlaying = false;
    }
    applyAnimationFrame(animClip, nextT);
  } else {
    lastFrameStamp = now;
  }

  if (controls.enableDamping) controls.update();
  if (initDone && needsRender) {
    needsRender = false;
    renderOnce();
  }
}
