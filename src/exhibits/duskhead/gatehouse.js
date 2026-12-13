import * as T from 'three';
import { GATEHOUSE_SPEC } from './specs.js';
import {
  applyOrganicWarp,
  computeCreasedNormals,
  createGableTriangle,
  createGabledRoof,
  createRoofDormer,
  createTaperedPrism,
  createTimberStrut,
} from './geometry.js';

/**
 * 构建中景无畸变建筑群（Gatehouse_Root）：
 * 1. 两跨严格水平屋脊后屋（Gatehouse_BackHouse：右侧高门楼厅 MainHall + 左侧低一级西附屋 WestAnnex，彻底告别屋顶顶点扭斜！）；
 * 2. 严格水平对称过街廊桥（Gatehouse_Bridge：三座人字老虎窗 + 深凹 3D 木框窗口 + 宽阔贯通拱洞净空 >= 3.1m）；
 * 3. 严格同轴铅垂 16 棱海岸瞭望塔（Gatehouse_Watchtower：leanX = 0，靠海悬崖侧附建真实阶梯防浪石护台 SeaWallBastion，
 *    360° 及正交四视图挺拔规整、绝无斜塔变形！）。
 */
export function buildGatehouse(materials) {
  const root = new T.Group();
  root.name = 'Gatehouse_Root';

  const { watchtower, bridge, backHouse } = GATEHOUSE_SPEC;

  // =========================================================================
  // 1. 真实两跨水平屋脊后屋（Gatehouse_BackHouse：MainHall 高门楼 + WestAnnex 矮附屋）
  // =========================================================================
  const backGroup = new T.Group();
  backGroup.name = 'Gatehouse_BackHouse';
  const fDepthBH = backHouse.foundationDepth;

  const buildBackTier = (tierSpec, tierName, dormerOffsets) => {
    const tg = new T.Group();
    tg.name = tierName;
    const lenX = tierSpec.xMax - tierSpec.xMin;
    const midX = (tierSpec.xMin + tierSpec.xMax) * 0.5;
    const hwZ = tierSpec.width * 0.5;

    // 深嵌坡地基座
    const plinth = new T.Mesh(
      new T.BoxGeometry(lenX + 0.08, fDepthBH + 2.25, tierSpec.width + 0.14),
      materials.plasterCool,
    );
    plinth.position.set(midX, tierSpec.baseY + (-fDepthBH + 2.25) * 0.5, backHouse.z);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    tg.add(plinth);

    // 上层半木构墙体
    const upperH = tierSpec.wallHeight - 2.2;
    const upper = new T.Mesh(
      new T.BoxGeometry(lenX, upperH, tierSpec.width),
      materials.plasterWarm,
    );
    upper.position.set(midX, tierSpec.baseY + 2.2 + upperH * 0.5, backHouse.z);
    upper.castShadow = true;
    upper.receiveShadow = true;
    tg.add(upper);

    // 严格对称东西山墙三角（xMin 与 xMax 端，屋脊严格水平！）
    for (const gx of [tierSpec.xMin + 0.17, tierSpec.xMax - 0.17]) {
      const tri = new T.Mesh(
        createGableTriangle(-hwZ, hwZ, 0, tierSpec.wallHeight, tierSpec.ridgeHeight, 0.34),
        materials.timberWallDark,
      );
      tri.rotation.y = Math.PI * 0.5;
      tri.position.set(gx, tierSpec.baseY, backHouse.z);
      tri.castShadow = true;
      tg.add(tri);
    }

    // 南北双侧立面半木构梁柱与立体凹窗（前后均完整呈现，支持 360° 与正交四视图！）
    for (const sideSign of [1, -1]) {
      const faceZ = backHouse.z + sideSign * (hwZ + 0.05);
      tg.add(createTimberStrut([tierSpec.xMin, tierSpec.baseY + 2.25, faceZ], [tierSpec.xMax, tierSpec.baseY + 2.25, faceZ], 0.16, 0.16, materials.timberDark));
      tg.add(createTimberStrut([tierSpec.xMin, tierSpec.baseY + tierSpec.wallHeight - 0.08, faceZ], [tierSpec.xMax, tierSpec.baseY + tierSpec.wallHeight - 0.08, faceZ], 0.16, 0.16, materials.timberDark));
      const bays = Math.max(2, Math.round(lenX / 1.45));
      for (let i = 0; i <= bays; i++) {
        const px = tierSpec.xMin + (lenX * i) / bays;
        tg.add(createTimberStrut([px, tierSpec.baseY, faceZ], [px, tierSpec.baseY + tierSpec.wallHeight, faceZ], 0.14, 0.16, materials.timberDark));
      }
      // 立体凹陷小窗（外框 + 深色内腔）
      const winX = midX;
      const winY = tierSpec.baseY + 3.08;
      const winFrame = new T.Mesh(new T.BoxGeometry(0.64, 0.86, 0.14), materials.timberDark);
      winFrame.position.set(winX, winY, faceZ + sideSign * 0.03);
      tg.add(winFrame);
      const winHole = new T.Mesh(new T.BoxGeometry(0.42, 0.66, 0.16), materials.darkInterior);
      winHole.position.set(winX, winY, faceZ + sideSign * 0.04);
      tg.add(winHole);
    }

    // 严格水平对称双坡瓦顶（通过局部坐标系 -90° 旋转沿 X 轴延展，绝无斜脊变形！）
    const roofWrap = new T.Group();
    roofWrap.position.set(tierSpec.xMin, tierSpec.baseY, backHouse.z);
    roofWrap.rotation.y = -Math.PI * 0.5;
    const roofMesh = new T.Mesh(
      createGabledRoof({
        xMin: -hwZ,
        xMax: hwZ,
        ridgeX: 0.0,
        wallHeight: tierSpec.wallHeight,
        ridgeHeight: tierSpec.ridgeHeight,
        zStart: 0.0,
        zEnd: -lenX,
        eaveOverhang: 0.62,
        gableOverhang: 0.42,
        thickness: 0.24,
        sag: 0.06,
        zSegs: 6,
      }),
      materials.roofMid,
    );
    roofMesh.name = `${tierName}_Roof`;
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    roofWrap.add(roofMesh);
    tg.add(roofWrap);

    // 面向前方屋坡的小老虎窗
    for (const dx of dormerOffsets) {
      const d = createRoofDormer({
        width: 1.02,
        wallH: 0.62,
        ridgeH: 1.14,
        depth: 1.35,
        wallMat: materials.timberWallDark,
        roofMat: materials.roofMid,
        timberMat: materials.timberDark,
        windowMat: materials.darkInterior,
        name: `${tierName}_Dormer`,
      });
      d.position.set(tierSpec.xMin + dx, tierSpec.baseY + tierSpec.wallHeight + 0.52, backHouse.z + hwZ * 0.62);
      tg.add(d);
    }

    return tg;
  };

  // 右跨高门楼厅（与廊桥端完美平齐衔接） + 左跨矮附屋
  backGroup.add(buildBackTier(backHouse.mainHall, 'Gatehouse_MainHall', [1.45]));
  backGroup.add(buildBackTier(backHouse.westAnnex, 'Gatehouse_WestAnnex', [1.65]));
  root.add(backGroup);

  // 1.2 严格铅垂后屋细长石烟囱（坐落于两跨交界外墙，leanX = 0）
  const bhChimneyGroup = new T.Group();
  bhChimneyGroup.name = 'Gatehouse_SlenderChimney';
  bhChimneyGroup.position.set(...backHouse.chimneyWorldPos);

  const bhShaft = new T.Mesh(
    createTaperedPrism(1.18, 1.18, 0.56, 0.56, backHouse.chimneyHeight + 2.6, { leanX: 0, leanZ: 0, heightSegs: 6 }),
    materials.chimneyStone,
  );
  bhShaft.position.y = -2.6;
  bhShaft.castShadow = true;
  bhShaft.receiveShadow = true;
  bhChimneyGroup.add(bhShaft);

  const bhButtress = new T.Mesh(
    createTaperedPrism(2.05, 1.75, 1.24, 1.24, 3.8, { leanX: 0, leanZ: -0.15, heightSegs: 4 }),
    materials.chimneyStone,
  );
  bhButtress.position.set(0, -2.0, 0.22);
  bhChimneyGroup.add(bhButtress);

  const bhCap = new T.Mesh(new T.BoxGeometry(0.76, 0.22, 0.76), materials.chimneyStone);
  bhCap.position.y = backHouse.chimneyHeight + 0.06;
  bhChimneyGroup.add(bhCap);
  root.add(bhChimneyGroup);

  // =========================================================================
  // 2. 严格水平对称过街廊桥（Gatehouse_Bridge：保留宽阔贯通拱洞净空）
  // =========================================================================
  const bridgeGroup = new T.Group();
  bridgeGroup.name = 'Gatehouse_Bridge';

  const spanLen = bridge.endX - bridge.startX;
  const midX = (bridge.startX + bridge.endX) * 0.5;
  const hwB = bridge.width * 0.5;
  const bY = bridge.floorY;

  const deckSlab = new T.Mesh(
    new T.BoxGeometry(spanLen + 0.8, 0.36, bridge.width + 0.26),
    materials.timberDark,
  );
  deckSlab.position.set(midX, bY + 0.14, bridge.z);
  deckSlab.castShadow = true;
  deckSlab.receiveShadow = true;
  bridgeGroup.add(deckSlab);

  const galleryH = bridge.wallHeight - 0.25;
  const galleryBody = new T.Mesh(
    new T.BoxGeometry(spanLen + 0.6, galleryH, bridge.width),
    materials.plasterWarm,
  );
  galleryBody.position.set(midX, bY + 0.28 + galleryH * 0.5, bridge.z);
  galleryBody.castShadow = true;
  galleryBody.receiveShadow = true;
  bridgeGroup.add(galleryBody);

  // 前后双侧立面半木构柱 + 立体凹框小窗（带窗台与过梁）
  for (const sideSign of [1, -1]) {
    const faceZ = bridge.z + sideSign * (hwB + 0.05);
    bridgeGroup.add(createTimberStrut([bridge.startX, bY + 0.35, faceZ], [bridge.endX, bY + 0.35, faceZ], 0.16, 0.14, materials.timberDark));
    bridgeGroup.add(createTimberStrut([bridge.startX, bY + bridge.wallHeight - 0.08, faceZ], [bridge.endX, bY + bridge.wallHeight - 0.08, faceZ], 0.16, 0.14, materials.timberDark));
    for (let i = 0; i <= 7; i++) {
      const px = bridge.startX + (spanLen * i) / 7;
      bridgeGroup.add(createTimberStrut([px, bY + 0.3, faceZ], [px, bY + bridge.wallHeight, faceZ], 0.13, 0.14, materials.timberDark));
    }
    for (const wx of [bridge.startX + 1.3, midX, bridge.endX - 1.3]) {
      const wFrame = new T.Mesh(new T.BoxGeometry(0.54, 0.78, 0.14), materials.timberDark);
      wFrame.position.set(wx, bY + 1.24, faceZ + sideSign * 0.02);
      bridgeGroup.add(wFrame);
      const wSill = new T.Mesh(new T.BoxGeometry(0.64, 0.09, 0.22), materials.timberDark);
      wSill.position.set(wx, bY + 0.84, faceZ + sideSign * 0.06);
      bridgeGroup.add(wSill);
      const wHole = new T.Mesh(new T.BoxGeometry(0.36, 0.6, 0.16), materials.darkInterior);
      wHole.position.set(wx, bY + 1.24, faceZ + sideSign * 0.03);
      bridgeGroup.add(wHole);
    }
  }

  // 廊桥对称双坡瓦顶
  const bridgeRoofWrap = new T.Group();
  bridgeRoofWrap.position.set(bridge.startX - 0.2, bY, bridge.z);
  bridgeRoofWrap.rotation.y = -Math.PI * 0.5;
  const bridgeRoofMesh = new T.Mesh(
    createGabledRoof({
      xMin: -hwB,
      xMax: hwB,
      ridgeX: 0.0,
      wallHeight: bridge.wallHeight,
      ridgeHeight: bridge.ridgeHeight,
      zStart: 0.0,
      zEnd: -(spanLen + 0.6),
      eaveOverhang: 0.42,
      gableOverhang: 0.2,
      thickness: 0.2,
      sag: 0.06,
      zSegs: 8,
    }),
    materials.roofMid,
  );
  bridgeRoofMesh.castShadow = true;
  bridgeRoofMesh.receiveShadow = true;
  bridgeRoofWrap.add(bridgeRoofMesh);
  bridgeGroup.add(bridgeRoofWrap);

  // 廊桥屋顶三座对称老虎窗（前后居中对称排布）
  const dormerConfigs = [
    { x: bridge.startX + 1.45, w: 0.92, wh: 0.56, rh: 1.15 },
    { x: midX, w: 1.16, wh: 0.72, rh: 1.5 },
    { x: bridge.endX - 1.45, w: 0.92, wh: 0.56, rh: 1.15 },
  ];
  for (const cfg of dormerConfigs) {
    const d = createRoofDormer({
      width: cfg.w,
      wallH: cfg.wh,
      ridgeH: cfg.rh,
      depth: 1.45,
      wallMat: materials.timberWallDark,
      roofMat: materials.roofMid,
      timberMat: materials.timberDark,
      windowMat: materials.darkInterior,
      name: 'Bridge_Dormer',
    });
    d.position.set(cfg.x, bY + bridge.wallHeight + 0.26, bridge.z + hwB * 0.72);
    bridgeGroup.add(d);
  }

  // 左侧垂直石桥墩与对称重型弧形斜木撑（保留宽阔中央净空）
  const leftPierGeo = computeCreasedNormals(
    createTaperedPrism(2.05, bridge.width + 0.2, 1.55, bridge.width, bY + 0.55, { leanX: 0, heightSegs: 4 }),
    30,
  );
  const leftPier = new T.Mesh(leftPierGeo, materials.chimneyStone);
  leftPier.name = 'Gatehouse_Bridge_LeftPier';
  leftPier.position.set(bridge.startX + 0.35, -0.5, bridge.z);
  leftPier.castShadow = true;
  leftPier.receiveShadow = true;
  bridgeGroup.add(leftPier);

  const addArchBraceSet = (zPos) => {
    bridgeGroup.add(createTimberStrut([bridge.startX + 0.95, 2.35, zPos], [bridge.startX + 2.25, bY + 0.08, zPos], 0.34, 0.34, materials.timberDark));
    bridgeGroup.add(createTimberStrut([bridge.startX + 0.95, 3.75, zPos], [bridge.startX + 2.85, bY + 0.08, zPos], 0.24, 0.26, materials.timberDark));
    bridgeGroup.add(createTimberStrut([bridge.endX - 0.55, 2.45, zPos], [bridge.endX - 1.85, bY + 0.08, zPos], 0.34, 0.34, materials.timberDark));
    bridgeGroup.add(createTimberStrut([bridge.endX - 0.45, 3.85, zPos], [bridge.endX - 2.35, bY + 0.08, zPos], 0.24, 0.26, materials.timberDark));
    bridgeGroup.add(createTimberStrut([bridge.startX + 1.0, bY - 0.05, zPos], [midX, bY + 0.14, zPos], 0.28, 0.32, materials.timberDark));
    bridgeGroup.add(createTimberStrut([midX, bY + 0.14, zPos], [bridge.endX - 0.4, bY - 0.05, zPos], 0.28, 0.32, materials.timberDark));
  };
  addArchBraceSet(bridge.z + hwB - 0.22);
  addArchBraceSet(bridge.z - hwB + 0.22);

  root.add(bridgeGroup);

  // =========================================================================
  // 3. 严格铅垂同轴海岸瞭望塔（Gatehouse_Watchtower，leanX = 0！）+ 靠海侧防浪石护台
  // =========================================================================
  const towerGroup = new T.Group();
  towerGroup.name = 'Gatehouse_Watchtower';
  towerGroup.position.set(...watchtower.center);

  const sides = watchtower.sides;
  const fDepthT = watchtower.foundationDepth;
  const shaftH = watchtower.shaftHeight;
  const r0 = watchtower.baseRadius;
  const r1 = watchtower.topRadius;

  // 3.1 严格同轴旋转对称的 16 棱收分石塔身（底部深延至 y = -fDepthT 扎入岩基，零偏心歪斜！）
  const buildTowerShaftGeo = () => {
    const hSegs = 12;
    const positions = [];
    const uvs = [];
    const indices = [];
    const totalH = shaftH + fDepthT;

    for (let j = 0; j <= hSegs; j++) {
      const t = j / hSegs;
      const y = -fDepthT + totalH * t;
      const tAbove = Math.max(0, y / shaftH);
      // 经典中世纪石塔优雅等向收分（从底径 3.12m 匀称收窄至顶径 2.08m，360° 完全旋转对称）
      const radius = r0 + (r1 - r0) * tAbove + (1 - tAbove) * (1 - tAbove) * 0.14;
      for (let i = 0; i <= sides; i++) {
        const ang = (i / sides) * Math.PI * 2;
        positions.push(Math.cos(ang) * radius, y, Math.sin(ang) * radius);
        uvs.push((i / sides) * 3.0, t * 3.2);
      }
    }

    const row = sides + 1;
    for (let j = 0; j < hSegs; j++) {
      for (let i = 0; i < sides; i++) {
        const a = j * row + i;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    applyOrganicWarp(geo, { ampX: 0.025, ampY: 0.015, ampZ: 0.025, freq: 0.45, lockBottomY: -fDepthT + 0.5 });
    return computeCreasedNormals(geo, 26);
  };

  const shaftMesh = new T.Mesh(buildTowerShaftGeo(), materials.towerStone);
  shaftMesh.name = 'Watchtower_Shaft';
  shaftMesh.castShadow = true;
  shaftMesh.receiveShadow = true;
  towerGroup.add(shaftMesh);

  // 3.2 靠海迎浪侧（+X 悬崖面）真实工程阶梯防浪石护台（Sea-wall Talus Bastion）
  // 既符合海边瞭望塔抵御风暴巨浪与稳固悬崖地基的真实建筑构造，又自然赋予右侧塔基宽厚沉稳的海岸外观！
  const sw = watchtower.seaWallPlinth;
  const bastionGroup = new T.Group();
  bastionGroup.name = 'Watchtower_SeaWallBastion';

  const bastionBaseGeo = computeCreasedNormals(
    createTaperedPrism(
      sw.width + 1.0,
      sw.depth + 0.8,
      sw.width * 0.55,
      sw.depth * 0.68,
      sw.height + sw.foundationDepth,
      { leanX: -0.45, heightSegs: 5 },
    ),
    28,
  );
  const bastionMesh = new T.Mesh(bastionBaseGeo, materials.towerStone);
  bastionMesh.position.set(sw.offsetX, -sw.foundationDepth, 0);
  bastionMesh.castShadow = true;
  bastionMesh.receiveShadow = true;
  bastionGroup.add(bastionMesh);

  // 护台顶部倾斜压顶石板（排水坡面朝海侧，构造严谨）
  const bastionCap = new T.Mesh(
    new T.BoxGeometry(sw.width * 0.68, 0.24, sw.depth * 0.72),
    materials.rockLight,
  );
  bastionCap.position.set(sw.offsetX - 0.35, sw.height + 0.06, 0);
  bastionCap.rotation.z = -0.22;
  bastionGroup.add(bastionCap);
  towerGroup.add(bastionGroup);

  // 3.3 塔身上段 360° 均匀分布的 10 扇立体石框凹陷箭孔窗
  const slitY = shaftH - 1.55;
  const slitT = slitY / shaftH;
  const slitR = r0 + (r1 - r0) * slitT + (1 - slitT) * (1 - slitT) * 0.14;
  const slitCount = 10;
  for (let i = 0; i < slitCount; i++) {
    const ang = (i / slitCount) * Math.PI * 2 + 0.14;
    const slitGroup = new T.Group();
    slitGroup.position.set(Math.cos(ang) * (slitR - 0.03), slitY, Math.sin(ang) * (slitR - 0.03));
    slitGroup.rotation.y = Math.atan2(Math.cos(ang), Math.sin(ang));

    const frame = new T.Mesh(new T.BoxGeometry(0.44, 0.98, 0.18), materials.towerStone);
    slitGroup.add(frame);
    const sill = new T.Mesh(new T.BoxGeometry(0.52, 0.1, 0.24), materials.rockLight);
    sill.position.set(0, -0.5, 0.04);
    slitGroup.add(sill);
    const hole = new T.Mesh(new T.BoxGeometry(0.24, 0.78, 0.14), materials.darkInterior);
    hole.position.z = 0.06;
    slitGroup.add(hole);
    towerGroup.add(slitGroup);
  }

  // 3.4 严格同轴挑檐木回廊（Hoarding Gallery）
  const hoardY = shaftH - 0.05;
  const hoardR = r1 + 0.34;
  const hoardH = watchtower.hoardingHeight;

  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const corbel = new T.Mesh(new T.BoxGeometry(0.2, 0.56, 0.44), materials.timberDark);
    corbel.position.set(Math.cos(ang) * (r1 + 0.1), hoardY - 0.24, Math.sin(ang) * (r1 + 0.1));
    corbel.rotation.y = Math.atan2(Math.cos(ang), Math.sin(ang));
    corbel.rotation.x = 0.35;
    towerGroup.add(corbel);
  }

  const parapetH = hoardH * 0.62;
  const parapetGeo = computeCreasedNormals(
    new T.CylinderGeometry(hoardR + 0.04, hoardR - 0.06, parapetH, sides, 1, false),
    26,
  );
  const parapetMesh = new T.Mesh(parapetGeo, materials.hoardingWood);
  parapetMesh.position.set(0, hoardY + parapetH * 0.5, 0);
  parapetMesh.castShadow = false;
  parapetMesh.receiveShadow = true;
  towerGroup.add(parapetMesh);

  const slotH = hoardH * 0.38;
  const slotCore = new T.Mesh(
    new T.CylinderGeometry(r1 - 0.18, r1 - 0.18, slotH + 0.06, sides),
    materials.darkInterior,
  );
  slotCore.position.set(0, hoardY + parapetH + slotH * 0.5, 0);
  towerGroup.add(slotCore);

  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const post = new T.Mesh(new T.BoxGeometry(0.14, slotH + 0.08, 0.14), materials.timberDark);
    post.position.set(Math.cos(ang) * (hoardR - 0.04), hoardY + parapetH + slotH * 0.5, Math.sin(ang) * (hoardR - 0.04));
    towerGroup.add(post);
  }

  // 3.5 严格同轴旋转对称微凹尖锥瓦顶（零斜锥变形！）
  const spireBaseY = hoardY + hoardH - 0.04;
  const spireH = watchtower.spireHeight;
  const spireR = hoardR + 0.44;

  const buildSpireGeo = () => {
    const rSegs = 12;
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let j = 0; j <= rSegs; j++) {
      const t = j / rSegs;
      const y = spireBaseY + spireH * t;
      const rad = Math.max(0.03, spireR * Math.pow(1 - t, 1.18));
      for (let i = 0; i <= sides; i++) {
        const ang = (i / sides) * Math.PI * 2;
        positions.push(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
        uvs.push((i / sides) * 3.5, t * 2.5);
      }
    }
    const row = sides + 1;
    for (let j = 0; j < rSegs; j++) {
      for (let i = 0; i < sides; i++) {
        const a = j * row + i;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return computeCreasedNormals(geo, 30);
  };

  const spireMesh = new T.Mesh(buildSpireGeo(), materials.towerSpire);
  spireMesh.name = 'Watchtower_Spire';
  spireMesh.castShadow = true;
  spireMesh.receiveShadow = true;
  towerGroup.add(spireMesh);

  const spireUnder = new T.Mesh(new T.CircleGeometry(spireR, sides), materials.timberDark);
  spireUnder.rotation.x = Math.PI * 0.5;
  spireUnder.position.set(0, spireBaseY + 0.02, 0);
  towerGroup.add(spireUnder);

  // 3.6 严格同轴铅垂铁旗杆与动态蓝白燕尾飘旗
  const apexY = spireBaseY + spireH;
  const poleH = watchtower.flagPoleHeight;

  const pole = new T.Mesh(new T.CylinderGeometry(0.032, 0.055, poleH + 0.25, 8), materials.timberDark);
  pole.position.set(0, apexY + poleH * 0.5 - 0.1, 0);
  towerGroup.add(pole);

  const finialBall = new T.Mesh(new T.SphereGeometry(0.1, 8, 6), materials.timberDark);
  finialBall.position.set(0, apexY + poleH, 0);
  towerGroup.add(finialBall);

  const flagSegsX = 24;
  const flagSegsY = 4;
  const flagLen = watchtower.flagLength;
  const flagH = 0.56;
  const flagGeo = new T.BufferGeometry();
  const fPositions = new Float32Array((flagSegsX + 1) * (flagSegsY + 1) * 3);
  const fBaseX = new Float32Array((flagSegsX + 1) * (flagSegsY + 1));
  const fBaseY = new Float32Array((flagSegsX + 1) * (flagSegsY + 1));
  const fUvs = new Float32Array((flagSegsX + 1) * (flagSegsY + 1) * 2);
  const fIndices = [];

  for (let iy = 0; iy <= flagSegsY; iy++) {
    const v = iy / flagSegsY;
    for (let ix = 0; ix <= flagSegsX; ix++) {
      const u = ix / flagSegsX;
      const idx = iy * (flagSegsX + 1) + ix;
      const notch = u > 0.86 ? (1 - Math.abs(v - 0.5) * 2) * (u - 0.86) * 2.2 : 0;
      const x = -(u - notch * 0.45) * flagLen;
      const halfH = flagH * 0.5 * (1 - u * 0.24);
      const y = (v - 0.5) * 2 * halfH;
      fBaseX[idx] = x;
      fBaseY[idx] = y;
      fPositions[idx * 3] = x;
      fPositions[idx * 3 + 1] = y;
      fPositions[idx * 3 + 2] = 0;
      fUvs[idx * 2] = u;
      fUvs[idx * 2 + 1] = v;
    }
  }
  for (let iy = 0; iy < flagSegsY; iy++) {
    for (let ix = 0; ix < flagSegsX; ix++) {
      const a = iy * (flagSegsX + 1) + ix;
      const b = a + 1;
      const c = a + (flagSegsX + 1);
      const d = c + 1;
      fIndices.push(a, c, b, b, c, d);
    }
  }
  flagGeo.setAttribute('position', new T.BufferAttribute(fPositions, 3));
  flagGeo.setAttribute('uv', new T.BufferAttribute(fUvs, 2));
  flagGeo.setIndex(fIndices);
  flagGeo.computeVertexNormals();

  const flagMesh = new T.Mesh(flagGeo, materials.flag);
  flagMesh.name = 'Watchtower_Flag';
  flagMesh.position.set(0, apexY + poleH - 0.24, 0);
  flagMesh.userData.dynamicGeometry = true;
  flagMesh.userData.flagBaseX = fBaseX;
  flagMesh.userData.flagBaseY = fBaseY;
  flagMesh.userData.flagSegsX = flagSegsX;
  flagMesh.userData.flagSegsY = flagSegsY;
  flagMesh.userData.flagLen = flagLen;
  towerGroup.add(flagMesh);

  root.add(towerGroup);

  return { root, flagMesh };
}
