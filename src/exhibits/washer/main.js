import './exhibit.css';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { CAMERA_VIEWS } from './specs.js';
import { buildWasherAssembly } from './model.js';
import { setupStudio, createPipeline } from './studio.js';
import { surfaceChannels } from './channels.js';
import { mountFourViewReview } from './four-view.js';

const params = new URLSearchParams(location.search);
const capture = params.get('capture') === '1';
const captureMode = params.get('mode'); // 'blockout' | 'matte' | null
if (capture) document.body.classList.add('capture');

const canvas = document.getElementById('washer');
const statusEl = document.getElementById('status');
const auditPill = document.getElementById('audit-pill');
const channelSelect = document.getElementById('channel');
const channelHint = document.getElementById('channel-hint');
const wireBtn = document.getElementById('wire');
const effectsBtn = document.getElementById('effects');
const engineBayBtn = document.getElementById('engine-bay-btn');
const fourViewBtn = document.getElementById('four-view-btn');
const exportGlbBtn = document.getElementById('export-glb-btn');
const fourViewModal = document.getElementById('four-view-modal');
const fourViewHost = document.getElementById('four-view-host');
const fourViewClose = document.getElementById('four-view-close');

const partBtns = [...document.querySelectorAll('.part-tabs button[data-part]')];
const modeBtns = [...document.querySelectorAll('.mode-tabs button[data-quick-mode]')];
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
renderer.toneMappingExposure = 0.98;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;

const scene = new T.Scene();
const camera = new T.PerspectiveCamera(30, 1, 0.008, 18);

setupStudio(scene, renderer);
const assembly = buildWasherAssembly();
scene.add(assembly.root);

const channels = surfaceChannels(scene, assembly.root, camera, assembly.materials.manualBlue);
const pipe = createPipeline(renderer, scene, camera, assembly.root);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = !capture;
controls.dampingFactor = 0.08;
controls.minDistance = 0.09;
controls.maxDistance = 1.85;
controls.maxPolarAngle = Math.PI * 0.92;

let currentPart = params.get('part') || 'assembly';
if (!['assembly', 'tank', 'pump'].includes(currentPart)) currentPart = 'assembly';

let currentView = params.get('view') || 'a01';
if (!CAMERA_VIEWS[currentView]) currentView = 'a01';

let currentChannel = params.get('channel') || 'beauty';
let wireOverlay = params.get('wire') === '1';
let effectsOn = params.get('effects') !== 'off';
let engineBayOn = params.get('engineBay') === '1';

let frameCount = 0;
let needsRender = true;
let fourViewInstance = null;

