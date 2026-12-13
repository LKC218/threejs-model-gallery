import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TAVERN_SPEC, localToWorld } from './specs.js';
import { createSurfaceChannels, WireOverlay } from './channels.js';
import { AnisotropicKuwaharaPass, PainterlyGradePass } from './painterly-pass.js';

/**
 * 构建多层 Domain-Warped 动态手绘云海天空穹顶（Studio_PaintedSkyDome）
 * 精准对标原画：
 * - 冰青晴空高顶 -> 柔和海雾地平线
 * - 双层动态云系（斜向风蚀卷云 + 带冷青云底阴影与受光亮边的厚涂积云团）
 * - 瞭望塔与廊桥背后的经典斜向明亮云光裂隙
 * - 随时间缓缓沿海岸风向流动（t = 0 锁定原画构图最佳云势）
 */
function createPaintedSkyDome() {
  const skyGeo = new T.SphereGeometry(560, 56, 36);
  const skyMat = new T.ShaderMaterial({
    name: 'Duskhead_PaintedSky',
    side: T.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      // 拉开云层与冰蓝晴空对比度：精准复刻 Falloux Corentin 大气磅礴的斜掠云海与塔后亮白晴空裂隙！
      uZenith: { value: new T.Color('#64bce9') },
      uMidSky: { value: new T.Color('#97d6f5') },
      uHorizon: { value: new T.Color('#ccf0fe') },
      uCloudLit: { value: new T.Color('#ffffff') },
      uCloudMid: { value: new T.Color('#d2effc') },
      uCloudShade: { value: new T.Color('#6faece') },
      uSunGlow: { value: new T.Color('#fbfeff') },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uZenith, uMidSky, uHorizon, uCloudLit, uCloudMid, uCloudShade, uSunGlow;
      uniform float uTime;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.86, 0.5, -0.5, 0.86);
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p = rot * p * 2.03 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        float elev = clamp(d.y, -0.15, 1.0);

        // 1. 晴空底色渐变（冰青高空 -> 通透海雾天际）
        vec3 col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.24, elev));
        col = mix(col, uZenith, smoothstep(0.22, 0.68, elev));

        // 2. 透视投影云平面坐标（让云团越近地平线越扁平收束，呈现宏大空间纵深！）
        float azim = atan(d.x, -d.z);
        float skyDepth = 1.0 / (max(elev, 0.035) + 0.16);
        vec2 cloudPlane = vec2(azim * 2.15 + elev * 2.2, skyDepth * 0.42 - azim * 0.95);

        // 缓慢自然漂移（两层云速不同产生视差呼吸感）
        vec2 drift1 = vec2(-uTime * 0.014, uTime * 0.005);
        vec2 drift2 = vec2(-uTime * 0.024, uTime * 0.009);

        // 3. 强域扭曲手绘大云团（强化笔刷涡旋与鲜明云海明暗对比！）
        vec2 warp = vec2(
          fbm(cloudPlane * 0.92 + drift1 + vec2(1.2, 3.4)),
          fbm(cloudPlane * 0.92 + drift1 + vec2(5.7, 1.9))
        );
        float cumulusBase = fbm(cloudPlane * 1.18 + (warp - 0.5) * 1.95 + drift1);
        float cumulusDetail = fbm(cloudPlane * 2.65 + (warp - 0.5) * 1.35 + drift2);
        float cumulusVal = cumulusBase * 0.72 + cumulusDetail * 0.28;
        float cumulusShadow = fbm(cloudPlane * 1.18 + (warp - 0.5) * 1.95 + drift1 + vec2(-0.22, 0.26));

        // 4. 高空风蚀斜向卷云丝（沿原画左上 -> 右下大幅斜向笔刷云带）
        vec2 cirrusUv = vec2(azim * 2.6 + elev * 5.2, elev * 12.5 - azim * 2.6) + drift2;
        float cirrus = smoothstep(0.36, 0.68, fbm(cirrusUv));

        // 云层海拔权重
        float cloudVis = smoothstep(0.015, 0.11, elev) * (1.0 - smoothstep(0.68, 0.96, elev));
        float cloudMask = smoothstep(0.40, 0.64, cumulusVal) * cloudVis;
        float shadeMask = smoothstep(0.36, 0.62, cumulusShadow) * cloudVis;

        // 叠绘鲜明厚涂云海：冷青云腹阴影 -> 冰白中间云团 -> 明亮暖白受光云顶
        col = mix(col, uCloudShade * 0.88, clamp(shadeMask * 0.82, 0.0, 0.82));
        vec3 cloudCol = mix(uCloudMid, uCloudLit, smoothstep(0.46, 0.68, cumulusVal));
        col = mix(col, cloudCol, clamp(cloudMask * 0.90 + cirrus * cloudVis * 0.52, 0.0, 0.96));

        // 5. 原画核心天光特征：
        // (a) 瞭望塔与廊桥背后的经典斜向透亮云光裂隙
        float riftBand = exp(-pow((elev - 0.105 + azim * 0.22) * 13.5, 2.0))
          * smoothstep(-0.72, 0.05, azim)
          * (1.0 - smoothstep(0.28, 0.86, azim));
        // (b) 画面中上方透亮大云团高光区
        float upperSunPatch = exp(-pow((azim - 0.04) * 1.65, 2.0))
          * exp(-pow((elev - 0.28) * 4.5, 2.0));
        // (c) 右侧中空厚重蓝灰云带（呼应原画右上至右中的戏剧云层压暗节奏）
        float rightBank = smoothstep(0.08, 0.78, azim)
          * smoothstep(0.06, 0.22, elev)
          * (1.0 - smoothstep(0.32, 0.58, elev))
          * smoothstep(0.28, 0.62, cumulusShadow);

        col = mix(col, uCloudShade * 0.82, rightBank * 0.58);
        col = mix(col, uSunGlow, clamp(riftBand * 0.88 + upperSunPatch * 0.50, 0.0, 0.95));

        // 6. 地平线海天一色薄雾带
        col = mix(uHorizon, col, smoothstep(-0.06, 0.04, elev));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new T.Mesh(skyGeo, skyMat);
  mesh.name = 'Studio_PaintedSkyDome';
  mesh.userData.skipWireframe = true;
  return { mesh, material: skyMat };
}

