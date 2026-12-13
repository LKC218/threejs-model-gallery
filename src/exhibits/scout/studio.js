import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { WireOverlay } from './channels.js';
import { PALETTE, SCOUT, STAGE } from './specs.js';

// 定制战术棚拍柔光箱环境贴图（为金属关节与沙色折面提供清晰轮廓反射）
function createStudioEnvTexture(renderer) {
  const envScene = new T.Scene();
  envScene.background = new T.Color('#272c34');
  const disposables = [];

  const addCard = (w, h, color, intensity, pos, lookAt) => {
    const geo = new T.PlaneGeometry(w, h);
    const mat = new T.MeshBasicMaterial({
      color: new T.Color(color).multiplyScalar(intensity),
      side: T.DoubleSide,
      toneMapped: false,
    });
    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.lookAt(...lookAt);
    envScene.add(mesh);
    disposables.push(geo, mat);
  };

  const shellGeo = new T.BoxGeometry(16, 12, 16);
  const shellMat = new T.MeshBasicMaterial({ color: '#2b3038', side: T.BackSide, toneMapped: false });
  envScene.add(new T.Mesh(shellGeo, shellMat));
  disposables.push(shellGeo, shellMat);

  addCard(6.4, 4.4, '#fff8ed', 4.6, [1.2, 5.2, 2.6], [0, 0.4, 0]);
  addCard(4.2, 3.0, '#dce8fa', 2.8, [-4.2, 2.8, 3.2], [0, 0.4, 0]);
  addCard(5.2, 2.6, '#f6ede0', 2.2, [4.6, 2.0, -0.5], [0, 0.35, 0]);
  addCard(4.6, 1.2, '#e4eeff', 3.4, [-2.8, 3.8, -4.4], [0, 0.4, 0]);
  addCard(10.0, 10.0, '#444b54', 1.0, [0, -2.4, 0], [0, 0, 0]);

  const pmrem = new T.PMREMGenerator(renderer);
  const env = pmrem.fromScene(envScene, 0.035);
  for (const item of disposables) item.dispose();
  pmrem.dispose();
  return env.texture;
}

// 无缝深石板灰无影摄影棚穹顶
function createStudioBackdrop() {
  const geo = new T.SphereGeometry(STAGE.backdropRadius, 36, 24);
  const mat = new T.ShaderMaterial({
    name: '摄影棚渐变穹顶',
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new T.Color(PALETTE.bgTop) },
      uHorizon: { value: new T.Color(PALETTE.bgHorizon) },
      uLow: { value: new T.Color('#252a32') },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uLow;
      varying vec3 vDir;
      void main() {
        float y = vDir.y;
        vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.44, max(y, 0.0)));
        col = mix(col, uLow, smoothstep(0.0, -0.22, y));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = '无影摄影棚穹顶';
  return mesh;
}

