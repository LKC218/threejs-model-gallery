import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { WireOverlay } from './channels.js';
import { ENVELOPE_MM, MM } from './specs.js';

function createFloorTexture() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(256, 256, 20, 256, 256, 256);
  g.addColorStop(0, '#dde3e8');
  g.addColorStop(0.55, '#cfd7de');
  g.addColorStop(1, '#bfc9d2');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

export function setupStudio(scene, renderer) {
  scene.background = new T.Color(0xcfd7de);

  const pmrem = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.64;
  room.dispose();
  pmrem.dispose();

  // 中性冷灰汽车零件摄影棚地面（恰好贴合护框底托板下方 y = -107.6mm，柔和衬托乳白半透 HDPE 与哑黑 PA66）
  const floorTex = createFloorTexture();
  const floorMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: floorTex,
    roughness: 0.90,
    metalness: 0.0,
  });
  const floor = new T.Mesh(new T.CircleGeometry(2.6, 64), floorMat);
  floor.name = 'Studio_Floor';
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = (ENVELOPE_MM.cage.yMin - 0.6) * MM;
  floor.receiveShadow = true;
  scene.add(floor);

  // 主软箱顶斜光（从外侧前方打亮 -X 面与吹塑圆角，保留充足体块明暗过渡避免白塑过曝）
  const key = new T.DirectionalLight(0xfffdf9, 1.88);
  key.position.set(-0.95, 1.45, 0.72);
  key.target.position.set(0, 0, 0);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -0.45, right: 0.45, top: 0.45, bottom: -0.45, near: 0.2, far: 4.5 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = 0.0018;
  key.shadow.bias = -0.00012;
  key.shadow.radius = 3.5;
  scene.add(key, key.target);

  // 天空/地面冷暖半球光（提升白塑暗部层次与黑塑细节可读性）
  scene.add(new T.HemisphereLight(0xf3f7fb, 0x9aa5b0, 0.68));

  // 右后补光（清晰勾勒 -Z 后安装耳加强筋、护框后壁及管路 U 弯）
  const fill = new T.DirectionalLight(0xdceaf8, 0.72);
  fill.position.set(-0.85, 0.45, -1.15);
  scene.add(fill);

  // 内侧轮廓背光（在白塑边缘与泵体顶座拉出利落轮廓高光）
  const rim = new T.DirectionalLight(0xeef6ff, 0.88);
  rim.position.set(1.25, 0.95, 0.35);
  scene.add(rim);
}

class SurfaceOcclusion extends GTAOPass {
  render(renderer, write, read, ...rest) {
    const mask = this.camera.layers.mask;
    this.camera.layers.set(0);
    try {
      super.render(renderer, write, read, ...rest);
    } finally {
      this.camera.layers.mask = mask;
    }
  }
  setSize(w, h) {
    this.inputWidth = w;
    this.inputHeight = h;
    const scale = this.output === GTAOPass.OUTPUT.Denoise ? 1 : 0.65;
    super.setSize(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
  }
}

export function createPipeline(renderer, scene, camera, subject) {
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const ao = new SurfaceOcclusion(
    scene,
    camera,
    320,
    240,
    undefined,
    { radius: 0.042, thickness: 0.08, samples: 12, distanceFallOff: 0.9 },
    { radius: 3, samples: 5 },
  );
  ao.blendIntensity = 0.44;
  const output = new OutputPass();
  const wire = new WireOverlay(subject, camera);
  const fxaa = new FXAAPass();

  for (const pass of [renderPass, ao, output, wire, fxaa]) composer.addPass(pass);

  const originalToneMapping = renderer.toneMapping;

  function configure(channel, effects, overlay, captureMode = null) {
    const litModes = new Set(['beauty', 'manual-blue', 'clay']);
    const isLit = litModes.has(channel) && captureMode !== 'matte';
    const aoOnly = channel === 'ao' && !captureMode;
    const wireOnly = channel === 'wire' && !captureMode;
    renderer.toneMapping = isLit ? originalToneMapping : T.NoToneMapping;
    renderPass.enabled = !aoOnly && !wireOnly;
    ao.enabled = aoOnly || (isLit && effects && captureMode !== 'blockout');
    const aoOutput = aoOnly ? GTAOPass.OUTPUT.Denoise : GTAOPass.OUTPUT.Default;
    if (ao.output !== aoOutput) {
      ao.output = aoOutput;
      ao.updateGtaoMaterial({ samples: aoOnly ? 24 : 12 });
      ao.updatePdMaterial({ samples: aoOnly ? 12 : 5 });
      ao.setSize(ao.inputWidth, ao.inputHeight);
    }
    output.enabled = !aoOnly && !wireOnly;
    wire.enabled = !captureMode && (overlay || wireOnly);
    wire.uniforms.wireOnly.value = wireOnly;
  }

  return { composer, configure };
}
