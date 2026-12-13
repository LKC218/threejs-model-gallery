import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { WireOverlay } from './channels.js';
import { PALETTE, STAGE, STRIDER } from './specs.js';

// EMP 空间折射扭曲与色散后处理着色器（支持爆发前真空内吸透镜畸变 + 爆发后双峰球面空间冲击波扭曲！）
const ShockwaveDistortionShader = {
  uniforms: {
    tDiffuse: { value: null },
    uCenter: { value: new T.Vector2(0.5, 0.5) },
    uAspect: { value: 1.57 },
    uPinch: { value: 0.0 },
    uRadius1: { value: 0.0 },
    uStrength1: { value: 0.0 },
    uWidth1: { value: 0.11 },
    uRadius2: { value: 0.0 },
    uStrength2: { value: 0.0 },
    uWidth2: { value: 0.085 },
    uChroma: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uCenter;
    uniform float uAspect;
    uniform float uPinch;
    uniform float uRadius1;
    uniform float uStrength1;
    uniform float uWidth1;
    uniform float uRadius2;
    uniform float uStrength2;
    uniform float uWidth2;
    uniform float uChroma;
    varying vec2 vUv;

    void main() {
      vec2 rel = vUv - uCenter;
      vec2 scaled = vec2(rel.x * uAspect, rel.y);
      float dist = length(scaled);
      vec2 dir = dist > 0.0001 ? scaled / dist : vec2(0.0);

      // 1. 爆发前 0.3s 真空内吸畸变（把周围空间轻柔拉向爆发核心，制造强烈压迫蓄力感）
      float pinchEnv = exp(-pow(dist / 0.28, 2.0)) * smoothstep(0.01, 0.10, dist);
      float disp = -pinchEnv * uPinch * 0.042;

      // 2. 主空间扭曲冲击波（锐利双波峰高斯导数透镜剖面：清脆玻璃折射感，杜绝厚雾光圈感）
      float x1 = (dist - uRadius1) / max(0.012, uWidth1);
      float wave1 = sin(clamp(x1, -1.6, 1.6) * 2.4) * exp(-x1 * x1 * 3.4) * uStrength1;
      float crest1 = exp(-x1 * x1 * 18.0) * uStrength1;

      // 3. 次级电磁谐波空间涟漪
      float x2 = (dist - uRadius2) / max(0.012, uWidth2);
      float wave2 = sin(clamp(x2, -1.6, 1.6) * 2.4) * exp(-x2 * x2 * 3.8) * uStrength2;
      float crest2 = exp(-x2 * x2 * 20.0) * uStrength2;

      disp += wave1 * 0.068 + wave2 * 0.036;
      vec2 uvOffset = vec2(dir.x / max(0.25, uAspect), dir.y) * disp;

      // 仅在扭曲波前区域施加锐利棱镜色散（静区 100% 锐利不发糊！）
      float chromaAmt = (abs(wave1) * 1.15 + abs(wave2) * 0.65 + pinchEnv * uPinch * 0.5) * uChroma;
      vec2 chromaShift = vec2(dir.x / max(0.25, uAspect), dir.y) * chromaAmt * 0.026;

      vec2 uvR = clamp(vUv + uvOffset + chromaShift * 1.2, vec2(0.001), vec2(0.999));
      vec2 uvG = clamp(vUv + uvOffset, vec2(0.001), vec2(0.999));
      vec2 uvB = clamp(vUv + uvOffset - chromaShift * 1.0, vec2(0.001), vec2(0.999));

      vec3 col = vec3(
        texture2D(tDiffuse, uvR).r,
        texture2D(tDiffuse, uvG).g,
        texture2D(tDiffuse, uvB).b
      );

      // 极细锋利的空气折射亮缘（像透明冲击波透镜，高反差且不糊画面！）
      vec3 crestTint1 = vec3(0.90, 1.0, 0.36) * crest1 * 0.24;
      vec3 crestTint2 = vec3(1.0, 0.56, 0.16) * crest2 * 0.18;
      // 波后微暗压力槽，增强空间凹凸立体感
      float trough1 = exp(-pow((x1 + 0.55) * 2.6, 2.0)) * uStrength1 * 0.10;
      float vig = smoothstep(0.32, 1.15, dist) * uPinch * 0.26;
      col = col * (1.0 - vig - trough1) + crestTint1 + crestTint2;

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

// 9 点可分离高斯柔焦着色器（双程水平/垂直滤波，彻底消除平面倒影重影与双线伪影）
const SeparableGaussianShader = {
  uniforms: {
    tInput: { value: null },
    uStep: { value: new T.Vector2(1 / 512, 0) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tInput;
    uniform vec2 uStep;
    varying vec2 vUv;
    void main() {
      vec3 sum = texture2D(tInput, vUv).rgb * 0.22702703;
      sum += texture2D(tInput, vUv + uStep * 1.0).rgb * 0.19459459;
      sum += texture2D(tInput, vUv - uStep * 1.0).rgb * 0.19459459;
      sum += texture2D(tInput, vUv + uStep * 2.0).rgb * 0.12162162;
      sum += texture2D(tInput, vUv - uStep * 2.0).rgb * 0.12162162;
      sum += texture2D(tInput, vUv + uStep * 3.0).rgb * 0.05405405;
      sum += texture2D(tInput, vUv - uStep * 3.0).rgb * 0.05405405;
      sum += texture2D(tInput, vUv + uStep * 4.0).rgb * 0.01621622;
      sum += texture2D(tInput, vUv - uStep * 4.0).rgb * 0.01621622;
      gl_FragColor = vec4(sum, 1.0);
    }
  `,
};

// 自定义棚拍半光泽多级柔焦平面反射着色器（近足垫清晰、远处丝滑散焦，远景无缝融入无影穹顶）
const SoftGlossyReflectorShader = {
  name: 'SoftGlossyReflectorShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    tBlurNear: { value: null },
    tBlurFar: { value: null },
    textureMatrix: { value: null },
    uTop: { value: new T.Color(PALETTE.bgTop) },
    uHorizon: { value: new T.Color(PALETTE.bgHorizon) },
    uLow: { value: new T.Color('#6a725e') },
    uFloorLit: { value: new T.Color('#808973') },
    uReflectStrength: { value: 0.32 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorldPos;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform sampler2D tBlurNear;
    uniform sampler2D tBlurFar;
    uniform vec3 uTop;
    uniform vec3 uHorizon;
    uniform vec3 uLow;
    uniform vec3 uFloorLit;
    uniform float uReflectStrength;
    varying vec4 vUv;
    varying vec3 vWorldPos;

    // 与无影球穹完全一致的背景梯度公式，确保地面边缘零地平线接缝
    vec3 evalStudioDome(vec3 rayDir) {
      float y = rayDir.y;
      vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.40, max(y, 0.0)));
      col = mix(col, uLow, smoothstep(0.0, -0.22, y));
      return col;
    }

    void main() {
      vec2 uv = clamp(vUv.xy / max(0.0001, vUv.w), vec2(0.001), vec2(0.999));

      // 三级平滑倒影：近接地（足垫/线缆）保持清晰质感，主体远倒影平滑过渡到柔焦烤漆散焦
      vec3 reflSharp = texture2D(tDiffuse, uv).rgb;
      vec3 reflNear = texture2D(tBlurNear, uv).rgb;
      vec3 reflFar = texture2D(tBlurFar, uv).rgb;

      // 围绕机体投影区的距离场，控制近地锐度与远处柔焦过渡
      vec2 rel = vWorldPos.xz - vec2(0.0, -0.20);
      float footprintDist = length(rel * vec2(0.68, 0.56));
      float farMix = smoothstep(0.55, 2.35, footprintDist);
      vec3 refl = mix(mix(reflNear, reflSharp, 0.14), reflFar, 0.36 + farMix * 0.56);

      // 棚拍中心柔和受光池，向外自然融进背景穹顶色
      float radial = length(vWorldPos.xz - vec2(0.05, -0.15));
      vec3 rayDir = normalize(vWorldPos - cameraPosition);
      vec3 domeCol = evalStudioDome(rayDir);
      float spotMask = 1.0 - smoothstep(1.3, 9.2, radial);
      vec3 baseFloor = mix(domeCol, uFloorLit, spotMask * 0.88);

      // 菲涅尔柔和光泽权重 + 远景平滑消散
      vec3 viewDir = normalize(cameraPosition - vWorldPos);
      float fresnel = pow(1.0 - max(viewDir.y, 0.0), 2.5);
      float reflFade = 1.0 - smoothstep(2.6, 8.2, radial);
      float reflWeight = clamp((uReflectStrength + fresnel * 0.24) * reflFade, 0.0, 0.54);

      vec3 glossy = mix(baseFloor, refl * 0.90 + baseFloor * 0.12, reflWeight);
      float edgeSeamBlend = smoothstep(5.5, 13.5, radial);
      vec3 finalCol = mix(glossy, domeCol, edgeSeamBlend);

      gl_FragColor = vec4(finalCol, 1.0);
    }
  `,
};

// 程序化定制棚拍柔光箱 HDR 环境（贴合概念图：顶前大片主柔光箱、左前玻璃高光软箱、右侧柔补光板与后缘轮廓光条）
function createStudioEnvTexture(renderer) {
  const envScene = new T.Scene();
  envScene.background = new T.Color('#3b4235');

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

  // 柔和暗橄榄灰摄影棚包络箱（消除纯黑反射死角）
  const shellGeo = new T.BoxGeometry(24, 16, 24);
  const shellMat = new T.MeshBasicMaterial({ color: '#454d3e', side: T.BackSide, toneMapped: false });
  envScene.add(new T.Mesh(shellGeo, shellMat));
  disposables.push(shellGeo, shellMat);

  // 1. 顶前大面积棚拍主柔光箱 -> 在壳体顶盖与前斜顶面拉出奶油薄荷丝滑高光
  addCard(8.6, 6.2, '#fffef7', 5.0, [0.4, 6.4, 3.0], [0, 1.0, 0.2]);
  // 2. 左前斜角柔光箱 -> 在黑晶屏玻璃斜角与前框倒角拉出清晰棚拍高光反射
  addCard(4.6, 3.8, '#f4f8ef', 3.6, [-1.8, 2.9, 6.0], [0, 1.05, 0.9]);
  // 3. 右侧宽幅慢漫射补光板 -> 照亮 TRA 主侧壁、冷灰底裙与阳极氧化青柠纵轨金属反光
  addCard(7.8, 3.6, '#e7efe0', 1.95, [6.8, 2.3, 1.2], [0, 0.85, -0.2]);
  // 4. 后上方双轮廓柔光条 -> 勾勒顶棱、后斜面与四足外护甲顶脊亮边
  addCard(5.8, 1.4, '#f5faf0', 3.4, [-4.2, 4.8, -4.8], [0, 1.0, -0.2]);
  addCard(4.8, 1.3, '#f3f8ee', 2.9, [2.6, 5.1, -5.2], [0, 1.0, -0.2]);
  // 5. 低位橄榄灰地面反光板 -> 让底盘暗面、膝鼓与线缆保留通透层次
  addCard(14.0, 14.0, '#6e7762', 1.05, [0, -2.6, 0], [0, 0, 0]);
  // 6. 前右下低强度暖灰反光卡 -> 轻微提亮前充电座与金属插头滚花高光
  addCard(4.8, 1.8, '#9aa48e', 1.15, [2.4, 0.7, 5.8], [0, 0.5, 0.8]);

  const pmrem = new T.PMREMGenerator(renderer);
  const env = pmrem.fromScene(envScene, 0.032);
  for (const item of disposables) item.dispose();
  pmrem.dispose();
  return env.texture;
}

// 无缝橄榄灰渐变摄影棚背景球穹（与地面着色器共享同一渐变公式）
function createStudioBackdrop() {
  const geo = new T.SphereGeometry(STAGE.backdropRadius, 36, 24);
  const mat = new T.ShaderMaterial({
    name: '橄榄灰摄影棚无影穹顶',
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new T.Color(PALETTE.bgTop) },
      uHorizon: { value: new T.Color(PALETTE.bgHorizon) },
      uLow: { value: new T.Color('#6a725e') },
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
        vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.40, max(y, 0.0)));
        col = mix(col, uLow, smoothstep(0.0, -0.22, y));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = '无影摄影棚穹顶';
  return mesh;
}

// 构造程序化多级柔和接地接触阴影贴图（腹下漫射暗影 + 四足落地紧实接触影 + 盘绕黑缆贴地影）
function createContactShadowFloor() {
  const spanX = 6.4;
  const spanZ = 6.4;
  const centerX = 0.0;
  const centerZ = -0.25;

  let texture;
  if (typeof document === 'undefined') {
    texture = new T.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    texture.needsUpdate = true;
  } else {
    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    const toU = wx => ((wx - centerX) / spanX + 0.5) * size;
    const toV = wz => ((wz - centerZ) / spanZ + 0.5) * size;
    const scaleX = size / spanX;
    const scaleZ = size / spanZ;

    const addEllipse = (wx, wz, rxM, rzM, alpha, rotRad = 0) => {
      ctx.save();
      ctx.translate(toU(wx), toV(wz));
      ctx.rotate(rotRad);
      ctx.scale(rxM * scaleX, rzM * scaleZ);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      grad.addColorStop(0.0, `rgba(18, 23, 14, ${alpha})`);
      grad.addColorStop(0.55, `rgba(18, 23, 14, ${alpha * 0.46})`);
      grad.addColorStop(1.0, 'rgba(18, 23, 14, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // 1. 机身正下方大面积柔光漫射阴影池（对应原图车底天鹅绒般宽广柔影）
    addEllipse(-0.08, -0.18, 1.32, 1.72, 0.36);
    addEllipse(-0.04, -0.14, 0.84, 1.24, 0.34);
    addEllipse(0.02, -0.08, 0.54, 0.88, 0.24);

    // 2. 四条外展支腿投影廊道与橡胶足垫紧实接地接触影（与 specs.js 严格同步）
    for (const cfg of STRIDER.legs) {
      const [kx, , kz] = cfg.knee;
      const [fx, , fz] = cfg.foot;
      const mx = (kx + fx) * 0.5;
      const mz = (kz + fz) * 0.5;
      const legAngle = Math.atan2(fz - kz, fx - kx);
      const legSpan = Math.hypot(fx - kx, fz - kz);
      // 腿部中段柔和斜影
      addEllipse(mx, mz, legSpan * 0.55, 0.22, 0.24, legAngle);
      // 橡胶足垫外围接触影 + 极紧实足底压痕影
      addEllipse(fx, fz, 0.22, 0.19, 0.42, legAngle);
      addEllipse(fx, fz, 0.115, 0.095, 0.58, legAngle);
    }

    // 3. 前端双黑缆与侧面三联数据缆的贴地柔暗接触影
    addEllipse(-0.62, 1.28, 0.42, 0.30, 0.26, -0.12);
    addEllipse(0.95, -0.78, 0.48, 0.42, 0.22, 0.24);

    texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
  }

  const geo = new T.PlaneGeometry(spanX, spanZ);
  geo.rotateX(-Math.PI / 2);
  const mat = new T.MeshBasicMaterial({
    name: '棚拍多级柔和接触影',
    map: texture,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = '棚拍接触阴影面';
  mesh.position.set(centerX, 0.0005, centerZ);
  mesh.renderOrder = 1;
  return mesh;
}

// 仅在地面反射前执行的两级可分离高斯柔焦管线（near 512px + far 256px）
function createReflectionBlurPipeline() {
  const opts = {
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    format: T.RGBAFormat,
    type: T.HalfFloatType,
    depthBuffer: false,
    stencilBuffer: false,
  };
  const nearH = new T.WebGLRenderTarget(512, 512, opts);
  const nearV = new T.WebGLRenderTarget(512, 512, opts);
  const farH = new T.WebGLRenderTarget(256, 256, opts);
  const farV = new T.WebGLRenderTarget(256, 256, opts);

  const blurMat = new T.ShaderMaterial({
    uniforms: T.UniformsUtils.clone(SeparableGaussianShader.uniforms),
    vertexShader: SeparableGaussianShader.vertexShader,
    fragmentShader: SeparableGaussianShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quadScene = new T.Scene();
  const quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quadScene.add(new T.Mesh(new T.PlaneGeometry(2, 2), blurMat));

  function runPass(renderer, srcTex, dstRT, stepX, stepY) {
    blurMat.uniforms.tInput.value = srcTex;
    blurMat.uniforms.uStep.value.set(stepX, stepY);
    renderer.setRenderTarget(dstRT);
    renderer.render(quadScene, quadCam);
  }

  function update(renderer, sourceTexture) {
    const prevRT = renderer.getRenderTarget();
    const prevTone = renderer.toneMapping;
    const prevAutoClear = renderer.autoClear;
    const prevXr = renderer.xr.enabled;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;

    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = T.NoToneMapping;
    renderer.autoClear = true;

    try {
      // 近景柔焦（略微纵向拉伸，模拟烤漆摄影棚地面垂直拉丝光泽）
      runPass(renderer, sourceTexture, nearH, 1.15 / 512, 0);
      runPass(renderer, nearH.texture, nearV, 0, 1.85 / 512);
      // 远景宽幅柔焦（基于 nearV 二次下采样滤波，丝滑无重影）
      runPass(renderer, nearV.texture, farH, 1.95 / 256, 0);
      runPass(renderer, farH.texture, farV, 0, 3.25 / 256);
    } finally {
      renderer.setRenderTarget(prevRT);
      renderer.toneMapping = prevTone;
      renderer.autoClear = prevAutoClear;
      renderer.xr.enabled = prevXr;
      renderer.shadowMap.autoUpdate = prevShadowAuto;
    }
  }

  return {
    nearTexture: nearV.texture,
    farTexture: farV.texture,
    update,
  };
}

export function setupStudio(scene, renderer) {
  scene.background = new T.Color(PALETTE.bgTop);

  // 定制棚拍柔光箱环境（赋予浅薄荷壳体丝滑高光、黑晶玻璃斜反射与阳极氧化青柠金属光泽）
  scene.environment = createStudioEnvTexture(renderer);
  scene.environmentIntensity = 0.68;

  const studioRoot = new T.Group();
  studioRoot.name = '橄榄灰光滑摄影棚';
  scene.add(studioRoot);

  // 1. 渐变背景穹顶
  const backdrop = createStudioBackdrop();
  studioRoot.add(backdrop);

  // 2. 实时多级柔焦光泽平面反射地面（y = 0）
  const floorGeo = new T.CircleGeometry(STAGE.floorRadius, 72);
  const reflector = new Reflector(floorGeo, {
    clipBias: 0.002,
    textureWidth: 1024,
    textureHeight: 1024,
    color: 0x7c8570,
    shader: SoftGlossyReflectorShader,
    multisample: 2,
  });
  reflector.name = '棚拍半光泽倒影地面';
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = 0;

  const blurPipe = createReflectionBlurPipeline();
  reflector.material.uniforms.tBlurNear.value = blurPipe.nearTexture;
  reflector.material.uniforms.tBlurFar.value = blurPipe.farTexture;
  studioRoot.add(reflector);

  // 3. 多级柔和接地接触阴影面（y = 0.0005）
  const contactShadow = createContactShadowFloor();
  studioRoot.add(contactShadow);

  // 4. 实时柔和主光投影叠加层（y = 0.0010，克制不生硬）
  const shadowFloor = new T.Mesh(
    new T.CircleGeometry(STAGE.floorRadius * 0.65, 64),
    new T.ShadowMaterial({
      name: '棚拍柔和投影层',
      color: new T.Color('#181e12'),
      opacity: 0.34,
      depthWrite: false,
    }),
  );
  shadowFloor.name = '棚拍阴影接收面';
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.position.y = 0.0010;
  shadowFloor.receiveShadow = true;
  shadowFloor.renderOrder = 2;
  studioRoot.add(shadowFloor);

  // 在 GTAO / 覆写材质通道期间跳过二次反射，并在反射采样时临时隐藏地面阴影贴片避免误入倒影
  const baseOnBeforeRender = reflector.onBeforeRender;
  reflector.onBeforeRender = function (r, s, c, g, m, grp) {
    if (s.overrideMaterial) return;
    const prevContactVis = contactShadow.visible;
    const prevShadowVis = shadowFloor.visible;
    contactShadow.visible = false;
    shadowFloor.visible = false;
    try {
      baseOnBeforeRender.call(this, r, s, c, g, m, grp);
      blurPipe.update(r, this.getRenderTarget().texture);
    } finally {
      contactShadow.visible = prevContactVis;
      shadowFloor.visible = prevShadowVis;
    }
  };

  // 5. 白模/AO 专用中性哑光地面
  const clayFloor = new T.Mesh(
    new T.CircleGeometry(STAGE.floorRadius * 0.7, 64),
    new T.MeshStandardMaterial({
      name: '白模中性地面',
      color: 0xdce2de,
      roughness: 0.88,
      metalness: 0.0,
    }),
  );
  clayFloor.name = '白模地面';
  clayFloor.rotation.x = -Math.PI / 2;
  clayFloor.position.y = 0;
  clayFloor.receiveShadow = true;
  clayFloor.visible = false;
  studioRoot.add(clayFloor);

  // === 棚拍灯光布置（与定制柔光箱 PMREM 协同：明快顶斜面 + 温润鼠尾草侧壁 + 清脆棱边轮廓） ===
  const key = new T.DirectionalLight(0xfffdf6, 1.58);
  key.position.set(1.5, 8.8, 2.7);
  key.target.position.set(0.0, 0.78, -0.05);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 1.0, far: 18 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = 0.015;
  key.shadow.bias = -0.00025;
  key.shadow.radius = 7.5;
  scene.add(key, key.target);

  // 半球天光：柔和棚顶漫射 + 橄榄绿地面回光
  scene.add(new T.HemisphereLight(0xebf4e5, 0x4e5742, 0.36));

  // 前右侧克制补光
  const sideFill = new T.DirectionalLight(0xe6eee1, 0.22);
  sideFill.position.set(5.0, 2.1, 4.4);
  scene.add(sideFill);

  // 左后方清脆轮廓光
  const rim = new T.DirectionalLight(0xf2f8ec, 0.42);
  rim.position.set(-4.6, 4.6, -4.6);
  scene.add(rim);

  // 前端屏幕下颌黄绿灯带对下方橄榄绿颈座的克制局部漫反射光（随蓄能动态增强并跟随移动）
  const chinGlowLight = new T.PointLight(0xcbf51c, 0.15, 0.56, 2.0);
  chinGlowLight.position.set(0, 0.728, 1.06);
  scene.add(chinGlowLight);

  // EMP 过载蓄能与爆发瞬态高压照亮光源（静姿强度为 0，零影响静姿验收！）
  const empFlashLight = new T.PointLight(0xe4ff48, 0, 16, 1.35);
  empFlashLight.position.set(0, 1.05, 0);
  scene.add(empFlashLight);

  const empWarmLight = new T.PointLight(0xff7a12, 0, 9.5, 1.5);
  empWarmLight.position.set(0.35, 0.85, -0.1);
  scene.add(empWarmLight);

  let currentStudioMode = 'beauty';
  let currentPartMode = 'scene';
  const contactRestX = contactShadow.position.x;
  const contactRestZ = contactShadow.position.z;

  function syncVisibility() {
    if (currentStudioMode === 'beauty') {
      backdrop.visible = true;
      reflector.visible = true;
      contactShadow.visible = currentPartMode === 'scene' || currentPartMode === 'chassis';
      shadowFloor.visible = true;
      clayFloor.visible = false;
      chinGlowLight.visible = currentPartMode !== 'chassis';
      empFlashLight.visible = true;
      empWarmLight.visible = true;
    } else if (currentStudioMode === 'clay' || currentStudioMode === 'ao') {
      backdrop.visible = false;
      reflector.visible = false;
      contactShadow.visible = false;
      shadowFloor.visible = currentStudioMode === 'clay';
      clayFloor.visible = true;
      chinGlowLight.visible = false;
      empFlashLight.visible = false;
      empWarmLight.visible = false;
    } else {
      backdrop.visible = false;
      reflector.visible = false;
      contactShadow.visible = false;
      shadowFloor.visible = false;
      clayFloor.visible = false;
      chinGlowLight.visible = false;
      empFlashLight.visible = false;
      empWarmLight.visible = false;
    }
  }

  function setMode(mode) {
    currentStudioMode = mode;
    syncVisibility();
  }

  function setPartMode(partMode) {
    currentPartMode = partMode;
    syncVisibility();
  }

  // 动画中同步接触阴影随行、主光阴影相机跟随与 EMP 动态点光
  function setMotionState({
    bodyX = 0,
    bodyY = 0,
    bodyZ = 0,
    chinIntensity = 0.15,
    flashIntensity = 0,
    warmIntensity = 0,
    crouch = 0,
  } = {}) {
    contactShadow.position.set(contactRestX + bodyX, 0.0005, contactRestZ + bodyZ);
    contactShadow.material.opacity = Math.min(1.0, 0.92 + crouch * 0.45);
    key.position.set(1.5 + bodyX, 8.8, 2.7 + bodyZ);
    key.target.position.set(bodyX, 0.78, -0.05 + bodyZ);
    key.target.updateMatrixWorld();

    chinGlowLight.position.set(bodyX, 0.728 + bodyY, 1.06 + bodyZ);
    chinGlowLight.intensity = chinIntensity;
    chinGlowLight.distance = 0.56 + Math.max(0, chinIntensity - 0.15) * 1.1;

    empFlashLight.position.set(bodyX, 1.02 + bodyY, bodyZ - 0.04);
    empFlashLight.intensity = flashIntensity;

    empWarmLight.position.set(bodyX + 0.35, 0.84 + bodyY, bodyZ - 0.16);
    empWarmLight.intensity = warmIntensity;
  }

  function resetMotionState() {
    setMotionState();
  }

  return { root: studioRoot, setMode, setPartMode, setMotionState, resetMotionState, reflector };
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

  // 机体长约 2.66m，遮蔽半径 0.22m 精细勾勒橙色凹槽、接口舱、关节鼓与倒角接缝
  const ao = new SurfaceOcclusion(
    scene,
    camera,
    320,
    240,
    undefined,
    { radius: 0.22, thickness: 0.72, samples: 14, distanceFallOff: 1.0 },
    { radius: 3, samples: 5 },
  );
  ao.blendIntensity = 0.52;

  // 高阈值极克制微光晕（threshold = 2.15，radius = 0.16）：保留实体 LED 灯条微辉，杜绝黑屏 UI 糊团与浅壳溢色
  const bloom = new UnrealBloomPass(new T.Vector2(320, 240), 0.072, 0.16, 2.15);

  // EMP 空间折射扭曲后处理通道（位于 Bloom 后、OutputPass 前，线性 HDR 空间折射并仅在 EMP 触发时启用！）
  const distortion = new ShaderPass(ShockwaveDistortionShader);
  distortion.enabled = false;

  const output = new OutputPass();
  const wire = new WireOverlay(subject, camera);
  const fxaa = new FXAAPass();

  for (const pass of [renderPass, ao, bloom, distortion, output, wire, fxaa]) composer.addPass(pass);

  const originalToneMapping = renderer.toneMapping;
  let lastDistortionActive = false;
  let lastChannel = 'beauty';
  let lastCaptureMode = null;

  function syncDistortionEnabled() {
    distortion.enabled = lastChannel === 'beauty' && !lastCaptureMode && lastDistortionActive;
  }

  function configure(channel, effects, overlay, captureMode = null) {
    lastChannel = channel;
    lastCaptureMode = captureMode;
    const beauty = (channel === 'beauty' || channel === 'clay') && captureMode !== 'matte';
    const aoOnly = channel === 'ao' && !captureMode;
    const wireOnly = channel === 'wire' && !captureMode;
    renderer.toneMapping = beauty ? originalToneMapping : T.NoToneMapping;
    renderPass.enabled = !aoOnly && !wireOnly;
    ao.enabled = aoOnly || (beauty && effects && captureMode !== 'blockout');
    bloom.enabled = channel === 'beauty' && effects && !captureMode;
    syncDistortionEnabled();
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

  const _proj = new T.Vector3();
  function setDistortion({
    worldCenter = null,
    aspect = 1.57,
    pinch = 0,
    radius1 = 0,
    strength1 = 0,
    width1 = 0.11,
    radius2 = 0,
    strength2 = 0,
    width2 = 0.085,
    chroma = 0,
  } = {}) {
    lastDistortionActive = pinch > 0.002 || strength1 > 0.002 || strength2 > 0.002;
    syncDistortionEnabled();
    if (!lastDistortionActive) return;

    const u = distortion.uniforms;
    if (worldCenter) {
      _proj.copy(worldCenter).project(camera);
      u.uCenter.value.set(_proj.x * 0.5 + 0.5, _proj.y * 0.5 + 0.5);
    }
    u.uAspect.value = aspect;
    u.uPinch.value = pinch;
    u.uRadius1.value = radius1;
    u.uStrength1.value = strength1;
    u.uWidth1.value = width1;
    u.uRadius2.value = radius2;
    u.uStrength2.value = strength2;
    u.uWidth2.value = width2;
    u.uChroma.value = chroma;
  }

  function setBloomBoost(extraStrength = 0) {
    bloom.strength = 0.072 + extraStrength;
  }

  return { composer, configure, setDistortion, setBloomBoost };
}