function applyCamera(viewKey) {
  const preset = CAMERA_VIEWS[viewKey] || CAMERA_VIEWS.a01;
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

function updateAuditReadout() {
  const info = assembly.audit();
  if (auditPill) {
    auditPill.textContent = `三角面 ${info.visibleTris.toLocaleString()} tris · +X=${info.tankMaxXmm}mm / -Y=${info.tankMinYmm}mm · ${info.allPass ? '包络与网格自检通过' : '需核查'}`;
  }
}

function syncDisplay() {
  const darkChannels = new Set(['albedo', 'normal', 'roughness', 'metalness', 'depth', 'wire']);
  const isDark = !captureMode && darkChannels.has(currentChannel);
  canvas.dataset.part = currentPart;
  canvas.dataset.channel = captureMode || currentChannel;
  canvas.dataset.wire = String(wireOverlay);
  canvas.dataset.dark = String(isDark);
  canvas.dataset.engineBay = String(engineBayOn);

  channelSelect.value = currentChannel;
  const opt = channelSelect.selectedOptions[0];
  const hint = opt?.dataset?.hint || '';
  channelHint.textContent = hint;
  channelHint.hidden = !hint;

  wireBtn.setAttribute('aria-pressed', String(wireOverlay));
  wireBtn.disabled = currentChannel === 'wire';
  effectsBtn.setAttribute('aria-pressed', String(effectsOn));
  effectsBtn.disabled = !['beauty', 'manual-blue', 'clay'].includes(currentChannel);
  engineBayBtn.setAttribute('aria-pressed', String(engineBayOn));

  for (const btn of partBtns) {
    btn.setAttribute('aria-pressed', String(btn.dataset.part === currentPart));
  }
  for (const btn of modeBtns) {
    btn.setAttribute('aria-pressed', String(btn.dataset.quickMode === currentChannel));
  }

  channels.select(currentChannel, captureMode);
  pipe.configure(currentChannel, effectsOn, wireOverlay, captureMode);
  updateAuditReadout();
  needsRender = true;
}

function setPart(mode) {
  currentPart = mode;
  assembly.setPartMode(mode);
  if (mode === 'pump') {
    currentView = 'a03';
    applyCamera(currentView);
  }
  syncDisplay();
}

function setEngineBay(enabled) {
  engineBayOn = Boolean(enabled);
  assembly.setEngineBayVisible(engineBayOn);
  syncDisplay();
}

// 导出标准 glTF 2.0 二进制 .glb（始终使用真实 OEM PBR 材质、完整导出节点层级、单位米 Y-up）
async function exportAssemblyGlbArrayBuffer(includeEngineBay = engineBayOn) {
  const prevChannel = currentChannel;
  const prevPart = currentPart;
  const prevEngineBay = engineBayOn;

  // 切换到完整总成与原始真实 PBR 材质再导出
  channels.restoreOriginal();
  assembly.setPartMode('assembly');
  assembly.setEngineBayVisible(includeEngineBay);

  // 如果不含前舱延伸段，则临时将其移出导出子树，保证 .glb 节点树干净（只保留可见节点）
  const engineNode = assembly.parts.hoseEngineBay;
  const detached = !includeEngineBay && engineNode.parent === assembly.root;
  if (detached) assembly.root.remove(engineNode);

  assembly.root.updateWorldMatrix(true, true);

  try {
    const exporter = new GLTFExporter();
    const glbBuffer = await exporter.parseAsync(assembly.root, {
      binary: true,
      onlyVisible: true,
      embedImages: true,
    });
    return glbBuffer;
  } finally {
    if (detached) assembly.root.add(engineNode);
    currentPart = prevPart;
    engineBayOn = prevEngineBay;
    currentChannel = prevChannel;
    assembly.setPartMode(prevPart);
    assembly.setEngineBayVisible(prevEngineBay);
    syncDisplay();
  }
}

async function triggerGlbDownload() {
  const originalText = exportGlbBtn.textContent;
  exportGlbBtn.disabled = true;
  exportGlbBtn.textContent = '正在导出…';
  try {
    const buffer = await exportAssemblyGlbArrayBuffer(engineBayOn);
    const blob = new Blob([buffer], { type: 'model/gltf-binary' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = engineBayOn
      ? 'MONA_M03_WasherTankAndPump_FullHose_v001.glb'
      : 'MONA_M03_WasherTankAndPump_v001.glb';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch (err) {
    console.error('GLB 导出失败:', err);
  } finally {
    exportGlbBtn.disabled = false;
    exportGlbBtn.textContent = originalText;
  }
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

// 绑定 UI 交互
for (const btn of partBtns) {
  btn.addEventListener('click', () => setPart(btn.dataset.part));
}
for (const btn of modeBtns) {
  btn.addEventListener('click', () => {
    currentChannel = btn.dataset.quickMode;
    syncDisplay();
  });
}
for (const btn of viewBtns) {
  btn.addEventListener('click', () => {
    currentView = btn.dataset.view;
    // 点击机位 4（0066 灰模光影）时，若当前未手动选专业通道，自动演示灰模光影质感或沿用用户切换
    applyCamera(currentView);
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
engineBayBtn.addEventListener('click', () => {
  setEngineBay(!engineBayOn);
  if (engineBayOn) {
    currentView = 'engineBay';
    applyCamera(currentView);
  } else if (currentView === 'engineBay') {
    currentView = 'a01';
    applyCamera(currentView);
  }
  needsRender = true;
});
exportGlbBtn.addEventListener('click', triggerGlbDownload);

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
    applyCamera(currentView);
    needsRender = true;
  }
});

// 初始化并输出视觉就绪标记
assembly.setPartMode(currentPart);
assembly.setEngineBayVisible(engineBayOn);
applyCamera(currentView);
syncDisplay();
resize();
renderOnce();
statusEl.hidden = true;
canvas.dataset.ready = 'true';

if (params.get('fourview') === '1') {
  openFourView();
}

// 调试、同机位验收与自动化 GLB 导出接口
window.__WASHER_DEBUG__ = {
  getState() {
    return {
      part: currentPart,
      view: currentView,
      channel: currentChannel,
      wire: wireOverlay,
      effects: effectsOn,
      engineBay: engineBayOn,
      cameraPos: camera.position.toArray().map(n => Number(n.toFixed(4))),
      target: controls.target.toArray().map(n => Number(n.toFixed(4))),
    };
  },
  getAudit() {
    return assembly.audit();
  },
  setView(viewKey) {
    if (CAMERA_VIEWS[viewKey]) {
      currentView = viewKey;
      applyCamera(viewKey);
      renderOnce();
    }
  },
  setChannel(ch, wire = wireOverlay) {
    currentChannel = ch;
    wireOverlay = wire;
    syncDisplay();
    renderOnce();
  },
  setEngineBay(enabled) {
    setEngineBay(enabled);
    renderOnce();
  },
  async exportGlbBase64(includeEngineBay = false) {
    const buf = await exportAssemblyGlbArrayBuffer(includeEngineBay);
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

function tick() {
  requestAnimationFrame(tick);
  if (controls.enableDamping) controls.update();
  if (needsRender) {
    needsRender = false;
    renderOnce();
  }
}
tick();
