import './exhibit.css';

import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CAMERAS } from './specs.js';
import { createDuskheadMaterials } from './materials.js';
import { buildDuskheadScene } from './model.js';
import { createDuskheadStudio } from './studio.js';
import {
  auditScene,
  verifyBridgeArchClearance,
  verifyHeroAnchorReprojection,
  verifyArchitecturalPlumbAndSymmetry,
  verifyBirdFlightTrajectories,
} from './geometry-audit.mjs';

const canvas = document.getElementById('duskhead');
const statusEl = document.getElementById('status');
const auditPill = document.getElementById('audit-pill');
const channelHint = document.getElementById('channel-hint');
const channelSelect = document.getElementById('channel');
const painterlySelect = document.getElementById('painterly');
const wireBtn = document.getElementById('wire');
const aoBtn = document.getElementById('effects');
const playBtn = document.getElementById('play-toggle');
const resetStaticBtn = document.getElementById('reset-static');
const viewButtons = Array.from(document.querySelectorAll('button[data-view]'));

const params = new URLSearchParams(window.location.search);
const captureMode = params.get('capture') === '1';
const orthoView = ['front', 'side', 'back', 'top'].includes(params.get('ortho')) ? params.get('ortho') : null;
const initialView = CAMERAS[params.get('view')] ? params.get('view') : 'hero';
const initialChannel = params.get('channel') || 'beauty';
const initialPainterly = ['soft', 'strong', 'off'].includes(params.get('painterly')) ? params.get('painterly') : 'soft';
const initialWire = params.get('wire') === '1';
const initialCaptureStyle = params.get('mode') || null;
const hasFixedTime = params.has('t');
const initialTime = hasFixedTime ? Number(params.get('t')) || 0 : 0;

if (captureMode) {
  document.body.classList.add('is-capture');
}

const renderer = new T.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: captureMode,
});
renderer.setPixelRatio(captureMode ? 1 : Math.min(window.devicePixelRatio || 1, 2));

const scene = new T.Scene();
const materialBundle = createDuskheadMaterials();
const assembly = buildDuskheadScene(materialBundle.mats);
scene.add(assembly.root);

