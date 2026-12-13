import './exhibit.css';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VIEWS } from './specs.js';
import { buildStriderAssembly } from './model.js';
import { setupStudio, createPipeline } from './studio.js';
import { createEmpEffects } from './emp-fx.js';
import { evaluateAnimation, getClipMeta, EMP_TARGET_Z } from './motion.js';
import { createStriderAudio } from './audio.js';
import { surfaceChannels } from './channels.js';
import { mountFourViewReview } from './four-view.js';

const PARTS = ['scene', 'hull', 'chassis'];
const VIEWS_KEYS = ['hero', 'front', 'side', 'rear', 'top', 'screen', 'bay'];

const params = new URLSearchParams(location.search);
const capture = params.get('capture') === '1';
const captureMode = params.get('mode'); // 'blockout' | 'matte' | null
if (capture) document.body.classList.add('capture');

const canvas = document.getElementById('strider');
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

const clipBtns = [...document.querySelectorAll('.clip-tabs button[data-clip]')];
const animPlayBtn = document.getElementById('anim-play');
const animResetBtn = document.getElementById('anim-reset');
const animScrub = document.getElementById('anim-scrub');
const animReadout = document.getElementById('anim-readout');
const animFollowBtn = document.getElementById('anim-follow');
const animAudioBtn = document.getElementById('anim-audio');

