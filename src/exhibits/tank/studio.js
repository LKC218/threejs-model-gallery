import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { WireOverlay } from './channels.js';
import { TANK, STAGE } from './specs.js';

// 深灰面板墙与地面作为摄影棚，平台顶面为 y = 0，地面在平台底面
export function setupStudio(scene, renderer, materials) {
  scene.background = new T.Color(0x2b292a);

  const pmrem = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.2;
  room.dispose();
  pmrem.dispose();

  const { wall, platform } = STAGE;
  const groundY = -platform.height;
  const ground = new T.Mesh(new T.PlaneGeometry(90, 90), materials.ground);
  ground.name = '地面';
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = groundY;
  ground.receiveShadow = true;
  scene.add(ground);

  const back = new T.Mesh(new T.PlaneGeometry(wall.width, wall.height), materials.wall);
  back.name = '背景墙';
  back.position.set(0, groundY + wall.height / 2, wall.z);
  back.receiveShadow = true;
  scene.add(back);

  // 主光自右前上方打下，左封头成暗面，与参考图一致
  const key = new T.DirectionalLight(0xfff6ec, 2.3);
  key.position.set(9, 13, 5.5);
  key.target.position.set(0, TANK.centerY, 0);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 60 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.normalBias = 0.05;
  key.shadow.bias = -0.0003;
  key.shadow.radius = 4;
  scene.add(key, key.target);

  scene.add(new T.HemisphereLight(0xd9ddd9, 0x3a3839, 0.28));

  // 左前方冷色补光只保留暗面层次，不让左封头被填平；后方轮廓光勾出罐体上缘
  const fill = new T.DirectionalLight(0xcfd9e6, 0.12);
  fill.position.set(-12, 6, 10);
  scene.add(fill);
  const rim = new T.DirectionalLight(0xf2f4f0, 0.5);
  rim.position.set(2, 9, -12);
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
  // 尺度比冷却液展台大约 15 倍，遮蔽半径与厚度同步放大
  const ao = new SurfaceOcclusion(
    scene,
    camera,
    320,
    240,
    undefined,
    { radius: 0.9, thickness: 2.0, samples: 12, distanceFallOff: 1.0 },
    { radius: 3, samples: 5 },
  );
  ao.blendIntensity = 0.5;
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
