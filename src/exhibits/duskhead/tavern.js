import * as T from 'three';
import { TAVERN_SPEC } from './specs.js';
import {
  applyOrganicWarp,
  computeCreasedNormals,
  createGableTriangle,
  createGabledRoof,
  createRoofDormer,
  createTaperedPrism,
  createTimberStrut,
  createWallWithOpenings,
} from './geometry.js';

/**
 * 构建 3D 深凹木框窗户（带外挑木窗台、过梁、凹陷内框、十字窗棂与发光/暗色玻璃，360° 近景立体无纸片感）
 */
function createRecessedWindow({ width, height, depth = 0.24, timberMat, paneMat, glowing = false, withShutter = false }) {
  const g = new T.Group();
  const frameT = 0.11;

  // 外框四边（突显真实窗框厚度）
  const topLintel = new T.Mesh(new T.BoxGeometry(width + 0.34, frameT * 1.25, depth + 0.12), timberMat);
  topLintel.position.set(0, height * 0.5 + frameT * 0.55, 0.04);
  topLintel.castShadow = true;
  g.add(topLintel);

  const sill = new T.Mesh(new T.BoxGeometry(width + 0.32, frameT * 1.1, depth + 0.18), timberMat);
  sill.position.set(0, -height * 0.5 - frameT * 0.45, 0.07);
  sill.castShadow = true;
  g.add(sill);

  for (const sx of [-1, 1]) {
    const jamb = new T.Mesh(new T.BoxGeometry(frameT, height, depth + 0.04), timberMat);
    jamb.position.set(sx * (width * 0.5 + frameT * 0.4), 0, 0.01);
    jamb.castShadow = true;
    g.add(jamb);
  }

  // 十字细木窗棂
  const vBar = new T.Mesh(new T.BoxGeometry(0.065, height, 0.07), timberMat);
  vBar.position.set(0, 0, -0.02);
  g.add(vBar);
  const hBar = new T.Mesh(new T.BoxGeometry(width, 0.065, 0.07), timberMat);
  hBar.position.set(0, height * 0.06, -0.02);
  g.add(hBar);

  // 退入墙内的玻璃/暖光面板（严格位于窗框内侧，杜绝 Z-fighting）
  const pane = new T.Mesh(new T.PlaneGeometry(width + 0.04, height + 0.04), paneMat);
  pane.position.set(0, 0, -depth * 0.38);
  if (glowing) pane.userData.isEmissivePane = true;
  g.add(pane);

  if (withShutter) {
    // 向右侧外开的真实厚度木百叶窗扇（带两根横撑木板条）
    const shW = width * 0.68;
    const shH = height * 0.98;
    const shutter = new T.Group();
    shutter.position.set(width * 0.5 + frameT * 0.6, 0, 0.06);
    shutter.rotation.y = 0.24;
    const leaf = new T.Mesh(new T.BoxGeometry(shW, shH, 0.07), timberMat);
    leaf.position.set(shW * 0.5, 0, 0);
    leaf.castShadow = true;
    shutter.add(leaf);
    for (const sy of [-shH * 0.3, shH * 0.3]) {
      const batten = new T.Mesh(new T.BoxGeometry(shW * 0.94, 0.08, 0.1), timberMat);
      batten.position.set(shW * 0.5, sy, 0.01);
      shutter.add(batten);
    }
    g.add(shutter);
  }

  return g;
}

/**
 * 构建完全对称、无透视畸变的前景海岸中世纪酒馆总成（Tavern_Root）：
 * - Wing A（前厅）与 Wing B（后主厅）严格共轴对称等坡双坡顶（ridgeX = 0），
 *   在 z = -6.2m 处以完整错层山墙洁净交接，360° 与正交四视图零穿模零歪斜；
 * - 主石烟囱与远端小烟囱均严格铅垂（leanX = 0）；
 * - 所有门窗采用真洞口挖空或深凹立体窗框/过梁/窗台，背面与左侧壁均补全半木构架与窗洞。
 */