function createSoftShadowTex() {
  if (typeof document === 'undefined') {
    const tex = new T.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    tex.needsUpdate = true;
    return tex;
  }
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(10, 12, 16, 0.65)');
  g.addColorStop(0.48, 'rgba(10, 12, 16, 0.34)');
  g.addColorStop(1.0, 'rgba(10, 12, 16, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function setupStudio(scene, renderer) {
  scene.background = new T.Color(PALETTE.bgTop);
  scene.environment = createStudioEnvTexture(renderer);
  scene.environmentIntensity = 0.72;

  const studioRoot = new T.Group();
  studioRoot.name = '战术摄影棚舞台';
  scene.add(studioRoot);

  const backdrop = createStudioBackdrop();
  studioRoot.add(backdrop);

  // 哑光渐变摄影棚地面（中心略亮池光，向外融入背景）
  const beautyFloor = new T.Mesh(
    new T.CircleGeometry(STAGE.floorRadius, 64),
    new T.ShaderMaterial({
      name: '棚拍地面材质',
      uniforms: {
        uCenter: { value: new T.Color('#474f5b') },
        uEdge: { value: new T.Color(PALETTE.bgHorizon) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uCenter;
        uniform vec3 uEdge;
        varying vec3 vWorldPos;
        void main() {
          float d = length(vWorldPos.xz);
          float pool = 1.0 - smoothstep(0.35, 3.6, d);
          vec3 col = mix(uEdge, uCenter, pool);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  beautyFloor.rotation.x = -Math.PI / 2;
  beautyFloor.position.y = 0;
  studioRoot.add(beautyFloor);

  // 柔和腹下投影池 + 四足实时跟随接触阴影贴片
  const softTex = createSoftShadowTex();
  const bellyShadow = new T.Mesh(
    new T.PlaneGeometry(0.68, 0.62),
    new T.MeshBasicMaterial({ map: softTex, transparent: true, opacity: 0.78, depthWrite: false }),
  );
  bellyShadow.rotation.x = -Math.PI / 2;
  bellyShadow.position.set(0, 0.0005, -0.01);
  bellyShadow.renderOrder = 1;
  studioRoot.add(bellyShadow);

  const footShadows = new Map();
  for (const leg of SCOUT.legs) {
    const padShadow = new T.Mesh(
      new T.PlaneGeometry(0.18, 0.16),
      new T.MeshBasicMaterial({ map: softTex, transparent: true, opacity: 0.88, depthWrite: false }),
    );
    padShadow.rotation.x = -Math.PI / 2;
    padShadow.position.set(leg.restFoot[0], 0.0008, leg.restFoot[2]);
    padShadow.renderOrder = 2;
    studioRoot.add(padShadow);
    footShadows.set(leg.id, padShadow);
  }

  // 真实阴影接收层
  const shadowFloor = new T.Mesh(
    new T.CircleGeometry(STAGE.floorRadius * 0.6, 48),
    new T.ShadowMaterial({ color: new T.Color('#0c0f14'), opacity: 0.42, depthWrite: false }),
  );
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.position.y = 0.0012;
  shadowFloor.receiveShadow = true;
  shadowFloor.renderOrder = 3;
  studioRoot.add(shadowFloor);

  // 白模/AO 中性哑光地面
  const clayFloor = new T.Mesh(
    new T.CircleGeometry(STAGE.floorRadius * 0.6, 48),
    new T.MeshStandardMaterial({ color: 0xdde1e6, roughness: 0.88, metalness: 0.0 }),
  );
  clayFloor.rotation.x = -Math.PI / 2;
  clayFloor.position.y = 0;
  clayFloor.receiveShadow = true;
  clayFloor.visible = false;
  studioRoot.add(clayFloor);

  // 棚拍三点布光
  const key = new T.DirectionalLight(0xfff6ea, 1.95);
  key.position.set(1.6, 3.2, 2.2);
  key.target.position.set(0, 0.34, 0);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -1.1, right: 1.1, top: 1.1, bottom: -1.1, near: 0.5, far: 8.5 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = 0.008;
  key.shadow.bias = -0.00015;
  key.shadow.radius = 4.5;
  scene.add(key, key.target);

  scene.add(new T.HemisphereLight(0xeef4ff, 0x3b3532, 0.48));

  const fill = new T.DirectionalLight(0xcdddf4, 0.72);
  fill.position.set(-2.4, 1.4, 1.6);
  scene.add(fill);

  const rim = new T.DirectionalLight(0xfff1dc, 0.92);
  rim.position.set(-1.6, 2.2, -2.5);
  scene.add(rim);

  // 下颌暖光局部地面补光
  const chinSpot = new T.PointLight(0xffebb6, 0.16, 0.75, 2.0);
  chinSpot.position.set(0, 0.15, 0.30);
  scene.add(chinSpot);

  let currentMode = 'beauty';
  let currentPart = 'scene';

  function syncVisibility() {
    if (currentMode === 'beauty') {
      backdrop.visible = true;
      beautyFloor.visible = true;
      const showFloorShadows = currentPart === 'scene' || currentPart === 'legs';
      bellyShadow.visible = currentPart === 'scene';
      for (const s of footShadows.values()) s.visible = showFloorShadows;
      shadowFloor.visible = true;
      clayFloor.visible = false;
      chinSpot.visible = currentPart === 'scene' || currentPart === 'hull';
    } else if (currentMode === 'clay' || currentMode === 'ao') {
      backdrop.visible = false;
      beautyFloor.visible = false;
      bellyShadow.visible = false;
      for (const s of footShadows.values()) s.visible = false;
      shadowFloor.visible = currentMode === 'clay';
      clayFloor.visible = true;
      chinSpot.visible = false;
    } else {
      backdrop.visible = false;
      beautyFloor.visible = false;
      bellyShadow.visible = false;
      for (const s of footShadows.values()) s.visible = false;
      shadowFloor.visible = false;
      clayFloor.visible = false;
      chinSpot.visible = false;
    }
  }

  function setMode(mode) {
    currentMode = mode;
    syncVisibility();
  }

  function setPartMode(partMode) {
    currentPart = partMode;
    syncVisibility();
  }

  function setMotionState({ bodyPos = [0, 0, 0], feet = null, ledIntensity = 2.1 } = {}) {
    bellyShadow.position.set(bodyPos[0], 0.0005, bodyPos[2] - 0.01);
    bellyShadow.material.opacity = T.MathUtils.clamp(0.78 - bodyPos[1] * 1.4, 0.55, 0.94);
    chinSpot.position.set(bodyPos[0], 0.15 + bodyPos[1], 0.30 + bodyPos[2]);
    chinSpot.intensity = 0.075 * ledIntensity;

    if (feet) {
      for (const [id, mesh] of footShadows) {
        const f = feet[id];
        if (!f) continue;
        mesh.position.set(f[0], 0.0008, f[2]);
        const air = T.MathUtils.clamp(f[1] / 0.055, 0, 1);
        mesh.material.opacity = 0.88 * (1 - air * 0.72);
        mesh.scale.setScalar(1 + air * 0.25);
      }
    }
  }

  function resetMotionState() {
    const restFeet = Object.fromEntries(SCOUT.legs.map(l => [l.id, l.restFoot]));
    setMotionState({ bodyPos: [0, 0, 0], feet: restFeet, ledIntensity: 2.1 });
  }

  return { root: studioRoot, setMode, setPartMode, setMotionState, resetMotionState };
}

class SurfaceOcclusion extends GTAOPass {
  render(renderer, write, read, ...rest) {
    const mask = this.camera.layers.mask;
    this.camera.layers.set(0);
    // 屏蔽标记 skipGtao 的透明玻璃球罩，防止被误算为实心遮挡黑斑
    const hidden = [];
    this.scene.traverse(obj => {
      if (obj.isMesh && obj.visible && obj.userData.skipGtao) {
        obj.visible = false;
        hidden.push(obj);
      }
    });
    try {
      super.render(renderer, write, read, ...rest);
    } finally {
      for (const obj of hidden) obj.visible = true;
      this.camera.layers.mask = mask;
    }
  }
  setSize(w, h) {
    this.inputWidth = w;
    this.inputHeight = h;
    const scale = this.output === GTAOPass.OUTPUT.Denoise ? 1 : 0.7;
    super.setSize(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
  }
}

export function createPipeline(renderer, scene, camera, subject) {
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);

  // 机身长 ~0.65m，采用克制半径 0.08m 补充缝隙遮蔽（避免叠加原图手绘 AO 后过黑）
  const ao = new SurfaceOcclusion(
    scene,
    camera,
    320,
    240,
    undefined,
    { radius: 0.08, thickness: 0.42, samples: 14, distanceFallOff: 1.0 },
    { radius: 3, samples: 5 },
  );
  ao.blendIntensity = 0.34;

  // 克制微辉：点亮琥珀独眼与下颌暖白灯带而不糊边
  const bloom = new UnrealBloomPass(new T.Vector2(320, 240), 0.085, 0.18, 1.35);

  const output = new OutputPass();
  const wire = new WireOverlay(subject, camera);
  const fxaa = new FXAAPass();

  for (const pass of [renderPass, ao, bloom, output, wire, fxaa]) composer.addPass(pass);

  const originalToneMapping = renderer.toneMapping;

  function configure(channel, effects, overlay, captureMode = null) {
    const beauty = (channel === 'beauty' || channel === 'clay') && captureMode !== 'matte';
    const aoOnly = channel === 'ao' && !captureMode;
    const wireOnly = channel === 'wire' && !captureMode;
    renderer.toneMapping = beauty ? originalToneMapping : T.NoToneMapping;
    renderPass.enabled = !aoOnly && !wireOnly;
    ao.enabled = aoOnly || (beauty && effects && captureMode !== 'blockout');
    bloom.enabled = channel === 'beauty' && effects && !captureMode;
    const aoOutput = aoOnly ? GTAOPass.OUTPUT.Denoise : GTAOPass.OUTPUT.Default;
    if (ao.output !== aoOutput) {
      ao.output = aoOutput;
      ao.updateGtaoMaterial({ samples: aoOnly ? 24 : 14 });
      ao.updatePdMaterial({ samples: aoOnly ? 12 : 5 });
      ao.setSize(ao.inputWidth, ao.inputHeight);
    }
    output.enabled = !aoOnly && !wireOnly;
    wire.enabled = !captureMode && (overlay || wireOnly);
    wire.uniforms.wireOnly.value = wireOnly;
  }

  return { composer, configure };
}
