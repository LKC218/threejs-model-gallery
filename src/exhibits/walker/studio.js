import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { WireOverlay } from './channels.js';
import { paintedTexture, randomStream } from './surfaces.js';
import { DEFAULT_THEME_ID, drawBiohazard, WALKER_THEMES, resolveThemeId } from './themes.js';
import { WALKER_SPECS } from './model.js';

// 深炭黑半哑光拼接地砖地面（支持原版橙边带与生化版赭黄边带）
function createStudioFloor(scene, isBio = false) {
  const rand = randomStream(505);
  const tileSize = 2.60;
  const floorSpan = 60;
  const repeats = floorSpan / tileSize;

  // 计算精确定位偏移，使砖缝严格落在 x = -1.66 与 z = +2.38 处（和参考图左下橙色线转角严丝合缝！）
  // 对旋转 -90° 绕 X 的 PlaneGeometry(floorSpan, floorSpan):
  //   u = (x + floorSpan/2) / floorSpan, v = (floorSpan/2 - z) / floorSpan
  //   贴图在 (u*repeats + offU) % 1 == 0 处画缝，解 offU 使 x = -1.66 落缝、offV 使 z = +2.38 落缝：
  const seamX = -1.42;
  const seamZ = +1.96;
  const frac = v => ((v % 1) + 1) % 1;
  const offU = frac(-((seamX + floorSpan / 2) / tileSize));
  const offV = frac(-((floorSpan / 2 - seamZ) / tileSize));

  const colorMap = paintedTexture(512, 512, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (rand() - 0.5) * 4;
      img.data[i] = 41 + n;
      img.data[i + 1] = 42 + n;
      img.data[i + 2] = 42 + n;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);

    // 清晰锐利的 V 形拼砖倒角缝（沟槽暗黑 + 缝边克制微亮缘）
    ctx.fillStyle = '#090b0b';
    ctx.fillRect(0, 0, w, 4);
    ctx.fillRect(0, 0, 4, h);
    ctx.fillStyle = 'rgba(115,120,120,0.22)';
    ctx.fillRect(0, 4, w, 2);
    ctx.fillRect(4, 0, 2, h);
    ctx.fillStyle = 'rgba(85,88,88,0.16)';
    ctx.fillRect(0, h - 2, w, 2);
    ctx.fillRect(w - 2, 0, 2, h);
  });
  colorMap.wrapS = colorMap.wrapT = T.RepeatWrapping;
  colorMap.repeat.set(repeats, repeats);
  colorMap.offset.set(offU, offV);

  const roughMap = paintedTexture(256, 256, (ctx, w, h) => {
    const r2 = randomStream(506);
    const img = ctx.createImageData(w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 212 + Math.round((r2() - 0.5) * 20);
      img.data.set([v, v, v, 255], i);
    }
    ctx.putImageData(img, 0, 0);
    ctx.fillStyle = '#ededed';
    ctx.fillRect(0, 0, w, 3);
    ctx.fillRect(0, 0, 3, h);
  });
  roughMap.wrapS = roughMap.wrapT = T.RepeatWrapping;
  roughMap.colorSpace = T.NoColorSpace;
  roughMap.repeat.set(repeats, repeats);
  roughMap.offset.set(offU, offV);

  const floorMat = new T.MeshStandardMaterial({
    name: '深炭黑拼接地砖',
    map: colorMap,
    roughnessMap: roughMap,
    roughness: 0.78,
    metalness: 0.06,
  });

  // 棚拍聚光与远景暗黑衰减：地砖、N5 喷漆与橙色标线共享衰减，右后方自然隐入纯黑摄影棚
  const applyFloorVignette = (mat, key, minVign = 0.03, backFloor = 0.05) => {
    mat.onBeforeCompile = shader => {
      shader.vertexShader =
        'varying vec3 vFloorWorld;\n' +
        shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvFloorWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader =
        'varying vec3 vFloorWorld;\n' +
        shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `
          float dCenter = length((vFloorWorld.xz - vec2(-0.85, 0.72)) * vec2(0.165, 0.135));
          float backFade = smoothstep(-1.5, -5.4, vFloorWorld.z);
          float rightBackFade = smoothstep(1.1, 4.4, -vFloorWorld.z + vFloorWorld.x * 0.45);
          float vign = clamp(1.0 - smoothstep(0.40, 1.42, dCenter), ${minVign.toFixed(2)}, 1.0);
          vign *= mix(1.0, ${backFloor.toFixed(2)}, backFade) * mix(1.0, 0.12, rightBackFade);
          gl_FragColor.rgb *= vign;
          #include <dithering_fragment>
          `,
        );
    };
    mat.customProgramCacheKey = () => key;
  };
  applyFloorVignette(floorMat, 'walker-floor-vignette');

  const floor = new T.Mesh(new T.PlaneGeometry(floorSpan, floorSpan), floorMat);
  floor.name = '摄影棚地砖地面';
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // === 地面巨幅哑光暗灰 "N5" 喷漆（按 views.hero 投影矩阵反推精确位置与尺寸，使 5 拱顶紧贴远翼舱左上边沿）===
  const n5Tex = paintedTexture(1024, 512, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, h, w, 0);
    grad.addColorStop(0, '#101012');
    grad.addColorStop(0.55, '#2d2b2f');
    grad.addColorStop(1, '#504d53');
    ctx.fillStyle = grad;
    // 超粗工业几何 "N"
    ctx.beginPath();
    ctx.moveTo(42, 464);
    ctx.lineTo(42, 44);
    ctx.lineTo(182, 44);
    ctx.lineTo(362, 304);
    ctx.lineTo(362, 44);
    ctx.lineTo(484, 44);
    ctx.lineTo(484, 464);
    ctx.lineTo(348, 464);
    ctx.lineTo(166, 200);
    ctx.lineTo(166, 464);
    ctx.closePath();
    ctx.fill();

    // 超粗工业硬折角 "5"
    ctx.beginPath();
    ctx.moveTo(564, 44);
    ctx.lineTo(962, 44);
    ctx.lineTo(962, 144);
    ctx.lineTo(682, 144);
    ctx.lineTo(682, 208);
    ctx.lineTo(876, 208);
    ctx.lineTo(972, 286);
    ctx.lineTo(972, 394);
    ctx.lineTo(876, 464);
    ctx.lineTo(558, 464);
    ctx.lineTo(558, 364);
    ctx.lineTo(836, 364);
    ctx.lineTo(850, 346);
    ctx.lineTo(850, 304);
    ctx.lineTo(836, 288);
    ctx.lineTo(564, 288);
    ctx.closePath();
    ctx.fill();
  });
  const n5Mat = new T.MeshStandardMaterial({
    name: '地面N5巨幅标漆',
    map: n5Tex,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    roughness: 0.95,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  applyFloorVignette(n5Mat, 'walker-n5-vignette', 0.64, 0.78);
  const n5Mesh = new T.Mesh(new T.PlaneGeometry(5.85, 7.05), n5Mat);
  n5Mesh.name = '地面N5喷漆';
  n5Mesh.rotation.set(-Math.PI / 2, 0, T.MathUtils.degToRad(84));
  n5Mesh.position.set(-4.35, 0.004, 0.00);
  n5Mesh.receiveShadow = true;
  n5Mesh.layers.set(1);
  scene.add(n5Mesh);

  // === 地面地砖边带（原版工业橙 / 生化版赭黄）：严格贴合 x = seamX 砖缝，前端在 z = seamZ 砖缝处干净截断！===
  const stripeLen = 5.0;
  const stripeW = 0.16;
  const stripeMat = new T.MeshStandardMaterial({
    name: isBio ? '地面赭黄标线' : '地面橙色标线',
    color: isBio ? 0xc2932e : 0xa63b14,
    roughness: 0.78,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  applyFloorVignette(stripeMat, 'walker-stripe-vignette');
  const stripe = new T.Mesh(new T.PlaneGeometry(stripeW, stripeLen), stripeMat);
  stripe.name = '地面橙色边带';
  stripe.rotation.x = -Math.PI / 2;
  // 左缘紧靠 seamX (-1.66)，前端 (最大 +Z) 精准截止在 seamZ (+2.38)！
  stripe.position.set(seamX + stripeW * 0.5 + 0.008, 0.005, seamZ - stripeLen * 0.5);
  stripe.receiveShadow = true;
  stripe.layers.set(1);
  scene.add(stripe);

  return { floor, n5Mesh, stripe };
}

function createContactShadows(scene) {
  const stamp = paintedTexture(160, 160, (ctx, w) => {
    const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(5,6,6,0.90)');
    g.addColorStop(0.45, 'rgba(7,9,9,0.62)');
    g.addColorStop(0.76, 'rgba(9,11,11,0.22)');
    g.addColorStop(1, 'rgba(11,13,12,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, w);
  });

  function addSpot(x, z, sx, sz, opacity, y) {
    const mat = new T.MeshBasicMaterial({
      map: stamp,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    const m = new T.Mesh(new T.PlaneGeometry(sx, sz), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.layers.set(1);
    scene.add(m);
    return m;
  }

  const body = addSpot(0.06, 0.06, 3.3, 3.4, 0.78, 0.007);
  const feet = WALKER_SPECS.hipCoords.map(({ foot }) => addSpot(foot[0], foot[2], 0.85, 0.85, 0.88, 0.009));
  const pos = new T.Vector3();
  return rig => {
    body.position.x = rig.bodyGroup.position.x + 0.06;
    body.position.z = rig.bodyGroup.position.z + 0.06;
    rig.legs.forEach((leg, i) => {
      leg.footGroup.getWorldPosition(pos);
      feet[i].position.x = pos.x;
      feet[i].position.z = pos.z;
      feet[i].material.opacity = 0.88 * Math.exp(-5 * Math.max(0, pos.y));
    });
  };
}

// D350 运输车同款灰绿预制混凝土隔离库房（地面拼板 + 斜射日光投影 + 地面/墙面隔离转运标识 + 赭黄库位线）
function createConcreteBay(scene) {
  const makeConcrete = (panel, seed, repX, repY) => {
    const rand = randomStream(seed);
    const map = paintedTexture(768, 768, (ctx, w, h) => {
      const pixels = ctx.createImageData(w, h);
      const base = panel ? [90, 101, 97] : [74, 83, 80];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const n = (rand() - 0.5) * 6 + 1.5 * Math.sin((x * 2 * Math.PI) / w) * Math.sin((y * 4 * Math.PI) / h);
          for (let k = 0; k < 3; k++) pixels.data[i + k] = base[k] + n;
          pixels.data[i + 3] = 255;
        }
      }
      ctx.putImageData(pixels, 0, 0);
      // 预制混凝土板缝与圆锚孔（复刻 carrier/studio.js）
      ctx.fillStyle = panel ? 'rgba(39,48,47,.90)' : 'rgba(34,42,40,.65)';
      ctx.fillRect(0, 0, w, panel ? 3 : 4);
      ctx.fillRect(0, 0, panel ? 3 : 4, h);
      ctx.fillStyle = panel ? 'rgba(178,198,188,.42)' : 'rgba(162,180,172,.24)';
      ctx.fillRect(0, panel ? 2 : 4, w, 1);
      ctx.fillRect(panel ? 2 : 4, 0, 1, h);
      if (panel) {
        for (const x of [104, 664]) {
          for (const y of [128, 640]) {
            const g = ctx.createRadialGradient(x - 1, y - 1, 0, x, y, 5);
            g.addColorStop(0, '#394440');
            g.addColorStop(0.61, '#58615d');
            g.addColorStop(1, '#788480');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, y, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    });
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.repeat.set(repX, repY);
    return new T.MeshStandardMaterial({
      name: panel ? '预制混凝土墙板' : '灰绿混凝土地坪',
      map,
      roughness: panel ? 0.92 : 0.86,
      metalness: 0.0,
    });
  };

  // 1. 混凝土地面（含斜向柔和光带衰减，让参考机位左上角有自然建筑光影层次）
  const floorMat = makeConcrete(false, 350, 26, 26);
  floorMat.onBeforeCompile = shader => {
    shader.vertexShader =
      'varying vec3 vBayWorld;\n' +
      shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvBayWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader =
      'varying vec3 vBayWorld;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float diagShadow = smoothstep(-2.4, -4.8, vBayWorld.x * 0.52 + vBayWorld.z * 0.85);
        float farDim = smoothstep(4.5, 16.0, length(vBayWorld.xz));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.71, 0.70), diagShadow * 0.85);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.76, 0.80, 0.79), farDim * 0.55);`,
      );
  };
  floorMat.customProgramCacheKey = () => 'walker-bio-bay-floor';

  const floor = new T.Mesh(new T.PlaneGeometry(90, 90), floorMat);
  floor.name = '隔离库房混凝土地面';
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // 2. 四周远距预制混凝土墙（距中心 12m，保证正面/侧面/背面/俯视全机位均在库房内部且不遮挡相机）
  const wallMat = makeConcrete(true, 351, 14, 4.2);
  wallMat.onBeforeCompile = shader => {
    shader.vertexShader =
      'varying vec3 vWallWorld;\n' +
      shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWallWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader =
      'varying vec3 vWallWorld;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float beam = smoothstep(-1.2, 2.4, vWallWorld.y - (3.8 + 0.38 * (vWallWorld.x - vWallWorld.z)));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.58, 0.63, 0.62), beam);`,
      );
  };
  wallMat.customProgramCacheKey = () => 'walker-bio-bay-wall';

  const backWall = new T.Mesh(new T.PlaneGeometry(48, 16), wallMat);
  backWall.name = '隔离库房后墙';
  backWall.position.set(0, 8, -12.0);
  backWall.receiveShadow = true;
  scene.add(backWall);

  const leftWall = new T.Mesh(new T.PlaneGeometry(48, 16), wallMat);
  leftWall.name = '隔离库房侧墙';
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-12.0, 8, 0);
  leftWall.receiveShadow = true;
  scene.add(leftWall);

  // 3. 墙面 + 地面「隔离转运 / BAY 03 / D350」生化标牌（在正面/侧面看墙牌，在参考机位/俯视看地坪标漆）
  const signTex = paintedTexture(1024, 300, (ctx, w, h) => {
    ctx.strokeStyle = ctx.fillStyle = '#dfad40';
    ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillRect(17, 17, 198, h - 34);
    drawBiohazard(ctx, 116, 149, 145, '#18211e');
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 74px "Microsoft YaHei",sans-serif';
    ctx.fillText('隔离转运', 246, 118);
    ctx.font = 'bold 34px Arial,sans-serif';
    ctx.fillText('BAY 03   /   D350', 249, 212);
  });

  const wallSignMat = new T.MeshStandardMaterial({ map: signTex, transparent: true, depthWrite: false, roughness: 0.85 });
  const wallSignBack = new T.Mesh(new T.PlaneGeometry(3.4, 1.0), wallSignMat);
  wallSignBack.name = '后墙隔离转运标牌';
  wallSignBack.position.set(-2.4, 3.6, -11.96);
  wallSignBack.layers.set(1);
  scene.add(wallSignBack);

  const wallSignLeft = new T.Mesh(new T.PlaneGeometry(3.4, 1.0), wallSignMat);
  wallSignLeft.name = '侧墙隔离转运标牌';
  wallSignLeft.rotation.y = Math.PI / 2;
  wallSignLeft.position.set(-11.96, 3.6, 2.2);
  wallSignLeft.layers.set(1);
  scene.add(wallSignLeft);

  // 参考机位左上地坪喷漆标（避开机甲投影与远侧翼舱，清晰构图）
  const floorSignMat = new T.MeshStandardMaterial({
    name: '地坪隔离库位喷漆',
    map: signTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    roughness: 0.92,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const floorSign = new T.Mesh(new T.PlaneGeometry(3.45, 1.01), floorSignMat);
  floorSign.name = '地坪隔离库位标识';
  floorSign.rotation.set(-Math.PI / 2, 0, T.MathUtils.degToRad(84));
  floorSign.position.set(-3.35, 0.005, 0.65);
  floorSign.receiveShadow = true;
  floorSign.layers.set(1);
  scene.add(floorSign);

  // 4. 赭黄库位地面虚线框（呼应运输车库位虚线）
  const dashMat = new T.MeshStandardMaterial({
    name: '库位赭黄虚线',
    color: 0xb8943c,
    roughness: 0.90,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const dashCoords = [];
  for (let i = -3; i <= 3; i++) {
    dashCoords.push([i * 1.15, 2.35, 0]);
    dashCoords.push([i * 1.15, -2.45, 0]);
  }
  const dashes = new T.InstancedMesh(new T.PlaneGeometry(0.72, 0.065), dashMat, dashCoords.length);
  const m4 = new T.Matrix4();
  const rotX = new T.Matrix4().makeRotationX(-Math.PI / 2);
  dashCoords.forEach(([x, z], idx) => {
    m4.copy(rotX).setPosition(x, 0.008, z);
    dashes.setMatrixAt(idx, m4);
  });
  dashes.name = '隔离库位地面虚线';
  dashes.receiveShadow = true;
  dashes.layers.set(1);
  scene.add(dashes);

  // 机甲左前侧单条醒目赭黄引导线
  const guide = new T.Mesh(new T.PlaneGeometry(0.14, 4.6), dashMat);
  guide.name = '库位引导黄带';
  guide.rotation.x = -Math.PI / 2;
  guide.position.set(-1.62, 0.006, 0.0);
  guide.receiveShadow = true;
  guide.layers.set(1);
  scene.add(guide);
}

export function setupStudio(scene, renderer, themeId = DEFAULT_THEME_ID) {
  const theme = WALKER_THEMES[resolveThemeId(themeId)];
  const studioMode = theme.studio;

  if (studioMode === 'concrete-bay') {
    scene.background = new T.Color(0x58635f);
    scene.fog = new T.Fog(0x58635f, 18, 42);

    const envScene = new RoomEnvironment();
    const pmrem = new T.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(envScene, 0.036);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.28;
    envScene.dispose();
    pmrem.dispose();

    createConcreteBay(scene);
    const updateContacts = createContactShadows(scene);

    // 复刻 D350 运输车日光库房布光：清朗暖白主光 + 冷灰绿天光半球 + 柔光箱 + 轮廓冷光
    const key = new T.DirectionalLight(0xf6f4e6, 2.85);
    key.position.set(8.5, 13.5, 7.2);
    key.target.position.set(0.0, 1.1, 0.0);
    scene.add(key, key.target);
    key.castShadow = true;
    Object.assign(key.shadow.camera, { left: -4.2, right: 4.2, top: 4.2, bottom: -4.2, near: 2, far: 28 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.normalBias = 0.014;
    key.shadow.bias = -0.00020;
    key.shadow.radius = 3.2;

    scene.add(new T.HemisphereLight(0xb2c8c2, 0x5d645c, 0.42));

    const rim = new T.DirectionalLight(0xd2e6e0, 0.92);
    rim.position.set(-6.5, 5.2, -5.0);
    scene.add(rim);

    const fill = new T.DirectionalLight(0xe4eef8, 0.52);
    fill.position.set(-7.0, 4.4, 6.2);
    scene.add(fill);

    RectAreaLightUniformsLib.init();
    const softbox = new T.RectAreaLight(0xedf4ff, 2.2, 5.2, 3.0);
    softbox.position.set(-3.4, 5.8, 3.6);
    softbox.lookAt(0.0, 1.4, 0.0);
    scene.add(softbox);

    return updateContacts;
  }

  scene.background = new T.Color(0x0b0d0c);
  scene.fog = new T.Fog(0x0b0d0c, 13.5, 28);

  const isBioDark = studioMode === 'dark-bio';

  // 克制柔和的工作室环境贴图
  const envScene = new RoomEnvironment();
  const pmrem = new T.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(envScene, 0.044);
  scene.environment = envRT.texture;
  scene.environmentIntensity = isBioDark ? 0.22 : 0.17;
  envScene.dispose();
  pmrem.dispose();

  createStudioFloor(scene, isBioDark);
  const updateContacts = createContactShadows(scene);

  // 1. 左上高角度定向柔主光
  const key = new T.DirectionalLight(isBioDark ? 0xfcf6e8 : 0xfcfaf4, isBioDark ? 2.68 : 2.52);
  key.position.set(-8.8, 12.2, 4.4);
  key.target.position.set(0.05, 1.1, 0.0);
  scene.add(key, key.target);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -3.8, right: 3.8, top: 3.8, bottom: -3.8, near: 2, far: 24 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.015;
  key.shadow.bias = -0.00022;
  key.shadow.radius = 3.2;

  // 2. 顶部偏左大柔光箱
  RectAreaLightUniformsLib.init();
  const topSoftbox = new T.RectAreaLight(isBioDark ? 0xf3f5f0 : 0xeef5f1, isBioDark ? 2.38 : 2.26, 5.4, 4.0);
  topSoftbox.position.set(-3.2, 6.4, 1.8);
  topSoftbox.lookAt(-0.1, 1.5, 0.0);
  scene.add(topSoftbox);

  // 3. 左前广角平行补光
  const frontFill = new T.DirectionalLight(isBioDark ? 0xdcebe8 : 0xeef3f6, isBioDark ? 0.42 : 0.26);
  frontFill.position.set(-5.2, 4.6, 5.8);
  frontFill.target.position.set(-0.5, 1.0, 0.5);
  frontFill.castShadow = false;
  scene.add(frontFill, frontFill.target);

  // 4. 半球底光（生化版提高冷灰绿漫射，确保深松石绿灰装甲在暗棚下仍清晰显色不发死黑）
  const hemi = new T.HemisphereLight(isBioDark ? 0x9bb5ae : 0x7c9c8e, isBioDark ? 0x3a372a : 0x2c231e, isBioDark ? 0.44 : 0.32);
  scene.add(hemi);

  // 5. 侧后棱边补光（生化版偏清冷灰绿白，勾勒翼舱与腿甲硬朗折角）
  const rim = new T.DirectionalLight(isBioDark ? 0xd9ebe4 : 0xf5e6d8, isBioDark ? 0.52 : 0.22);
  rim.position.set(5.5, 2.8, 1.2);
  scene.add(rim);

  // 6. 前右下方局部反弹补光（照亮石墨黑鼻头与前腿护盾折面）
  const bounceSpot = new T.SpotLight(isBioDark ? 0xf2f0e4 : 0xffe8d6, isBioDark ? 2.0 : 2.2, 8.8, 0.42, 0.86, 1.15);
  bounceSpot.position.set(3.50, 1.30, 3.60);
  bounceSpot.target.position.set(0.10, 1.25, 0.96);
  bounceSpot.castShadow = false;
  scene.add(bounceSpot, bounceSpot.target);
  return updateContacts;
}

// 仅取实体深度的轻量半分辨率 SSAO 遮蔽通道（跳过贴花和透明层，支持可调混合强度与相机投影同步）
class SurfaceSSAO extends SSAOPass {
  constructor(scene, camera, width = 320, height = 240, kernelSize = 12) {
    super(scene, camera, width, height, kernelSize);
    this.inputWidth = width;
    this.inputHeight = height;
    this.aoStrength = 0.48;
    this.copyMaterial.uniforms.aoStrength = { value: this.aoStrength };
    this.copyMaterial.fragmentShader = `
      uniform sampler2D tDiffuse;
      uniform float aoStrength;
      varying vec2 vUv;
      void main() {
        float ao = mix(1.0, texture2D(tDiffuse, vUv).r, aoStrength);
        gl_FragColor = vec4(vec3(ao), 1.0);
      }
    `;
    this.copyMaterial.needsUpdate = true;
  }

  render(renderer, write, read, ...rest) {
    this.ssaoMaterial.uniforms.cameraNear.value = this.camera.near;
    this.ssaoMaterial.uniforms.cameraFar.value = this.camera.far;
    this.ssaoMaterial.uniforms.cameraProjectionMatrix.value.copy(this.camera.projectionMatrix);
    this.ssaoMaterial.uniforms.cameraInverseProjectionMatrix.value.copy(this.camera.projectionMatrixInverse);
    this.depthRenderMaterial.uniforms.cameraNear.value = this.camera.near;
    this.depthRenderMaterial.uniforms.cameraFar.value = this.camera.far;
    this.copyMaterial.uniforms.aoStrength.value = this.output === SSAOPass.OUTPUT.Blur ? 1.0 : this.aoStrength;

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
    const scale = this.output === SSAOPass.OUTPUT.Blur ? 0.85 : 0.50;
    super.setSize(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
  }
}

export function createPipeline(renderer, scene, camera, subjects) {
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const ao = new SurfaceSSAO(scene, camera, 320, 240, 12);
  ao.kernelRadius = 0.24;
  ao.minDistance = 0.00025;
  ao.maxDistance = 0.0045;
  ao.aoStrength = 0.48;
  const output = new OutputPass();
  const wire = new WireOverlay(subjects, camera);
  const fxaa = new FXAAPass();

  for (const pass of [renderPass, ao, output, wire, fxaa]) composer.addPass(pass);

  const originalToneMapping = renderer.toneMapping;
  function configure(channel, effects, overlay) {
    const beauty = channel === 'beauty' || channel === 'clay';
    const aoOnly = channel === 'ao';
    const wireOnly = channel === 'wire';
    renderer.toneMapping = beauty ? originalToneMapping : T.NoToneMapping;
    renderPass.enabled = !aoOnly && !wireOnly;
    ao.enabled = aoOnly || (beauty && effects);
    const aoOutput = aoOnly ? SSAOPass.OUTPUT.Blur : SSAOPass.OUTPUT.Default;
    if (ao.output !== aoOutput) {
      ao.output = aoOutput;
      ao.setSize(ao.inputWidth, ao.inputHeight);
    }
    output.enabled = !aoOnly && !wireOnly;
    wire.enabled = overlay || wireOnly;
    wire.uniforms.wireOnly.value = wireOnly;
  }

  return { composer, configure };
}