export function buildTavern(materials) {
  const root = new T.Group();
  root.name = 'Tavern_Root';
  root.position.set(...TAVERN_SPEC.origin);
  root.rotation.y = (TAVERN_SPEC.yawDeg * Math.PI) / 180;

  const { wingA, wingB, mainChimney, smallChimney, glowingDoor, secondDoor } = TAVERN_SPEC;

  // =========================================================================
  // 1. Wing A（前山墙厅：严格对称等坡 x ∈ [-4.6, +4.6], z ∈ [0, -6.2]）
  // =========================================================================
  const wingAGroup = new T.Group();
  wingAGroup.name = 'Tavern_WingA';
  const hwA = wingA.width * 0.5;
  const fDepthA = wingA.foundationDepth;

  // 1.1 深嵌山体的底层石/灰泥基座（y ∈ [-fDepthA, 2.08]）
  const plinthA = new T.Mesh(
    new T.BoxGeometry(wingA.width + 0.14, fDepthA + 2.08, wingA.length + 0.08),
    materials.plasterCool,
  );
  plinthA.name = 'Tavern_WingA_Foundation';
  plinthA.position.set(0, (-fDepthA + 2.08) * 0.5, -wingA.length * 0.5);
  plinthA.castShadow = true;
  plinthA.receiveShadow = true;
  wingAGroup.add(plinthA);

  // 1.2 上层墙体（y ∈ [2.0, wallHeight]）
  const upperH_A = wingA.wallHeight - 2.0;
  const upperBodyA = new T.Mesh(
    new T.BoxGeometry(wingA.width - 0.06, upperH_A, wingA.length - 0.04),
    materials.timberWallDark,
  );
  upperBodyA.position.set(0, 2.0 + upperH_A * 0.5, -wingA.length * 0.5);
  upperBodyA.castShadow = true;
  upperBodyA.receiveShadow = true;
  wingAGroup.add(upperBodyA);

  // 1.3 前山墙对称三角封板（z = 0）
  const frontGableTri = new T.Mesh(
    createGableTriangle(-hwA, hwA, 0.0, wingA.wallHeight, wingA.ridgeHeight, 0.36),
    materials.timberWallDark,
  );
  frontGableTri.position.z = -0.18;
  frontGableTri.castShadow = true;
  frontGableTri.receiveShadow = true;
  wingAGroup.add(frontGableTri);

  // 1.4 前山墙对称半木构架（水平腰梁 + 檐梁 + 领梁 + 对称立柱与斜撑）
  const gableZ = 0.07;
  const beamMat = materials.timberDark;
  wingAGroup.add(createTimberStrut([-hwA - 0.05, 2.06, gableZ], [hwA + 0.05, 2.06, gableZ], 0.24, 0.22, beamMat));
  wingAGroup.add(createTimberStrut([-hwA - 0.05, wingA.wallHeight - 0.08, gableZ], [hwA + 0.05, wingA.wallHeight - 0.08, gableZ], 0.24, 0.22, beamMat));

  const collarY = 6.2;
  const halfCollarX = hwA * ((wingA.ridgeHeight - collarY) / (wingA.ridgeHeight - wingA.wallHeight));
  wingAGroup.add(createTimberStrut([-halfCollarX, collarY, gableZ], [halfCollarX, collarY, gableZ], 0.2, 0.2, beamMat));

  const roofYAtX_A = (x) => wingA.wallHeight + Math.max(0, 1 - Math.abs(x) / hwA) * (wingA.ridgeHeight - wingA.wallHeight);
  const gablePostXs = [-4.52, -3.02, -1.52, 0.0, 1.52, 3.02, 4.52];
  for (const px of gablePostXs) {
    const topY = Math.min(roofYAtX_A(px) - 0.06, wingA.ridgeHeight - 0.05);
    wingAGroup.add(createTimberStrut([px, 0.0, gableZ], [px, topY, gableZ], 0.19, 0.2, beamMat));
  }
  // 左右对称经典木斜撑
  wingAGroup.add(createTimberStrut([-4.5, 2.08, gableZ], [-3.02, 4.46, gableZ], 0.15, 0.18, beamMat));
  wingAGroup.add(createTimberStrut([-0.02, 2.08, gableZ], [1.52, 4.46, gableZ], 0.15, 0.18, beamMat));
  wingAGroup.add(createTimberStrut([1.52, 4.46, gableZ], [3.02, 2.08, gableZ], 0.15, 0.18, beamMat));
  wingAGroup.add(createTimberStrut([3.02, 2.08, gableZ], [4.5, 4.46, gableZ], 0.15, 0.18, beamMat));
  // 山墙斜椽封檐板
  wingAGroup.add(createTimberStrut([-hwA - 0.48, wingA.wallHeight - 0.42, gableZ + 0.12], [0.0, wingA.ridgeHeight + 0.08, gableZ + 0.12], 0.24, 0.26, beamMat));
  wingAGroup.add(createTimberStrut([0.0, wingA.ridgeHeight + 0.08, gableZ + 0.12], [hwA + 0.48, wingA.wallHeight - 0.42, gableZ + 0.12], 0.24, 0.26, beamMat));

  // 1.5 前山墙拱门雨棚入口 + 6 级石阶
  const porchGroup = new T.Group();
  porchGroup.name = 'Tavern_LeftPorch';
  porchGroup.position.set(-1.85, 2.05, 0.05);

  const porchDoorWall = new T.Mesh(
    createWallWithOpenings(1.9, 2.7, 0.34, [{ x: 0, y: 0.04, w: 1.15, h: 2.15, archTop: true }]),
    materials.timberDark,
  );
  porchDoorWall.position.z = 0.24;
  porchGroup.add(porchDoorWall);

  const porchDoorInner = new T.Mesh(new T.BoxGeometry(1.18, 2.18, 0.12), materials.darkInterior);
  porchDoorInner.position.set(0, 1.1, 0.08);
  porchGroup.add(porchDoorInner);

  const porchRoof = new T.Mesh(
    createGabledRoof({
      xMin: -1.06,
      xMax: 1.06,
      ridgeX: 0,
      wallHeight: 2.25,
      ridgeHeight: 3.62,
      zStart: 1.15,
      zEnd: -0.2,
      eaveOverhang: 0.24,
      gableOverhang: 0.18,
      thickness: 0.14,
      sag: 0.015,
      zSegs: 3,
    }),
    materials.roofDark,
  );
  porchRoof.castShadow = true;
  porchGroup.add(porchRoof);

  porchGroup.add(createTimberStrut([-0.86, 0, 0.85], [-0.86, 2.3, 0.85], 0.15, 0.15, beamMat));
  porchGroup.add(createTimberStrut([0.86, 0, 0.85], [0.86, 2.3, 0.85], 0.15, 0.15, beamMat));
  porchGroup.add(createTimberStrut([-0.86, 1.82, 0.85], [0, 2.52, 0.85], 0.11, 0.11, beamMat));
  porchGroup.add(createTimberStrut([0.86, 1.82, 0.85], [0, 2.52, 0.85], 0.11, 0.11, beamMat));

  const landing = new T.Mesh(new T.BoxGeometry(2.3, 2.3, 1.32), materials.chimneyStone);
  landing.position.set(0, -1.15, 0.6);
  landing.receiveShadow = true;
  porchGroup.add(landing);

  for (let s = 0; s < 6; s++) {
    const stepH = 1.95 - s * 0.24;
    const step = new T.Mesh(new T.BoxGeometry(0.42, stepH, 1.06), materials.chimneyStone);
    step.position.set(1.2 + s * 0.34, -0.12 - s * 0.24 - stepH * 0.5 + 0.14, 0.6);
    step.receiveShadow = true;
    step.castShadow = true;
    porchGroup.add(step);
  }
  wingAGroup.add(porchGroup);

  // 1.6 前山墙 3D 深凹暖光方窗
  const gableWin = createRecessedWindow({
    width: 0.72,
    height: 0.84,
    depth: 0.22,
    timberMat: materials.timberDark,
    paneMat: materials.windowGlow,
    glowing: true,
  });
  gableWin.position.set(0.62, 5.42, gableZ + 0.08);
  wingAGroup.add(gableWin);

  // 1.7 Wing A 严格对称双坡瓦顶（在 z = -wingA.length 处洁净止于 Wing B 高山墙前，零穿插！）
  const roofAMesh = new T.Mesh(
    createGabledRoof({
      xMin: -hwA,
      xMax: hwA,
      ridgeX: 0.0,
      wallHeight: wingA.wallHeight,
      ridgeHeight: wingA.ridgeHeight,
      zStart: 0.0,
      zEnd: -wingA.length + 0.35,
      eaveOverhang: 0.68,
      gableOverhang: 0.56,
      thickness: 0.26,
      sag: 0.08,
      zSegs: 8,
    }),
    materials.roofDark,
  );
  roofAMesh.name = 'Tavern_WingA_Roof';
  roofAMesh.castShadow = true;
  roofAMesh.receiveShadow = true;
  wingAGroup.add(roofAMesh);

  // 1.8 Wing A 右侧坡面暖光老虎窗（规范垂直立于右坡面朝向 +X 道路侧）
  const dormerA = createRoofDormer({
    width: 1.48,
    wallH: 1.04,
    ridgeH: 1.84,
    depth: 2.35,
    wallMat: materials.timberWallDark,
    roofMat: materials.roofDark,
    timberMat: materials.timberDark,
    windowMat: materials.windowGlow,
    glowing: true,
    name: 'Tavern_RoofDormer',
  });
  dormerA.position.set(2.52, 5.48, -1.65);
  dormerA.rotation.y = Math.PI * 0.5;
  wingAGroup.add(dormerA);

  // Wing A 左侧靠山外墙半木构立柱与横梁（360° 环绕与正交侧视完整端正）
  const leftX_A = -hwA - 0.04;
  wingAGroup.add(createTimberStrut([leftX_A, 2.06, 0], [leftX_A, 2.06, -wingA.length], 0.16, 0.18, beamMat));
  wingAGroup.add(createTimberStrut([leftX_A, wingA.wallHeight - 0.08, 0], [leftX_A, wingA.wallHeight - 0.08, -wingA.length], 0.16, 0.18, beamMat));
  for (const lz of [-0.15, -2.1, -4.1, -6.05]) {
    wingAGroup.add(createTimberStrut([leftX_A, 0.0, lz], [leftX_A, wingA.wallHeight, lz], 0.16, 0.18, beamMat));
  }

  root.add(wingAGroup);

  // =========================================================================
  // 2. Wing B（共轴拔高后主厅：严格对称等坡 x ∈ [-4.6, +4.6], z ∈ [-6.2, -18.0]）
  // =========================================================================
  const wingBGroup = new T.Group();
  wingBGroup.name = 'Tavern_WingB';
  const widthB = wingB.xMax - wingB.xMin;
  const hwB = widthB * 0.5;
  const centerZB = wingB.localZStart - wingB.length * 0.5;
  const fDepthB = wingB.foundationDepth;
  const wallT = 0.42;

  // 2.1 深嵌山体基座裙边
  const plinthB = new T.Mesh(
    new T.BoxGeometry(widthB + 0.14, fDepthB + 0.12, wingB.length + 0.1),
    materials.plasterWarm,
  );
  plinthB.name = 'Tavern_WingB_Foundation';
  plinthB.position.set(0, (-fDepthB + 0.12) * 0.5, centerZB);
  plinthB.castShadow = true;
  plinthB.receiveShadow = true;
  wingBGroup.add(plinthB);

  // 2.2 左侧靠山壁、远端山墙与前交接隔墙
  const leftWallB = new T.Mesh(
    new T.BoxGeometry(wallT, wingB.wallHeight, wingB.length),
    materials.plasterCool,
  );
  leftWallB.position.set(wingB.xMin + wallT * 0.5, wingB.wallHeight * 0.5, centerZB);
  leftWallB.castShadow = true;
  leftWallB.receiveShadow = true;
  wingBGroup.add(leftWallB);

  const farWallB = new T.Mesh(
    new T.BoxGeometry(widthB, wingB.wallHeight, wallT),
    materials.plasterWarm,
  );
  farWallB.position.set(0, wingB.wallHeight * 0.5, wingB.localZStart - wingB.length + wallT * 0.5);
  farWallB.castShadow = true;
  farWallB.receiveShadow = true;
  wingBGroup.add(farWallB);

  // Wing B 严格对称前后山墙三角（前三角在 z = -6.2 形成真实错层拔高山墙，彻底无穿模！）
  const frontTriB = new T.Mesh(
    createGableTriangle(-hwB, hwB, 0.0, wingB.wallHeight - 0.1, wingB.ridgeHeight, 0.36),
    materials.timberWallDark,
  );
  frontTriB.position.z = wingB.localZStart - 0.18;
  frontTriB.castShadow = true;
  wingBGroup.add(frontTriB);

  const farTriB = new T.Mesh(
    createGableTriangle(-hwB, hwB, 0.0, wingB.wallHeight - 0.1, wingB.ridgeHeight, 0.36),
    materials.timberWallDark,
  );
  farTriB.position.z = wingB.localZStart - wingB.length + 0.18;
  wingBGroup.add(farTriB);

  // 2.3 Wing B 右侧立面（真挖空门洞与窗洞！）
  const door1LocalX = centerZB - glowingDoor.localZCenter;
  const door2LocalX = centerZB - secondDoor.localZCenter;
  const win1LocalX = door1LocalX + 0.12;
  const win2LocalX = door2LocalX - 0.65;
  const win3LocalX = centerZB - (wingB.localZStart - wingB.length + 1.45);

  const rightFacadeGeo = createWallWithOpenings(wingB.length, wingB.wallHeight, wallT, [
    { x: door1LocalX, y: 0.02, w: glowingDoor.width, h: glowingDoor.height },
    { x: win1LocalX, y: 3.12, w: 0.92, h: 1.05 },
    { x: door2LocalX, y: 0.02, w: secondDoor.width, h: secondDoor.height },
    { x: win2LocalX, y: 3.22, w: 0.64, h: 0.74 },
    { x: win3LocalX, y: 3.18, w: 0.64, h: 0.74 },
  ]);
  const rightFacade = new T.Mesh(rightFacadeGeo, materials.plasterWarm);
  rightFacade.name = 'Tavern_WingB_RightFacade';
  rightFacade.rotation.y = Math.PI * 0.5;
  rightFacade.position.set(wingB.xMax - wallT * 0.5, 0, centerZB);
  rightFacade.castShadow = true;
  rightFacade.receiveShadow = true;
  wingBGroup.add(rightFacade);

  // 2.4 暖光大门真实内室与门外木雨棚
  const hearthRoom = new T.Group();
  hearthRoom.name = 'Tavern_GlowingDoorway';
  hearthRoom.position.set(wingB.xMax - wallT, 0, glowingDoor.localZCenter);

  const rD = glowingDoor.recessDepth;
  const rW = glowingDoor.width + 0.55;
  const rH = glowingDoor.height + 0.45;
  const backGlow = new T.Mesh(new T.PlaneGeometry(rW, rH), materials.hearthCore);
  backGlow.rotation.y = Math.PI * 0.5;
  backGlow.position.set(-rD, rH * 0.5, 0);
  backGlow.userData.isEmissivePane = true;
  hearthRoom.add(backGlow);

  const sideGlowL = new T.Mesh(new T.PlaneGeometry(rD, rH), materials.hearthCore);
  sideGlowL.position.set(-rD * 0.5, rH * 0.5, -rW * 0.44);
  sideGlowL.userData.isEmissivePane = true;
  hearthRoom.add(sideGlowL);

  const sideGlowR = new T.Mesh(new T.PlaneGeometry(rD, rH), materials.hearthGlow);
  sideGlowR.rotation.y = Math.PI;
  sideGlowR.position.set(-rD * 0.5, rH * 0.5, rW * 0.44);
  sideGlowR.userData.isEmissivePane = true;
  hearthRoom.add(sideGlowR);

  const floorGlow = new T.Mesh(new T.PlaneGeometry(rD + 0.7, rW), materials.hearthCore);
  floorGlow.rotation.x = -Math.PI * 0.5;
  floorGlow.position.set(-rD * 0.35, 0.05, 0);
  floorGlow.userData.isEmissivePane = true;
  hearthRoom.add(floorGlow);

  const ceilGlow = new T.Mesh(new T.PlaneGeometry(rD, rW), materials.hearthGlow);
  ceilGlow.rotation.x = Math.PI * 0.5;
  ceilGlow.position.set(-rD * 0.5, rH - 0.05, 0);
  hearthRoom.add(ceilGlow);

  const canopy1 = new T.Mesh(new T.BoxGeometry(1.12, 0.14, glowingDoor.width + 0.88), materials.roofDark);
  canopy1.position.set(0.76, glowingDoor.height + 0.34, 0);
  canopy1.rotation.z = -0.32;
  canopy1.castShadow = true;
  hearthRoom.add(canopy1);
  hearthRoom.add(createTimberStrut([0.42, glowingDoor.height - 0.35, -0.96], [1.14, glowingDoor.height + 0.12, -0.96], 0.1, 0.1, materials.timberWarm));
  hearthRoom.add(createTimberStrut([0.42, glowingDoor.height - 0.35, 0.96], [1.14, glowingDoor.height + 0.12, 0.96], 0.1, 0.1, materials.timberWarm));
  wingBGroup.add(hearthRoom);

  // 2.5 第二暗门内室与雨棚
  const darkDoorGroup = new T.Group();
  darkDoorGroup.name = 'Tavern_SecondDoorway';
  darkDoorGroup.position.set(wingB.xMax - wallT, 0, secondDoor.localZCenter);
  const darkRecess = new T.Mesh(
    new T.BoxGeometry(secondDoor.recessDepth, secondDoor.height + 0.2, secondDoor.width + 0.4),
    materials.darkInterior,
  );
  darkRecess.position.set(-secondDoor.recessDepth * 0.5, secondDoor.height * 0.5, 0);
  darkDoorGroup.add(darkRecess);
  const canopy2 = new T.Mesh(new T.BoxGeometry(0.95, 0.13, secondDoor.width + 0.72), materials.roofDark);
  canopy2.position.set(0.74, secondDoor.height + 0.22, 0);
  canopy2.rotation.z = -0.34;
  canopy2.castShadow = true;
  darkDoorGroup.add(canopy2);
  wingBGroup.add(darkDoorGroup);

  // 2.6 二层三扇深凹 3D 暖光木框窗（含真实过梁、窗台、十字窗棂与开扇木百叶！）
  const addFacadeRecessedWindow = (zCenter, yCenter, w, h, withShutter = false) => {
    const win = createRecessedWindow({
      width: w,
      height: h,
      depth: wallT * 0.85,
      timberMat: materials.timberWarm,
      paneMat: materials.windowGlow,
      glowing: true,
      withShutter,
    });
    win.rotation.y = Math.PI * 0.5;
    win.position.set(wingB.xMax - wallT * 0.22, yCenter, zCenter);
    wingBGroup.add(win);
  };
  addFacadeRecessedWindow(glowingDoor.localZCenter - 0.12, 3.64, 0.92, 1.05, true);
  addFacadeRecessedWindow(secondDoor.localZCenter + 0.65, 3.59, 0.64, 0.74, false);
  addFacadeRecessedWindow(wingB.localZStart - wingB.length + 1.45, 3.55, 0.64, 0.74, false);

  // 2.7 右侧立面外露半木构架（严格避开门洞）
  const fx = wingB.xMax + 0.05;
  const fMat = materials.timberWarm;
  const zB0 = wingB.localZStart;
  const zB1 = wingB.localZStart - wingB.length;
  wingBGroup.add(createTimberStrut([fx, 2.75, zB0], [fx, 2.75, zB1], 0.18, 0.22, fMat));
  wingBGroup.add(createTimberStrut([fx, wingB.wallHeight - 0.08, zB0], [fx, wingB.wallHeight - 0.08, zB1], 0.18, 0.22, fMat));

  const sidePostZs = [
    zB0 - 0.12,
    glowingDoor.localZCenter + 1.02,
    glowingDoor.localZCenter - 1.02,
    -10.2,
    -11.88,
    -13.82,
    -15.9,
    zB1 + 0.12,
  ];
  for (const pz of sidePostZs) {
    wingBGroup.add(createTimberStrut([fx, 0.0, pz], [fx, wingB.wallHeight, pz], 0.18, 0.2, fMat));
  }
  wingBGroup.add(createTimberStrut([fx, 0.1, glowingDoor.localZCenter - 1.02], [fx, 2.74, -10.2], 0.15, 0.16, fMat));
  wingBGroup.add(createTimberStrut([fx, 2.76, -10.2], [fx, 4.68, glowingDoor.localZCenter - 1.02], 0.15, 0.16, fMat));
  wingBGroup.add(createTimberStrut([fx, 2.76, -10.2], [fx, 4.68, -11.88], 0.15, 0.16, fMat));
  wingBGroup.add(createTimberStrut([fx, 0.1, -11.88], [fx, 2.74, -10.2], 0.15, 0.16, fMat));
  wingBGroup.add(createTimberStrut([fx, 2.76, -13.82], [fx, 4.68, -15.9], 0.15, 0.16, fMat));

  // 暖光大门地面暖橙溢光光斑
  const doorSpillDecal = new T.Mesh(new T.CircleGeometry(1.85, 16), materials.doorLightPool);
  doorSpillDecal.rotation.x = -Math.PI * 0.5;
  doorSpillDecal.position.set(wingB.xMax + 1.15, 0.04, glowingDoor.localZCenter + 0.1);
  doorSpillDecal.userData.skipWireframe = true;
  doorSpillDecal.userData.skipGtao = true;
  wingBGroup.add(doorSpillDecal);

  // 2.8 Wing B 背面（左侧靠山壁 -X）与远端山墙（-Z）完整半木构架 + 凹陷暗窗（360° 与正交四视图无短板！）
  const bx = wingB.xMin - 0.05;
  wingBGroup.add(createTimberStrut([bx, 2.65, zB0], [bx, 2.65, zB1], 0.16, 0.18, beamMat));
  wingBGroup.add(createTimberStrut([bx, wingB.wallHeight - 0.08, zB0], [bx, wingB.wallHeight - 0.08, zB1], 0.16, 0.18, beamMat));
  for (let i = 0; i <= 5; i++) {
    const lz = zB0 - (wingB.length * i) / 5;
    wingBGroup.add(createTimberStrut([bx, 0.0, lz], [bx, wingB.wallHeight, lz], 0.16, 0.18, beamMat));
  }
  // 背面两扇立体凹窗
  for (const lz of [-9.2, -14.2]) {
    const backWin = createRecessedWindow({
      width: 0.72,
      height: 0.84,
      depth: 0.2,
      timberMat: materials.timberDark,
      paneMat: materials.darkInterior,
    });
    backWin.rotation.y = -Math.PI * 0.5;
    backWin.position.set(wingB.xMin - 0.04, 3.55, lz);
    wingBGroup.add(backWin);
  }
  // 远端山墙（z = zB1）对称半木构架 + 阁楼暗窗
  const fz = zB1 - 0.05;
  wingBGroup.add(createTimberStrut([-hwB, 2.65, fz], [hwB, 2.65, fz], 0.16, 0.18, fMat));
  wingBGroup.add(createTimberStrut([-hwB, wingB.wallHeight - 0.08, fz], [hwB, wingB.wallHeight - 0.08, fz], 0.16, 0.18, fMat));
  for (const px of [-4.5, -2.25, 0, 2.25, 4.5]) {
    const ty = wingB.wallHeight + Math.max(0, 1 - Math.abs(px) / hwB) * (wingB.ridgeHeight - wingB.wallHeight);
    wingBGroup.add(createTimberStrut([px, 0.0, fz], [px, ty - 0.08, fz], 0.16, 0.18, fMat));
  }
  const farWin = createRecessedWindow({
    width: 0.78,
    height: 0.88,
    depth: 0.2,
    timberMat: materials.timberWarm,
    paneMat: materials.darkInterior,
  });
  farWin.rotation.y = Math.PI;
  farWin.position.set(0, 5.75, fz - 0.04);
  wingBGroup.add(farWin);

  // 2.9 Wing B 严格对称等坡高耸瓦顶（ridgeX = 0）
  const roofBMesh = new T.Mesh(
    createGabledRoof({
      xMin: wingB.xMin,
      xMax: wingB.xMax,
      ridgeX: 0.0,
      wallHeight: wingB.wallHeight,
      ridgeHeight: wingB.ridgeHeight,
      zStart: wingB.localZStart,
      zEnd: wingB.localZStart - wingB.length,
      eaveOverhang: 0.76,
      gableOverhang: 0.62,
      thickness: 0.26,
      sag: 0.1,
      zSegs: 12,
    }),
    materials.roofDark,
  );
  roofBMesh.name = 'Tavern_WingB_Roof';
  roofBMesh.castShadow = true;
  roofBMesh.receiveShadow = true;
  wingBGroup.add(roofBMesh);

  root.add(wingBGroup);

  // =========================================================================
  // 3. 严格铅垂对称主石烟囱（Tavern_MainChimney，leanX = 0！）
  // =========================================================================
  const mainChimneyGroup = new T.Group();
  mainChimneyGroup.name = 'Tavern_MainChimney';
  mainChimneyGroup.position.set(...mainChimney.localPos);

  const shaftTotalH = mainChimney.height + 2.6;
  const mainShaftGeo = applyOrganicWarp(
    createTaperedPrism(
      mainChimney.baseW,
      mainChimney.baseD,
      mainChimney.topW,
      mainChimney.topD,
      shaftTotalH,
      { leanX: 0.0, leanZ: 0.0, heightSegs: 10 },
    ),
    { ampX: 0.032, ampY: 0.02, ampZ: 0.032, freq: 0.75, lockBottomY: 0.2 },
  );
  const mainShaft = new T.Mesh(mainShaftGeo, materials.chimneyStone);
  mainShaft.position.y = -2.6;
  mainShaft.castShadow = true;
  mainShaft.receiveShadow = true;
  mainChimneyGroup.add(mainShaft);

  // 对称阶梯式石砌壁炉底座扶壁（向室外正前方与外侧规整收分，完全符合砖石受力规范）
  const buttressLowerGeo = computeCreasedNormals(
    createTaperedPrism(3.18, 3.12, 2.34, 2.52, 3.85, { leanX: 0.26, leanZ: -0.14, heightSegs: 4 }),
    30,
  );
  const buttressLower = new T.Mesh(buttressLowerGeo, materials.chimneyStone);
  buttressLower.position.set(-0.42, -2.1, 0.22);
  buttressLower.castShadow = true;
  buttressLower.receiveShadow = true;
  mainChimneyGroup.add(buttressLower);

  const buttressMidGeo = computeCreasedNormals(
    createTaperedPrism(2.58, 2.74, 2.08, 2.26, 3.15, { leanX: 0.16, leanZ: -0.06, heightSegs: 4 }),
    30,
  );
  const buttressMid = new T.Mesh(buttressMidGeo, materials.chimneyStone);
  buttressMid.position.set(-0.2, 1.55, 0.1);
  buttressMid.castShadow = true;
  buttressMid.receiveShadow = true;
  mainChimneyGroup.add(buttressMid);

  const crownY = mainChimney.height;
  const crownNeck = new T.Mesh(
    new T.BoxGeometry(mainChimney.topW + 0.22, 0.22, mainChimney.topD + 0.22),
    materials.chimneyStone,
  );
  crownNeck.position.set(0, crownY - 0.14, 0);
  crownNeck.castShadow = true;
  mainChimneyGroup.add(crownNeck);

  const crownCap = new T.Mesh(
    new T.BoxGeometry(mainChimney.topW + 0.42, 0.36, mainChimney.topD + 0.42),
    materials.chimneyStone,
  );
  crownCap.position.set(0, crownY + 0.12, 0);
  crownCap.castShadow = true;
  mainChimneyGroup.add(crownCap);

  const flueHole = new T.Mesh(
    new T.BoxGeometry(mainChimney.topW * 0.62, 0.08, mainChimney.topD * 0.62),
    materials.darkInterior,
  );
  flueHole.position.set(0, crownY + 0.28, 0);
  mainChimneyGroup.add(flueHole);

  root.add(mainChimneyGroup);

  // =========================================================================
  // 4. 严格铅垂远端小石烟囱（Tavern_SmallChimney，leanX = 0）
  // =========================================================================
  const smallChimneyGroup = new T.Group();
  smallChimneyGroup.name = 'Tavern_SmallChimney';
  smallChimneyGroup.position.set(...smallChimney.localPos);

  const smallShaft = new T.Mesh(
    createTaperedPrism(smallChimney.baseW, smallChimney.baseD, smallChimney.topW, smallChimney.topD, smallChimney.height + 2.2, {
      leanX: 0.0,
      leanZ: 0.0,
      heightSegs: 6,
    }),
    materials.chimneyStone,
  );
  smallShaft.position.y = -2.2;
  smallShaft.castShadow = true;
  smallShaft.receiveShadow = true;
  smallChimneyGroup.add(smallShaft);

  const scY = smallChimney.height;
  for (const dz of [-0.34, 0.0, 0.34]) {
    const pillar = new T.Mesh(new T.BoxGeometry(0.74, 0.46, 0.18), materials.chimneyStone);
    pillar.position.set(0, scY + 0.22, dz);
    smallChimneyGroup.add(pillar);
  }
  const smallCap = new T.Mesh(new T.BoxGeometry(1.16, 0.22, 1.2), materials.chimneyStone);
  smallCap.position.set(0, scY + 0.54, 0);
  smallCap.castShadow = true;
  smallChimneyGroup.add(smallCap);

  root.add(smallChimneyGroup);

  return root;
}