/**
 * 构建场景灯光、动态云海天空、风格化后处理链（GTAO + Bloom + 各向异性 Kuwahara + 水粉调色纸纹 + 重心线框）及诊断通道。
 */
export function createDuskheadStudio(renderer, scene, camera, subject, { onAtmosphereTime } = {}) {
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1.01;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  scene.background = new T.Color('#c8eefe');

  const sky = createPaintedSkyDome();
  scene.add(sky.mesh);

  // 1. 半球天光
  const hemi = new T.HemisphereLight('#d4f2ff', '#2b4d42', 1.38);
  hemi.position.set(0, 60, 0);
  scene.add(hemi);

  // 2. 主日光（右前上方柔光斜射）
  const sun = new T.DirectionalLight('#fff5e4', 1.82);
  sun.position.set(42, 34, 16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 6;
  sun.shadow.camera.far = 145;
  sun.shadow.camera.left = -48;
  sun.shadow.camera.right = 48;
  sun.shadow.camera.top = 42;
  sun.shadow.camera.bottom = -38;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  sun.target.position.set(-4, 4, -14);
  scene.add(sun, sun.target);

  // 3. 左前冷青天光补光
  const fill = new T.DirectionalLight('#9ad8f0', 1.24);
  fill.position.set(-28, 18, 28);
  scene.add(fill);

  // 4. 酒馆暖光大门局部光源
  const doorInsideWorld = localToWorld(
    [TAVERN_SPEC.wingB.xMax - 0.85, 1.35, TAVERN_SPEC.glowingDoor.localZCenter],
    TAVERN_SPEC.origin,
    TAVERN_SPEC.yawDeg,
  );
  const doorSpillWorld = localToWorld(
    [TAVERN_SPEC.wingB.xMax + 1.15, 1.45, TAVERN_SPEC.glowingDoor.localZCenter + 0.15],
    TAVERN_SPEC.origin,
    TAVERN_SPEC.yawDeg,
  );

  const hearthCoreLight = new T.PointLight('#ff9430', 18.5, 12.5, 1.55);
  hearthCoreLight.position.set(...doorInsideWorld);
  scene.add(hearthCoreLight);

  const hearthSpillLight = new T.PointLight('#ffa23c', 8.2, 8.8, 1.65);
  hearthSpillLight.position.set(...doorSpillWorld);
  scene.add(hearthSpillLight);

  // 5. 后期合成链：Render -> GTAO -> Bloom -> Anisotropic Kuwahara -> Painterly Grade -> WireOverlay -> Output
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const gtaoPass = new GTAOPass(scene, camera, 1, 1);
  gtaoPass.output = GTAOPass.OUTPUT.Default;
  gtaoPass.updateGtaoMaterial({
    radius: 0.9,
    distanceExponent: 1.5,
    thickness: 1.4,
    samples: 12,
  });
  gtaoPass.enabled = true;
  // 关键防污染：GTAOPass 使用 overrideMaterial 渲染深度/法线 G-buffer，须临时屏蔽透明炊烟、云雾带与地贴，
  // 彻底杜绝半透明雾片在海面与天空留下矩形 AO 暗影或三角形印痕！
  const skipGtaoMeshes = [];
  subject.traverse(obj => {
    if (obj.isMesh && obj.userData?.skipGtao) skipGtaoMeshes.push(obj);
  });
  const origGtaoRender = gtaoPass.render.bind(gtaoPass);
  gtaoPass.render = (r, wb, rb, delta, mask) => {
    const prevVis = skipGtaoMeshes.map(m => m.visible);
    for (const m of skipGtaoMeshes) m.visible = false;
    try {
      origGtaoRender(r, wb, rb, delta, mask);
    } finally {
      for (let i = 0; i < skipGtaoMeshes.length; i++) skipGtaoMeshes[i].visible = prevVis[i];
    }
  };
  composer.addPass(gtaoPass);

  const bloomPass = new UnrealBloomPass(new T.Vector2(1, 1), 0.36, 0.58, 1.04);
  bloomPass.enabled = true;
  composer.addPass(bloomPass);

  const kuwaharaPass = new AnisotropicKuwaharaPass();
  composer.addPass(kuwaharaPass);

  const gradePass = new PainterlyGradePass();
  composer.addPass(gradePass);

  const wirePass = new WireOverlay(subject, camera);
  composer.addPass(wirePass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  let aoUserEnabled = true;
  let wireOverlayEnabled = false;
  let painterlyPreset = 'soft'; // 'soft' | 'strong' | 'off'
  let currentChannel = 'beauty';

  function syncPainterlyPasses(isBeauty) {
    if (!isBeauty) {
      kuwaharaPass.enabled = false;
      gradePass.enabled = false;
      return;
    }
    kuwaharaPass.setPreset(painterlyPreset);
    gradePass.enabled = painterlyPreset !== 'off';
    gradePass.uniforms.uEnabled.value = painterlyPreset !== 'off' ? 1.0 : 0.0;
    gradePass.uniforms.uPaperStrength.value = painterlyPreset === 'strong' ? 0.048 : 0.032;
  }

  const surfaceChannels = createSurfaceChannels(scene, subject, camera, {
    skyMesh: sky.mesh,
    onModeChange(mode) {
      const isBeauty = mode === 'beauty';
      const isAo = mode === 'ao';
      const isClay = mode === 'clay';
      const isHidden = mode === 'hidden' || mode === 'matte';

      bloomPass.enabled = isBeauty;
      hearthCoreLight.visible = isBeauty;
      hearthSpillLight.visible = isBeauty;
      syncPainterlyPasses(isBeauty);

      if (isAo) {
        gtaoPass.enabled = true;
        gtaoPass.output = GTAOPass.OUTPUT.AO;
      } else if (isBeauty || isClay) {
        gtaoPass.enabled = aoUserEnabled;
        gtaoPass.output = GTAOPass.OUTPUT.Default;
      } else {
        gtaoPass.enabled = false;
      }

      wirePass.uniforms.wireOnly.value = isHidden && currentChannel === 'wire';
      wirePass.enabled = currentChannel === 'wire' || wireOverlayEnabled;
    },
  });

  function setChannel(channel = 'beauty', captureMode = null) {
    currentChannel = channel;
    surfaceChannels.select(channel, captureMode);
    wirePass.uniforms.wireOnly.value = channel === 'wire' && !captureMode;
    wirePass.enabled = (channel === 'wire' && !captureMode) || (wireOverlayEnabled && !captureMode);
  }

  function setPainterlyPreset(preset = 'soft') {
    painterlyPreset = ['soft', 'strong', 'off'].includes(preset) ? preset : 'soft';
    syncPainterlyPasses(currentChannel === 'beauty');
  }

  function setWireOverlay(enabled) {
    wireOverlayEnabled = Boolean(enabled);
    wirePass.enabled = currentChannel === 'wire' || wireOverlayEnabled;
  }

  function setAoEnabled(enabled) {
    aoUserEnabled = Boolean(enabled);
    if (currentChannel === 'beauty' || currentChannel === 'clay') {
      gtaoPass.enabled = aoUserEnabled;
    }
  }

  function updateAtmosphere(timeSeconds = 0) {
    sky.material.uniforms.uTime.value = timeSeconds;
    onAtmosphereTime?.(timeSeconds);
    const flicker =
      timeSeconds === 0
        ? 1.0
        : 1.0 + Math.sin(timeSeconds * 4.3) * 0.08 + Math.sin(timeSeconds * 11.7) * 0.04;
    hearthCoreLight.intensity = 28 * flicker;
    hearthSpillLight.intensity = 11.5 * flicker;
  }

  function setSize(width, height) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    composer.setSize(w, h);
    gtaoPass.setSize(w, h);
    bloomPass.setSize(w, h);
    kuwaharaPass.setSize(w, h);
    gradePass.setSize(w, h);
    wirePass.setSize(w, h);
  }

  function render() {
    if (currentChannel === 'depth') {
      surfaceChannels.updateDepth();
    }
    composer.render();
  }

  function dispose() {
    surfaceChannels.dispose();
    wirePass.dispose();
    kuwaharaPass.dispose();
    gradePass.dispose();
    bloomPass.dispose();
    composer.dispose();
    sky.mesh.geometry.dispose();
    sky.material.dispose();
  }

  return {
    setChannel,
    setPainterlyPreset,
    setWireOverlay,
    setAoEnabled,
    updateAtmosphere,
    setSize,
    render,
    dispose,
  };
}
