import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createBlockout, createWalker } from './model.js';
import { createPipeline, setupStudio } from './studio.js';
import { surfaceChannels } from './channels.js';
import { applyWalkerPose, CLIPS, restoreStaticPose } from './motion.js';
import { sampleTourCamera } from './camera-motion.js';
import { createWalkerFx } from './fx.js';
import { createWalkerAudio } from './audio.js';
import { DEFAULT_THEME_ID, resolveThemeId, WALKER_THEMES } from './themes.js';
import './exhibit.css';

const canvas = document.querySelector('#walker');
const status = document.querySelector('#status');
const params = new URLSearchParams(location.search);
const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
const isCapture = params.has('capture');
if (isCapture) document.body.classList.add('capture');
const themeId = resolveThemeId(params.get('theme') ?? hashParams.get('theme') ?? canvas.dataset.defaultTheme);
const themeInfo = WALKER_THEMES[themeId];
const showPicker = !isCapture && (params.has('picker') || canvas.dataset.themePicker === '1');
document.documentElement.dataset.theme = themeInfo.ui;
if (showPicker || themeId !== DEFAULT_THEME_ID) {
  const titleSpan = document.querySelector('header h1 span');
  if (titleSpan) titleSpan.textContent = themeId === 'original' ? '四足机甲 · N5 原版' : `四足机甲 · ${themeInfo.code} ${themeInfo.name}`;
}

const REF_W = 1024;
const REF_H = 651;

