import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { WireOverlay } from './channels.js';

function createFloorTexture() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(256, 256, 24, 256, 256, 256);
  g.addColorStop(0, '#f8faf9');
  g.addColorStop(0.58, '#eef2f0');
  g.addColorStop(1, '#e1e7e4');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

export function setupStudio(scene, renderer) {
  scene.background = new T.Color(0xf1f4f3);

  const pmrem = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.62;
  room.dispose();
  pmrem.dispose();

  // 柔和无接缝浅灰摄影棚台面，既凸显绿色注塑接液盆，也清晰映衬透明编织软管与镀镍接头
  const floorTex = createFloorTexture();
  const floorMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: floorTex,
    roughness: 0.90,
    metalness: 0.0,
  });
  const floor = new T.Mesh(new T.CircleGeometry(4.2, 64), floorMat);
  floor.name = '摄影棚地面';
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.0004;
  floor.receiveShadow = true;
  scene.add(floor);

  // 柔和主光（与图1右前方柔和投影方向一致：光自左前上方偏右打下，右侧形成柔和投影）
  const key = new T.DirectionalLight(0xfffdf8, 2.48);
  key.position.set(-1.35, 2.45, 1.05);
  key.target.position.set(0.05, 0.06, 0.0);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -0.95, right: 0.95, top: 0.95, bottom: -0.95, near: 0.4, far: 6.5 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = 0.0028;
  key.shadow.bias = -0.00018;
  key.shadow.radius = 4.2;
  scene.add(key, key.target);

  // 环境半球光 + 柔和补光 + 轮廓背光（保留盆内加强筋丰富明暗层次与光滑高光）
  scene.add(new T.HemisphereLight(0xf6faf8, 0xcad6d0, 0.68));

  const fill = new T.DirectionalLight(0xe6f2ff, 0.62);
  fill.position.set(1.6, 1.3, 1.2);
  scene.add(fill);

  const rim = new T.DirectionalLight(0xf4fff9, 0.85);
  rim.position.set(0.2, 1.15, -1.7);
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
    const scale = this.output === GTAOPass.OUTPUT.Denoise ? 1 : 0.6;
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
    { radius: 0.09, thickness: 0.16, samples: 12, distanceFallOff: 0.9 },
    { radius: 3, samples: 5 },
  );
  ao.blendIntensity = 0.42;
  const output = new OutputPass();
  const wire = new WireOverlay(subject, camera);
  const fxaa = new FXAAPass();

  for (const pass of [renderPass, ao, output, wire, fxaa]) composer.addPass(pass);

  const originalToneMapping = renderer.toneMapping;

  function configure(channel, effects, overlay, captureMode = null) {
    const beauty = (channel === 'beauty' || channel === 'clay') && captureMode !== 'matte';
    const aoOnly = channel === 'ao' && !captureMode;
    const wireOnly = channel === 'wire' && !captureMode;
    renderer.toneMapping = beauty ? originalToneMapping : T.NoToneMapping;
    renderPass.enabled = !aoOnly && !wireOnly;
    ao.enabled = aoOnly || (beauty && effects && captureMode !== 'blockout');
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