// =========================================================================
// 分支 A：纯正交四视图建筑防畸变审阅模式（?capture=1&ortho=front|side|back|top）
// 使用真实 OrthographicCamera 仅展示建筑群实体，零透视、零厚涂滤镜，用于严格检验铅垂度与屋顶对称性！
// =========================================================================
if (orthoView) {
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  scene.background = new T.Color('#dfe8ec');

  // 仅保留建筑总成（隐藏草坡、远山、海面与雾片，让建筑基座、对称屋脊与铅垂塔身彻底一目了然）
  assembly.parts.terrain.visible = false;
  assembly.parts.foliage.visible = false;
  assembly.parts.story.visible = false;

  const hemi = new T.HemisphereLight('#eef8ff', '#5c6e72', 1.45);
  scene.add(hemi);
  const key = new T.DirectionalLight('#fff7eb', 1.55);
  key.position.set(36, 48, 28);
  scene.add(key);
  const fill = new T.DirectionalLight('#bfe0f0', 0.9);
  fill.position.set(-34, 24, -30);
  scene.add(fill);

  // 包围盒定标：Tavern + Gatehouse 建筑群中心
  assembly.root.updateWorldMatrix(true, true);
  const bBox = new T.Box3();
  bBox.expandByObject(assembly.parts.tavern);
  bBox.expandByObject(assembly.parts.gatehouse);
  const center = bBox.getCenter(new T.Vector3());
  const size = bBox.getSize(new T.Vector3());

  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const aspect = w / h;
  let halfH;
  if (orthoView === 'top') {
    // 正俯视屏幕纵轴对应世界 Z 跨度（约 48m），横轴对应世界 X 跨度（约 30m）
    halfH = Math.max(size.z * 0.58, (size.x * 0.62) / aspect);
  } else if (orthoView === 'side') {
    // 右侧视屏幕横轴对应世界 Z 跨度，纵轴对应世界 Y 高度
    halfH = Math.max(size.y * 0.66, (size.z * 0.56) / aspect);
  } else {
    // 正视/背视屏幕横轴对应世界 X 跨度，纵轴对应世界 Y 高度
    halfH = Math.max(size.y * 0.66, (size.x * 0.6) / aspect);
  }
  const halfW = halfH * aspect;

  const orthoCam = new T.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.5, 260);
  const dist = 85;
  if (orthoView === 'front') {
    orthoCam.position.set(center.x, center.y, center.z + dist);
  } else if (orthoView === 'back') {
    orthoCam.position.set(center.x, center.y, center.z - dist);
  } else if (orthoView === 'side') {
    orthoCam.position.set(center.x + dist, center.y, center.z);
  } else {
    // top 正俯视图
    orthoCam.position.set(center.x, center.y + dist, center.z + 0.01);
  }
  orthoCam.lookAt(center);
  orthoCam.updateProjectionMatrix();

  renderer.setSize(w, h, false);
  renderer.render(scene, orthoCam);
  canvas.dataset.ready = 'true';
  canvas.dataset.ortho = orthoView;
  if (statusEl) statusEl.hidden = true;
} else {
  // =========================================================================
  // 分支 B：主互动展台与透视/建筑移轴渲染模式
  // =========================================================================
  const heroSpec = CAMERAS[initialView];
  const camera = new T.PerspectiveCamera(
    heroSpec.fov,
    Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight),
    0.35,
    1200,
  );
  camera.position.set(...heroSpec.position);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !captureMode;
  controls.dampingFactor = 0.065;
  controls.target.set(...heroSpec.target);
  controls.minDistance = 4.0;
  controls.maxDistance = 145.0;
  controls.maxPolarAngle = Math.PI * 0.54;
  controls.update();

  const studio = createDuskheadStudio(renderer, scene, camera, assembly.root, {
    onAtmosphereTime: seconds => materialBundle.setTime(seconds),
  });

  // 状态管理
  let currentView = initialView;
  let currentChannel = initialChannel;
  let currentPainterly = initialPainterly;
  let currentShiftY = heroSpec.shiftY || 0;
  let wireEnabled = initialWire;
  let aoEnabled = true;
  let isPlaying = !captureMode && !hasFixedTime;
  let simTime = initialTime;
  let lastFrameMs = performance.now();
  let cameraTween = null;
  let shiftReleaseTween = null;

  function applyCameraShift(shiftY) {
    currentShiftY = shiftY;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    if (Math.abs(shiftY) > 1e-4) {
      camera.setViewOffset(w, h, 0, shiftY * h, w, h);
    } else {
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
  }

  function applyViewImmediate(viewKey) {
    const spec = CAMERAS[viewKey] || CAMERAS.hero;
    currentView = viewKey;
    cameraTween = null;
    shiftReleaseTween = null;
    camera.fov = spec.fov;
    camera.position.set(...spec.position);
    controls.target.set(...spec.target);
    applyCameraShift(spec.shiftY || 0);
    controls.update();
    canvas.dataset.view = viewKey;
    for (const btn of viewButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.view === viewKey));
    }
  }

  function transitionToView(viewKey) {
    if (captureMode) {
      applyViewImmediate(viewKey);
      return;
    }
    const spec = CAMERAS[viewKey];
    if (!spec) return;
    currentView = viewKey;
    shiftReleaseTween = null;
    canvas.dataset.view = viewKey;
    for (const btn of viewButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.view === viewKey));
    }
    cameraTween = {
      startMs: performance.now(),
      durationMs: 720,
      fromPos: camera.position.clone(),
      toPos: new T.Vector3(...spec.position),
      fromTarget: controls.target.clone(),
      toTarget: new T.Vector3(...spec.target),
      fromFov: camera.fov,
      toFov: spec.fov,
      fromShiftY: currentShiftY,
      toShiftY: spec.shiftY || 0,
    };
  }

  function setChannelState(ch) {
    currentChannel = ch;
    studio.setChannel(ch, initialCaptureStyle);
    canvas.dataset.channel = ch;
    if (channelSelect) channelSelect.value = ch;
    if (channelHint && channelSelect) {
      const opt = channelSelect.selectedOptions[0];
      const hint = opt?.dataset?.hint || '';
      channelHint.textContent = hint;
      channelHint.hidden = !hint;
    }
  }

  function setPainterlyState(preset) {
    currentPainterly = preset;
    studio.setPainterlyPreset(preset);
    canvas.dataset.painterly = preset;
    if (painterlySelect) painterlySelect.value = preset;
  }

  function setWireState(enabled) {
    wireEnabled = Boolean(enabled);
    studio.setWireOverlay(wireEnabled);
    canvas.dataset.wire = String(wireEnabled);
    wireBtn?.setAttribute('aria-pressed', String(wireEnabled));
  }

  function setAoState(enabled) {
    aoEnabled = Boolean(enabled);
    studio.setAoEnabled(aoEnabled);
    aoBtn?.setAttribute('aria-pressed', String(aoEnabled));
  }

  function updatePlayUi() {
    if (playBtn) {
      playBtn.setAttribute('aria-pressed', String(isPlaying));
      playBtn.textContent = isPlaying ? '暂停氛围' : '播放氛围';
    }
    canvas.dataset.playing = String(isPlaying);
  }

  function resetToStaticReference() {
    isPlaying = false;
    simTime = 0;
    assembly.updateMotion(0, camera);
    studio.updateAtmosphere(0);
    updatePlayUi();
    applyViewImmediate('hero');
  }

  for (const btn of viewButtons) {
    btn.addEventListener('click', () => transitionToView(btn.dataset.view));
  }
  channelSelect?.addEventListener('change', () => setChannelState(channelSelect.value));
  painterlySelect?.addEventListener('change', () => setPainterlyState(painterlySelect.value));
  wireBtn?.addEventListener('click', () => setWireState(!wireEnabled));
  aoBtn?.addEventListener('click', () => setAoState(!aoEnabled));
  playBtn?.addEventListener('click', () => {
    isPlaying = !isPlaying;
    lastFrameMs = performance.now();
    updatePlayUi();
  });
  resetStaticBtn?.addEventListener('click', () => resetToStaticReference());

  // 手动拖拽进入自由环绕时：中止自动运镜，并平滑将建筑移轴归零，保证 360° 自由浏览零手感偏差！
  controls.addEventListener('start', () => {
    cameraTween = null;
    if (Math.abs(currentShiftY) > 1e-4) {
      shiftReleaseTween = {
        startMs: performance.now(),
        durationMs: 360,
        fromShiftY: currentShiftY,
      };
    }
  });

  window.addEventListener('keydown', event => {
    if (event.target?.tagName === 'SELECT' || event.target?.tagName === 'INPUT') return;
    if (event.key === 'r' || event.key === 'R') {
      transitionToView('hero');
    } else if (event.key === ' ') {
      event.preventDefault();
      isPlaying = !isPlaying;
      lastFrameMs = performance.now();
      updatePlayUi();
    }
  });

  function handleResize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    camera.aspect = width / height;
    applyCameraShift(currentShiftY);
    renderer.setSize(width, height, false);
    studio.setSize(width, height);
  }
  window.addEventListener('resize', handleResize);

  // 初始化机位、通道、厚涂风格、尺寸与实时审计摘要
  applyViewImmediate(initialView);
  setWireState(initialWire);
  setPainterlyState(initialPainterly);
  setChannelState(initialChannel);
  setAoState(aoEnabled);
  updatePlayUi();
  handleResize();

  assembly.updateMotion(simTime, camera);
  studio.updateAtmosphere(simTime);

  const auditReport = auditScene(assembly.root, { budget: [45000, 280000] });
  const archAudit = verifyBridgeArchClearance(assembly.parts.gatehouse);
  const plumbAudit = verifyArchitecturalPlumbAndSymmetry(assembly.root);
  const reprojAudit = verifyHeroAnchorReprojection();
  const birdAudit = verifyBirdFlightTrajectories(assembly.root);

  if (auditPill) {
    const ok = auditReport.allPass && archAudit.pass && plumbAudit.pass && reprojAudit.allPass && birdAudit.pass;
    auditPill.textContent = ok
      ? `零畸变审计通过 · ${(auditReport.visibleTris / 1000).toFixed(1)}k 面 · 移轴平视 · 桥洞 ${archAudit.measuredClearance.toFixed(1)}m`
      : `审计待检 · ${(auditReport.visibleTris / 1000).toFixed(1)}k 面`;
    auditPill.dataset.ok = String(ok);
  }

  let birdTrailOverlay = null;
  function ensureBirdTrailOverlay() {
    if (birdTrailOverlay) return birdTrailOverlay;
    const birdsGroup = assembly.root.getObjectByName('Story_Birds');
    const curves = birdsGroup?.userData?.flightCurves;
    if (!curves) return null;
    const g = new T.Group();
    g.name = 'Debug_BirdTrails';
    const addCurveLine = (curve, colorHex) => {
      const pts = curve.getSpacedPoints(120);
      pts.push(pts[0].clone());
      const geo = new T.BufferGeometry().setFromPoints(pts);
      const mat = new T.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.85, depthTest: true });
      const line = new T.Line(geo, mat);
      line.userData.skipWireframe = true;
      line.userData.skipGtao = true;
      g.add(line);
    };
    addCurveLine(curves.hero, '#ffd06b');
    addCurveLine(curves.offshore, '#7cf2ff');
    g.visible = false;
    scene.add(g);
    birdTrailOverlay = g;
    return g;
  }

  window.__DUSKHEAD_DEBUG__ = {
    getState: () => ({
      view: currentView,
      channel: currentChannel,
      painterly: currentPainterly,
      shiftY: Number(currentShiftY.toFixed(4)),
      wire: wireEnabled,
      playing: isPlaying,
      time: Number(simTime.toFixed(4)),
      cameraPosition: camera.position.toArray().map(v => Number(v.toFixed(4))),
      cameraTarget: controls.target.toArray().map(v => Number(v.toFixed(4))),
      fov: camera.fov,
    }),
    setView: key => {
      applyViewImmediate(key);
      assembly.updateMotion(simTime, camera);
      studio.render();
    },
    setCustomCamera: (pos, target, fov = 36) => {
      cameraTween = null;
      shiftReleaseTween = null;
      camera.fov = fov;
      camera.position.set(pos[0], pos[1], pos[2]);
      controls.target.set(target[0], target[1], target[2]);
      applyCameraShift(0);
      controls.update();
      assembly.updateMotion(simTime, camera);
      studio.render();
    },
    focusBird: (birdIndex = 1, timeSeconds = 0, offset = [1.45, 0.58, 1.45], fov = 34) => {
      isPlaying = false;
      simTime = Number(timeSeconds) || 0;
      updatePlayUi();
      assembly.updateMotion(simTime, camera);
      const bird = assembly.root.getObjectByName(`Story_Bird_${birdIndex}`);
      if (!bird) return null;
      bird.updateWorldMatrix(true, false);
      const bp = bird.getWorldPosition(new T.Vector3());
      cameraTween = null;
      shiftReleaseTween = null;
      camera.fov = fov;
      camera.position.set(bp.x + offset[0], bp.y + offset[1], bp.z + offset[2]);
      controls.target.copy(bp);
      applyCameraShift(0);
      controls.update();
      studio.updateAtmosphere(simTime);
      studio.render();
      return bp.toArray();
    },
    setBirdTrailsVisible: visible => {
      const overlay = ensureBirdTrailOverlay();
      if (overlay) overlay.visible = Boolean(visible);
      studio.render();
    },
    setPainterly: preset => {
      setPainterlyState(preset);
      studio.render();
    },
    setTime: seconds => {
      isPlaying = false;
      simTime = Number(seconds) || 0;
      updatePlayUi();
      assembly.updateMotion(simTime, camera);
      studio.updateAtmosphere(simTime);
      studio.render();
    },
    setChannel: (ch, mode = null) => {
      currentChannel = ch;
      studio.setChannel(ch, mode);
      canvas.dataset.channel = ch;
      studio.render();
    },
    setWire: enabled => {
      setWireState(enabled);
      studio.render();
    },
    getAudit: () => ({ auditReport, archAudit, plumbAudit, reprojAudit, birdAudit }),
  };

  function tick(nowMs) {
    const dt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    if (cameraTween) {
      const p = Math.min(1, (nowMs - cameraTween.startMs) / cameraTween.durationMs);
      const e = 1 - Math.pow(1 - p, 3);
      camera.position.lerpVectors(cameraTween.fromPos, cameraTween.toPos, e);
      controls.target.lerpVectors(cameraTween.fromTarget, cameraTween.toTarget, e);
      camera.fov = cameraTween.fromFov + (cameraTween.toFov - cameraTween.fromFov) * e;
      applyCameraShift(cameraTween.fromShiftY + (cameraTween.toShiftY - cameraTween.fromShiftY) * e);
      if (p >= 1) cameraTween = null;
    } else if (shiftReleaseTween) {
      const p = Math.min(1, (nowMs - shiftReleaseTween.startMs) / shiftReleaseTween.durationMs);
      const e = 1 - Math.pow(1 - p, 3);
      applyCameraShift(shiftReleaseTween.fromShiftY * (1 - e));
      if (p >= 1) shiftReleaseTween = null;
    }

    if (isPlaying) {
      simTime += dt;
    }

    controls.update();
    assembly.updateMotion(simTime, camera);
    studio.updateAtmosphere(simTime);
    studio.render();

    if (canvas.dataset.ready !== 'true') {
      canvas.dataset.ready = 'true';
      if (statusEl) statusEl.hidden = true;
    }

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
}