const renderer = new T.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: capture,
});
renderer.setPixelRatio(capture ? 1 : Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.96;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;

const scene = new T.Scene();
const camera = new T.PerspectiveCamera(18.5, 1, 0.08, 80);

const studio = setupStudio(scene, renderer);
const assembly = buildStriderAssembly();
scene.add(assembly.root);

const empFx = createEmpEffects(scene);
const audio = createStriderAudio();

const channels = surfaceChannels(scene, assembly.root, camera, studio);
const pipe = createPipeline(renderer, scene, camera, assembly.root);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = !capture;
controls.dampingFactor = 0.08;
controls.minDistance = 1.6;
controls.maxDistance = 18;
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

// 动画状态（默认严格停留在静态参考姿态，与原图 100% 一致）
let animActive = false;
let animClip = 'emp';
let animPlaying = false;
let animTime = 0;
let followCam = true;
let lastFrameStamp = 0;
let lastPhaseLabel = '静态参考';

const baseCamPos = new T.Vector3();
const baseCamTarget = new T.Vector3();
const _empWorldCenter = new T.Vector3();
const _camDir = new T.Vector3();
const _camRight = new T.Vector3();
const _camUp = new T.Vector3();

function recordCameraAnchor() {
  baseCamPos.copy(camera.position);
  baseCamTarget.copy(controls.target);
}

function applyCamera(partMode, viewKey) {
  const preset = (VIEWS[partMode] && VIEWS[partMode][viewKey]) || VIEWS.scene.hero;
  camera.fov = preset.fov;
  camera.position.set(...preset.pos);
  controls.target.set(...preset.target);
  camera.updateProjectionMatrix();
  controls.update();
  recordCameraAnchor();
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
  animFollowBtn.setAttribute('aria-pressed', String(followCam));
  animAudioBtn.setAttribute('aria-pressed', String(audio.isEnabled()));
  canvas.dataset.anim = animActive ? `${animClip}:${animTime.toFixed(2)}` : 'static';
}

function applyAnimationFrame(clipId, seconds, { applyCameraGuide = followCam } = {}) {
  const state = evaluateAnimation(clipId, seconds);
  animActive = true;
  animClip = state.clipId;
  animTime = state.time;
  lastPhaseLabel = state.phaseLabel;

  assembly.applyMotionPose({
    x: state.body.x,
    y: state.body.y,
    z: state.body.z,
    pitch: state.body.pitch,
    yaw: state.body.yaw,
    roll: state.body.roll,
    footTargets: state.footTargets,
    hipPitches: state.hipPitches,
    detach: state.detach,
    hideDock: state.hideDock,
    time: state.time,
    velZ: state.body.velZ,
    crouch: state.body.crouch,
  });

  assembly.materials.setVisualState(state.visuals);

  studio.setMotionState({
    bodyX: state.body.x,
    bodyY: state.body.y,
    bodyZ: state.body.z,
    chinIntensity: state.studio.chinIntensity,
    flashIntensity: state.studio.flashIntensity,
    warmIntensity: state.studio.warmIntensity,
    crouch: state.body.crouch,
  });

  empFx.update({
    time: state.time,
    bodyPos: state.body,
    targetZ: EMP_TARGET_Z,
    ...state.empFx,
  });

  pipe.setBloomBoost(state.studio.bloomBoost);

  // 智能轻跟拍（保持视角方向，平滑跟随行进位移并在 EMP 释放时微拉远与微震；用户手动拖拽时立即让权）
  if (applyCameraGuide && currentPart === 'scene') {
    const cg = state.cameraGuide;
    _camDir.subVectors(baseCamPos, baseCamTarget);
    const baseDist = _camDir.length();
    _camDir.divideScalar(Math.max(0.001, baseDist));
    _camRight.crossVectors(camera.up, _camDir).normalize();
    _camUp.crossVectors(_camDir, _camRight).normalize();

    controls.target.set(
      baseCamTarget.x + cg.shakeX * 0.45,
      baseCamTarget.y + cg.shakeY * 0.45,
      baseCamTarget.z + cg.offsetZ,
    );
    const dist = Math.max(2.2, baseDist + cg.zoomDelta);
    camera.position
      .copy(controls.target)
      .addScaledVector(_camDir, dist)
      .addScaledVector(_camRight, cg.shakeX)
      .addScaledVector(_camUp, cg.shakeY);
    camera.updateMatrixWorld();
    controls.update();
  }

  // 全屏空间折射扭曲中心投影（实时跟随机身核心）
  _empWorldCenter.set(state.body.x, 0.88 + state.body.y, state.body.z - 0.06);
  pipe.setDistortion({
    worldCenter: _empWorldCenter,
    aspect: camera.aspect,
    ...state.distortion,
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
  empFx.reset();
  studio.resetMotionState();
  pipe.setDistortion({});
  pipe.setBloomBoost(0);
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
  empFx.setBeautyVisible(currentChannel === 'beauty' && !captureMode && currentPart === 'scene');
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
  if (animActive) applyAnimationFrame(animClip, animTime, { applyCameraGuide: false });
  needsRender = true;
}

function renderOnce() {
  if (currentChannel === 'depth') channels.updateDepth();
  pipe.composer.render();
  frameCount += 1;
  canvas.dataset.frame = String(frameCount);
}

// === 事件绑定 ===
for (const btn of partBtns) {
  btn.addEventListener('click', () => setPart(btn.dataset.part, true));
}
for (const btn of viewBtns) {
  btn.addEventListener('click', () => {
    currentView = btn.dataset.view;
    applyCamera(currentPart, currentView);
    if (animActive && followCam) {
      applyAnimationFrame(animClip, animTime, { applyCameraGuide: true });
    }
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

for (const btn of clipBtns) {
  btn.addEventListener('click', () => {
    const nextClip = btn.dataset.clip;
    if (nextClip !== animClip) {
      animClip = nextClip;
      animTime = 0;
      if (animActive) {
        applyAnimationFrame(animClip, 0, { applyCameraGuide: followCam });
      } else {
        lastPhaseLabel = '静态参考';
        syncMotionUI();
      }
    }
  });
}

animPlayBtn.addEventListener('click', () => {
  audio.unlock();
  const meta = getClipMeta(animClip);
  if (!animPlaying) {
    if (!animActive || (!meta.loop && animTime >= meta.duration - 0.02)) {
      animTime = 0;
      if (followCam) recordCameraAnchor();
    }
    animPlaying = true;
    lastFrameStamp = performance.now();
    applyAnimationFrame(animClip, animTime, { applyCameraGuide: followCam });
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
  const targetT = Number(animScrub.value);
  if (!animActive && followCam) recordCameraAnchor();
  applyAnimationFrame(animClip, targetT, { applyCameraGuide: followCam });
});

animFollowBtn.addEventListener('click', () => {
  followCam = !followCam;
  if (followCam) {
    if (!animActive) recordCameraAnchor();
    else applyAnimationFrame(animClip, animTime, { applyCameraGuide: true });
  }
  syncMotionUI();
});

animAudioBtn.addEventListener('click', () => {
  const next = !audio.isEnabled();
  audio.setEnabled(next);
  if (next) audio.unlock();
  syncMotionUI();
});

// 用户手动拖拽/滚轮视角时立即让权，绝不和用户抢镜头
controls.addEventListener('start', () => {
  if (animActive && followCam) {
    followCam = false;
    syncMotionUI();
  }
});

controls.addEventListener('change', () => {
  if (!animActive) recordCameraAnchor();
  needsRender = true;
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

window.addEventListener('resize', resize);
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !fourViewModal.hidden) {
    closeFourView();
  } else if (e.key === ' ' && fourViewModal.hidden && document.activeElement?.tagName !== 'BUTTON') {
    e.preventDefault();
    animPlayBtn.click();
  } else if ((e.key === 'r' || e.key === 'R') && fourViewModal.hidden) {
    applyCamera(currentPart, currentView);
    if (animActive && followCam) applyAnimationFrame(animClip, animTime, { applyCameraGuide: true });
    needsRender = true;
  }
});

assembly.setPartMode(currentPart);
applyCamera(currentPart, currentView);
syncDisplay();
syncMotionUI();
resize();
renderOnce();
statusEl.hidden = true;
canvas.dataset.ready = 'true';

if (params.get('fourview') === '1') {
  openFourView();
}

// 调试与验收钩子：支持原地切机位/通道/动画定位与静态复位
window.__STRIDER_DEBUG__ = {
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
      followCam,
      cameraPos: camera.position.toArray().map(n => Number(n.toFixed(4))),
      target: controls.target.toArray().map(n => Number(n.toFixed(4))),
      fov: camera.fov,
    };
  },
  setView({ part, view, channel, wire, effects } = {}) {
    if (part && PARTS.includes(part)) {
      currentPart = part;
      assembly.setPartMode(part);
    }
    if (view && VIEWS_KEYS.includes(view)) {
      currentView = view;
    }
    if (channel !== undefined) currentChannel = channel;
    if (wire !== undefined) wireOverlay = Boolean(wire);
    if (effects !== undefined) effectsOn = Boolean(effects);
    applyCamera(currentPart, currentView);
    syncDisplay();
    if (animActive) applyAnimationFrame(animClip, animTime, { applyCameraGuide: followCam });
    renderOnce();
  },
  setDisplay({ channel, wire, effects } = {}) {
    if (channel !== undefined) currentChannel = channel;
    if (wire !== undefined) wireOverlay = Boolean(wire);
    if (effects !== undefined) effectsOn = Boolean(effects);
    syncDisplay();
    if (animActive) {
      // 保持当前镜头矩阵不动，仅刷新渲染通道与变形线框
      applyAnimationFrame(animClip, animTime, { applyCameraGuide: false });
    }
    renderOnce();
  },
  seekAnimation(clipId, seconds, { follow = true } = {}) {
    animPlaying = false;
    followCam = Boolean(follow);
    if (!animActive) recordCameraAnchor();
    applyAnimationFrame(clipId, seconds, { applyCameraGuide: followCam });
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
    recordCameraAnchor();
    renderOnce();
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
    const prevT = animTime;
    let nextT = animTime + dt;
    if (meta.loop) {
      nextT = nextT % meta.duration;
    } else if (nextT >= meta.duration) {
      nextT = meta.duration;
      animPlaying = false;
    }
    audio.updatePlayback(animClip, prevT, nextT);
    applyAnimationFrame(animClip, nextT, { applyCameraGuide: followCam });
  } else {
    lastFrameStamp = now;
  }

  if (controls.enableDamping) controls.update();
  if (needsRender) {
    needsRender = false;
    renderOnce();
  }
}
requestAnimationFrame(tick);
