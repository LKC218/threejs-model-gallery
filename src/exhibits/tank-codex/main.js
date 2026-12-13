import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildVessel } from './model.js';
import { buildStage, lightStage } from './stage.js';

import { makeLivery } from './livery.js';

const canvas = document.querySelector('canvas');
const params = new URLSearchParams(location.search);
document.body.classList.toggle('capture', params.has('capture'));
const renderer = new T.WebGLRenderer({
  canvas,
  antialias: true,
  preserveDrawingBuffer: params.has('capture'),
});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene();
const { tank, paint } = buildVessel();
paint.color.set(0xffffff);
paint.map = makeLivery(renderer);
scene.add(tank);
const backdrop = buildStage(scene);
lightStage(scene, renderer);
if (params.get('mode') === 'clay') {
  const clay = new T.MeshStandardMaterial({
    color: '#acaea6',
    roughness: 0.84,
  });
  tank.traverse((node) => {
    if (node.isMesh) node.material = clay;
  });
}
const camera = new T.PerspectiveCamera(17.41, 1, 0.05, 160);
const pipeline = new EffectComposer(renderer);
pipeline.addPass(new RenderPass(scene,camera));
const contact = new GTAOPass(scene,camera,256,192,undefined,{radius:.31,thickness:.50,samples:16,distanceFallOff:1},{radius:3,samples:8});
contact.blendIntensity = .93;
pipeline.addPass(contact);
pipeline.addPass(new OutputPass());
pipeline.addPass(new FXAAPass());
const controls = new OrbitControls(camera, canvas);
controls.minDistance = 1.8;
controls.maxDistance = 38;
controls.maxPolarAngle = Math.PI * 0.57;
const views = {
  hero: {
    pos: [-8.646, -0.419, 14.009],
    target: [-0.09, 2.17, -0.055],
    fov: 17.41,
  },
  side: { pos: [0, 2.12, 14], target: [-0.1, 1.62, 0], fov: 24 },
  rear: { pos: [6.3, 4.9, -8.4], target: [-0.1, 1.52, 0], fov: 35 },
  label: { pos: [0.3, 2.69, 5.8], target: [1.01, 2.13, 1.64], fov: 25 },
};
let current = 'hero';
function choose(name) {
  if (!Object.hasOwn(views, name)) name = 'hero';
  current = name;
  camera.position.fromArray(views[name].pos);
  controls.target.fromArray(views[name].target);
  controls.update();
  resize();
  document
    .querySelectorAll('[data-view]')
    .forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.view === name)),
    );
}
function render() {
  backdrop.visible = camera.position.z > -2.7;
  pipeline.render();
}
function resize() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  pipeline.setSize(w,h);
  contact.setSize(Math.round(w*.8),Math.round(h*.8));
  camera.aspect = w / h;
  const fov = T.MathUtils.degToRad(views[current].fov);
  camera.fov = T.MathUtils.radToDeg(
    2 * Math.atan(Math.tan(fov / 2) * Math.max(1, 4 / (3 * camera.aspect))),
  );
  camera.updateProjectionMatrix();
  render();
}
controls.addEventListener('change', render);
document
  .querySelectorAll('button[data-view]')
  .forEach((b) => (b.onclick = () => choose(b.dataset.view)));
document.querySelector('#reset').onclick = () => choose('hero');
window.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() === 'r') choose('hero');
});
window.addEventListener('resize', resize);
choose(params.get('view'));
document.querySelector('#status').hidden = true;
canvas.dataset.ready = 'true';