function start() {
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.01;
  renderer.outputColorSpace = T.SRGBColorSpace;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(23.4, REF_W / REF_H, 0.1, 100);
  camera.layers.enable(1);

  const matte = params.get('mode') === 'matte';
  const blockout = matte || params.get('mode') === 'blockout';
  const rig = blockout ? null : createWalker({ theme: themeId });
  const walker = rig?.root ?? createBlockout();
  const subjects = new T.Group();
  subjects.add(walker);
  scene.add(subjects);

  let updateContacts;
  if (matte) {
    scene.background = new T.Color(0x000000);
    scene.overrideMaterial = new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  } else {
    updateContacts = setupStudio(scene, renderer, themeId);
  }

  const fx = blockout ? null : createWalkerFx(scene);
  const footPoint = new T.Vector3();
  const audio = blockout ? null : createWalkerAudio(({ leg }) => {
    const distances = rig.legs.map(item => item.footGroup.getWorldPosition(footPoint).distanceTo(camera.position));
    rig.legs[leg].footGroup.getWorldPosition(footPoint).project(camera);
    return { pan: T.MathUtils.clamp(footPoint.x * 0.75, -0.8, 0.8), near: distances[leg] < distances.reduce((a, b) => a + b) / 4 };
  });
  const post = createPipeline(renderer, scene, camera, subjects);
  const surfaces = surfaceChannels(scene, subjects, camera);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = false;
  controls.enablePan = true;
  controls.rotateSpeed = 0.68;
  controls.zoomSpeed = 0.85;
  controls.minDistance = 3.2;
  controls.maxDistance = 18;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.minPolarAngle = Math.PI * 0.05;

  const views = {
    hero: { eye: [6.02, 5.92, 4.88], target: [-0.20, 1.12, -0.02], focal: 1575, shiftX: 0, shiftY: 0 },
    front: { eye: [0, 1.45, 9.4], target: [0, 1.28, 0], focal: 1450, shiftX: 0, shiftY: 0 },
    side: { eye: [9.6, 1.48, -0.10], target: [0, 1.30, -0.10], focal: 1450, shiftX: 0, shiftY: 0 },
    rear: { eye: [-5.1, 3.8, -7.8], target: [0, 1.28, -0.10], focal: 1380, shiftX: 0, shiftY: 0 },
    top: { eye: [0, 11.2, 0.3], target: [0, 1.20, -0.10], focal: 1400, shiftX: 0, shiftY: 0 },
    deploy: { eye: [3.4, 2.75, 4.6], target: [0.35, 1.85, 0.25], focal: 1500, shiftX: 0, shiftY: 0 },
    fire: { eye: [3.85, 1.92, 6.95], target: [-0.25, 2.05, 0.85], focal: 1500, shiftX: 0, shiftY: 0 },
  };

  let projection = views.hero;
  let effects = params.get('effects') !== 'off';
  let channel = 'beauty';
  let overlay = !blockout && params.get('wire') === '1';
  let queued = false;
  let frames = 0;
  let lastW = 0;
  let lastH = 0;

  // 常规浏览从完整流程开始，截图和白模默认使用参考姿态。
  const reqClip = params.get('clip') ?? hashParams.get('clip') ?? canvas.dataset.defaultClip;
  const reqTime = params.has('time') ? Number(params.get('time')) : null;
  let clip = blockout
    ? 'static'
    : Object.hasOwn(CLIPS, reqClip)
      ? reqClip
      : isCapture
        ? 'static'
        : 'sequence';
  let clipTime = Number.isFinite(reqTime) ? T.MathUtils.clamp(reqTime, 0, CLIPS[clip].duration) : 0;
  let playing = clip !== 'static' && !isCapture && reqTime === null;
  let tourLocked = CLIPS[clip].hasCamera && !Object.hasOwn(views, params.get('view'));
  let phaseLabel = '静态参考';
  let lastStamp = 0;

  const selectChannel = document.querySelector('#channel');
  const wireBtn = document.querySelector('#wire');
  const effectsBtn = document.querySelector('#effects');
  const hintEl = document.querySelector('#channel-hint');
  const topControls = document.querySelector('#top-controls');
  const soundBtn = document.querySelector('#sound-toggle');
  const clipSelect = document.querySelector('#motion-clip');
  const playerEl = document.querySelector('#motion-player');
  const resumeBtn = document.querySelector('#resume-tour');
  const playBtn = document.querySelector('#motion-play');
  const timeInput = document.querySelector('#motion-time');
  const clockEl = document.querySelector('#motion-clock');
  const phaseEl = document.querySelector('#motion-phase');
  const resetBtn = document.querySelector('#motion-reset');

  function updateProjection(w, h) {
    const scale = Math.min(w / REF_W, h / REF_H);
    camera.aspect = w / h;
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(h / (2 * projection.focal * scale)));
    if (projection.shiftX || projection.shiftY) {
      camera.setViewOffset(w, h, projection.shiftX * scale, projection.shiftY * scale, w, h);
    } else {
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
  }

  function applyTourCamera(t) {
    const shot = sampleTourCamera(clip, t);
    if (canvas.dataset.view !== clip) {
      canvas.dataset.view = clip;
      for (const btn of document.querySelectorAll('nav [data-view]')) btn.setAttribute('aria-pressed', 'false');
    }
    camera.position.fromArray(shot.eye);
    controls.target.fromArray(shot.target);
    controls.update();
    projection = views.hero;
    if (lastW && lastH) updateProjection(lastW, lastH);
  }

  function syncSoundUi() {
    if (!audio || !soundBtn) return;
    if (audio.isMuted()) {
      soundBtn.firstChild.textContent = '音效已关';
      soundBtn.setAttribute('aria-pressed', 'false');
    } else if (audio.isUnlocked()) {
      soundBtn.firstChild.textContent = '音效已开';
      soundBtn.setAttribute('aria-pressed', 'true');
    } else {
      soundBtn.firstChild.textContent = '点击开音效';
      soundBtn.setAttribute('aria-pressed', 'false');
    }
  }

  function syncMotionUi() {
    const info = CLIPS[clip];
    clipSelect.value = clip;
    playerEl.hidden = clip === 'static' || blockout;
    resumeBtn.hidden = !info.hasCamera || tourLocked;
    phaseEl.textContent = phaseLabel || info.label;
    timeInput.max = String(info.duration || 1);
    timeInput.value = clipTime.toFixed(2);
    clockEl.textContent = `${clipTime.toFixed(1)}s / ${info.duration.toFixed(1)}s`;
    playBtn.textContent = playing ? '暂停' : '播放';
    canvas.dataset.clip = clip;
  }

  function updatePose() {
    if (tourLocked) applyTourCamera(clipTime);
    phaseLabel = applyWalkerPose(rig, clip, clipTime, fx, camera);
    audio?.update(clip, clipTime, playing);
    syncMotionUi();
  }

  function draw(now) {
    queued = false;
    if (playing && rig && clip !== 'static') {
      const dt = lastStamp ? (now - lastStamp) / 1000 : 0;
      lastStamp = now;
      const dur = CLIPS[clip].duration;
      clipTime = (clipTime + dt) % dur;
      updatePose();
      if (clip !== 'idle' || frames % 3 === 0) renderer.shadowMap.needsUpdate = true;
    } else {
      lastStamp = 0;
    }
    if (rig) updateContacts?.(rig);
    if (channel === 'depth') surfaces.updateDepth();
    post.composer.render();
    canvas.dataset.frame = String(++frames);
    canvas.dataset.ready = 'true';
    status.hidden = true;
    if (playing && clip !== 'static') invalidate();
  }

  function invalidate() {
    if (!queued) {
      queued = true;
      requestAnimationFrame(draw);
    }
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    updateProjection(w, h);
    if (w !== lastW || h !== lastH) {
      lastW = w;
      lastH = h;
      renderer.setSize(w, h, false);
      post.composer.setSize(w, h);
    }
    invalidate();
  }

  function chooseView(name) {
    if (!Object.hasOwn(views, name)) return;
    tourLocked = false;
    projection = views[name];
    camera.position.fromArray(projection.eye);
    controls.target.fromArray(projection.target);
    controls.update();
    for (const btn of document.querySelectorAll('[data-view]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.view === name));
    }
    canvas.dataset.view = name;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w && h) {
      if (w !== lastW || h !== lastH) resize();
      else {
        updateProjection(w, h);
        invalidate();
      }
    }
    syncMotionUi();
  }

  function releaseTour() {
    if (!tourLocked) return;
    tourLocked = false;
    canvas.dataset.view = 'free';
    for (const btn of document.querySelectorAll('[data-view]')) btn.setAttribute('aria-pressed', 'false');
    syncMotionUi();
  }

  controls.addEventListener('start', releaseTour);
  controls.addEventListener('change', invalidate);

  document.querySelector('nav').addEventListener('click', e => {
    const btn = e.target.closest('[data-view]');
    if (btn) chooseView(btn.dataset.view);
  });

  resumeBtn.addEventListener('click', () => {
    if (!CLIPS[clip].hasCamera) return;
    tourLocked = true;
    applyTourCamera(clipTime);
    syncMotionUi();
    invalidate();
  });

  function applyDisplay() {
    const beautyLike = channel === 'beauty' || channel === 'clay';
    const wireOnly = channel === 'wire';
    post.configure(channel, effects && !blockout, overlay);
    effectsBtn.disabled = !beautyLike || blockout;
    effectsBtn.setAttribute('aria-pressed', String(beautyLike && effects && !blockout));
    wireBtn.disabled = wireOnly || blockout;
    wireBtn.setAttribute('aria-pressed', String(overlay || wireOnly));
    canvas.dataset.channel = channel;
    canvas.dataset.wire = String(overlay || wireOnly);
    hintEl.textContent = selectChannel.selectedOptions[0]?.dataset.hint || '';
    hintEl.hidden = !hintEl.textContent;
    invalidate();
  }

  function changeChannel() {
    const prev = channel;
    channel = selectChannel.value;
    surfaces.select(channel);
    if ((channel === 'beauty' || channel === 'clay') && prev !== channel) renderer.shadowMap.needsUpdate = true;
    applyDisplay();
  }

  function selectClip(nextClip, autoPlay = true, atTime = 0) {
    audio?.stopAll();
    clip = nextClip;
    clipTime = atTime;
    playing = clip !== 'static' && autoPlay;
    lastStamp = 0;
    tourLocked = CLIPS[clip].hasCamera;
    if (clip === 'static') {
      restoreStaticPose(rig, fx);
      phaseLabel = '静态参考';
      chooseView('hero');
    } else {
      if (clip === 'deploy' || clip === 'fire') chooseView(clip);
      updatePose();
    }
    renderer.shadowMap.needsUpdate = true;
    syncMotionUi();
    invalidate();
  }

  clipSelect.addEventListener('change', () => selectClip(clipSelect.value, true, 0));

  playBtn.addEventListener('click', () => {
    playing = !playing;
    lastStamp = 0;
    if (!playing) audio?.stopAll();
    syncMotionUi();
    invalidate();
  });

  timeInput.addEventListener('input', () => {
    playing = false;
    audio?.stopAll();
    clipTime = Number(timeInput.value);
    updatePose();
    renderer.shadowMap.needsUpdate = true;
    invalidate();
  });

  resetBtn.addEventListener('click', () => selectClip('static', false, 0));

  selectChannel.addEventListener('change', changeChannel);
  wireBtn.addEventListener('click', () => {
    overlay = !overlay;
    applyDisplay();
  });
  effectsBtn.addEventListener('click', () => {
    effects = !effects;
    applyDisplay();
  });

  // 首次用户交互自动解锁 Web Audio，点音效按钮则自由切换静音/开启
  let autoUnlockDone = false;
  async function tryAutoUnlock() {
    if (autoUnlockDone || !audio) return;
    autoUnlockDone = true;
    autoUnlockDone = await audio.unlock();
    syncSoundUi();
  }
  if (audio) {
    const unlockOutsideButton = event => {
      if (!soundBtn.contains(event.target)) tryAutoUnlock();
    };
    window.addEventListener('pointerdown', unlockOutsideButton, { capture: true });
    window.addEventListener('keydown', unlockOutsideButton, { capture: true });
    document.addEventListener('visibilitychange', () => {
      lastStamp = 0;
      audio.stopAll();
      if (!document.hidden) invalidate();
    });
    soundBtn.addEventListener('click', async () => {
      autoUnlockDone = true;
      if (!audio.isUnlocked()) {
        await audio.unlock();
        audio.setMuted(false);
      } else {
        audio.setMuted(!audio.isMuted());
      }
      syncSoundUi();
    });
  }

  canvas.addEventListener('keydown', e => {
    if (e.key.toLowerCase() === 'r') {
      if (CLIPS[clip].hasCamera) {
        tourLocked = true;
        applyTourCamera(clipTime);
        syncMotionUi();
        invalidate();
      } else {
        chooseView('hero');
      }
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-'].includes(e.key)) return;
    e.preventDefault();
    releaseTour();
    const sphere = new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    if (e.key === 'ArrowLeft') sphere.theta -= 0.06;
    if (e.key === 'ArrowRight') sphere.theta += 0.06;
    if (e.key === 'ArrowUp') sphere.phi -= 0.05;
    if (e.key === 'ArrowDown') sphere.phi += 0.05;
    if (['+', '=', '-'].includes(e.key)) sphere.radius *= e.key === '-' ? 1.08 : 1 / 1.08;
    sphere.phi = T.MathUtils.clamp(sphere.phi, controls.minPolarAngle, controls.maxPolarAngle);
    sphere.radius = T.MathUtils.clamp(sphere.radius, controls.minDistance, controls.maxDistance);
    camera.position.setFromSpherical(sphere).add(controls.target);
    controls.update();
    invalidate();
  });

  window.__walkerDebug = {
    camera,
    controls,
    rig,
    walker,
    scene,
    fx,
    audio,
    views,
    chooseView,
    seek(c, t) {
      playing = false;
      clip = c;
      clipTime = t;
      tourLocked = CLIPS[c].hasCamera;
      updatePose();
      renderer.shadowMap.needsUpdate = true;
      invalidate();
    },
  };

  const reqChannel = params.get('channel');
  if (!blockout && [...selectChannel.options].some(o => o.value === reqChannel)) selectChannel.value = reqChannel;
  selectChannel.disabled = blockout;
  if (blockout) topControls.hidden = true;
  changeChannel();

  const initView = params.get('view');
  if (Object.hasOwn(views, initView)) {
    chooseView(initView);
  } else if (tourLocked) {
    applyTourCamera(clipTime);
  } else if (clip === 'deploy' || clip === 'fire') {
    chooseView(clip);
  } else {
    chooseView('hero');
  }

  if (clip !== 'static') {
    updatePose();
  } else {
    restoreStaticPose(rig, fx);
    syncMotionUi();
  }
  syncSoundUi();
  if (showPicker) {
    const bar = document.createElement('aside');
    bar.id = 'theme-switcher';
    bar.setAttribute('aria-label', '外观配色方案切换');
    const order = ['bio-escort-dark', 'bio-escort-bay', 'bio-tactical-dark', 'bio-hazmat-bay', 'original'];
    for (const id of order) {
      const info = WALKER_THEMES[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.themeId = id;
      btn.setAttribute('aria-pressed', String(id === themeId));
      btn.title = info.tagline;
      btn.textContent = id === 'original' ? '原版薄荷绿' : `${info.code} · ${info.name.split(' · ')[0]}`;
      btn.addEventListener('click', () => {
        if (id === themeId) return;
        const nextHash = new URLSearchParams(location.hash.replace(/^#/, ''));
        nextHash.set('theme', id);
        if (clip !== 'static') nextHash.set('clip', clip);
        location.hash = nextHash.toString();
        location.reload();
      });
      bar.append(btn);
    }
    const desc = document.createElement('p');
    desc.className = 'theme-desc';
    desc.textContent = themeInfo.tagline;
    bar.append(desc);
    document.querySelector('main')?.append(bar);
  }
  new ResizeObserver(resize).observe(canvas);
}

try {
  start();
} catch (error) {
  status.hidden = false;
  status.textContent = '三维展台加载失败，请检查浏览器的 WebGL 2 支持后刷新。';
  console.error(error);
}
