/**
 * Duskhead — 暮岬海岸村落（铁浪之境）去畸变建筑级规格源（1 unit = 1 m，右手 Y-up）
 *
 * 工程与建筑真实性原则（严格杜绝“为迎合单视角构图而扭曲三维几何”）：
 * 1. 所有建筑单体均按真实中世纪海岸木构/石砌规范建立：
 *    - 瞭望塔严格铅垂同轴（leanX = 0），靠海悬崖侧增建真实阶梯防浪石护台（Sea-wall Talus Bastion）。
 *    - 酒馆前厅（Wing A）与后主厅（Wing B）严格共轴对称等坡双坡顶（ridgeOffsetX = 0），通过真实错层山墙衔接，无歪脊无穿模；主/小烟囱均严格铅垂（leanX = 0）。
 *    - 中景后屋取消屋脊扭斜变形，重构为真实两跨水平屋脊结构（右侧高门楼 Gatehouse + 左侧矮附屋 West Annex）。
 * 2. 主视角相机升级为专业建筑可视化移轴平视镜头（Two-Point Architectural Perspective）：
 *    - 相机严格水平平视（position.y === target.y，俯仰角 0°），所有建筑垂直边 100% 铅垂无“倒楼畸变”；
 *    - 通过 camera.setViewOffset(fullW, fullH, 0, shiftY * fullH, fullW, fullH) 向上移轴，将地平线稳置画幅下 1/3；
 *    - 用户拖拽进入自由 360° 环绕时自动平滑将移轴归零。
 * 3. 地貌升级为 260m×260m 连续海岸半岛高地（统一由 getTerrainHeight(x, z) 生成），悬崖经多级礁岩阶地自然过渡入海，
 *    远景海岬从半岛北侧海岸线连续延伸而出，高空俯瞰与 45° 等轴测沙盘视角下完整闭环。
 */

export const REFERENCE_ASPECT = 1920 / 860;

export const PALETTE = {
  skyZenith: '#64bce9',
  skyMid: '#97d6f5',
  skyCloudBright: '#ffffff',
  skyHorizon: '#ccf0fe',
  fogColor: '#bfe3f2',
  seaHorizon: '#bde8fa',
  seaDeep: '#6c9fb3',
  headlandMist: '#7ca7b5',
  mountainMist: '#86aeb9',

  grassDark: '#132e23',
  grassMid: '#3d5c52',
  grassLit: '#5b7867',
  grassRightRidge: '#3b564b',
  roadLight: '#979182',
  roadShadow: '#64665c',
  rockLight: '#829494',
  rockDark: '#47595d',

  roofSlateDark: '#1e333e',
  roofSlateMid: '#2d414c',
  roofTowerSpire: '#5b5c66',
  timberDark: '#16252b',
  timberWarm: '#4b453c',
  plasterCool: '#4d6160',
  plasterWarm: '#8b816e',
  chimneyStoneLit: '#5f7278',
  chimneyStoneShade: '#3e5159',
  towerStoneLit: '#9aa8a2',
  towerStoneShade: '#768887',
  hoardingWood: '#5c6668',
  flagTeal: '#7aaec2',
  flagLight: '#d8eef7',

  hearthCore: '#ffbe55',
  hearthGlow: '#f2902e',
  windowAmber: '#ea9b3e',
  bushDark: '#132a20',
  bushMid: '#2d4c3e',
  bushHighlight: '#5c7c66',
};

export const CAMERAS = {
  hero: {
    label: '原画主视角',
    fov: 32,
    // 严格水平平视（position.y === target.y === 5.4）+ 垂直建筑移轴 (-0.175)，杜绝三点透视倒楼！
    position: [0.0, 5.4, 34.0],
    target: [0.0, 5.4, -20.0],
    shiftY: -0.175,
  },
  tavern: {
    label: '酒馆暖门',
    fov: 38,
    position: [1.8, 4.4, 8.8],
    target: [-10.4, 4.7, -6.4],
    shiftY: 0,
  },
  bridge: {
    label: '廊桥拱门',
    fov: 38,
    position: [-2.6, 4.2, -16.5],
    target: [2.4, 7.6, -37.2],
    shiftY: 0,
  },
  tower: {
    label: '海岸瞭望塔',
    fov: 36,
    position: [19.5, 9.2, -13.5],
    target: [4.2, 10.0, -37.0],
    shiftY: 0,
  },
  iso: {
    label: '等轴测沙盘',
    fov: 32,
    position: [31.0, 25.5, 22.0],
    target: [-3.8, 4.6, -18.5],
    shiftY: 0,
  },
  aerial: {
    label: '高空俯瞰',
    fov: 40,
    position: [26.0, 32.0, 25.0],
    target: [-3.5, 4.5, -20.0],
    shiftY: 0,
  },
  rear: {
    label: '背侧检视',
    fov: 38,
    position: [-26.0, 15.5, -58.0],
    target: [-2.5, 6.8, -14.0],
    shiftY: 0,
  },
};

export const TAVERN_SPEC = {
  // 通过刚体坐标与水平偏转角对齐构图，建筑本体 100% 对称端正铅垂！
  origin: [-15.1, 2.55, 2.5],
  yawDeg: -20.5,
  wingA: {
    // 严格对称等坡双坡顶（ridgeOffsetX = 0，双坡夹角对称 38.0°）
    width: 9.2,
    wallHeight: 4.55,
    ridgeHeight: 8.15,
    length: 6.2,
    ridgeOffsetX: 0.0,
    foundationDepth: 4.4,
  },
  wingB: {
    // 共轴拔高后主厅（严格对称等坡 43.7°，在 z = -6.2 处以完整错层山墙顺接前厅，零屋面穿模！）
    localZStart: -6.2,
    length: 11.8,
    xMin: -4.6,
    xMax: 4.6,
    wallHeight: 4.75,
    ridgeHeight: 9.15,
    ridgeX: 0.0,
    foundationDepth: 4.4,
  },
  mainChimney: {
    // 严格铅垂烟囱（leanX = 0），坐落于前厅右侧近转角外墙
    localPos: [4.62, -0.35, -1.72],
    baseW: 2.04,
    baseD: 2.22,
    topW: 1.18,
    topD: 1.26,
    height: 12.85,
    leanX: 0.0,
    buttressHeight: 4.9,
  },
  smallChimney: {
    // 严格铅垂远端小烟囱
    localPos: [4.62, 0.0, -15.4],
    baseW: 1.42,
    baseD: 1.6,
    topW: 0.9,
    topD: 0.96,
    height: 7.55,
    leanX: 0.0,
  },
  glowingDoor: {
    // Wing B 右侧立面核心暖光大门（紧邻主烟囱后侧）
    localZCenter: -7.55,
    width: 1.72,
    height: 2.55,
    sillY: 0.0,
    recessDepth: 1.95,
  },
  secondDoor: {
    localZCenter: -12.85,
    width: 1.55,
    height: 2.25,
    sillY: 0.0,
    recessDepth: 1.35,
  },
};

export const GATEHOUSE_SPEC = {
  watchtower: {
    // 严格同轴铅垂 16 棱收分圆石塔（leanX = 0！），绝不斜塔变形
    center: [7.1, 2.0, -37.0],
    baseRadius: 3.12,
    topRadius: 2.08,
    shaftHeight: 10.95,
    hoardingHeight: 1.32,
    spireHeight: 6.75,
    leanX: 0.0,
    foundationDepth: 5.2,
    flagPoleHeight: 1.65,
    flagLength: 4.75,
    sides: 16,
    // 靠海迎浪侧（+X 悬崖缘）真实阶梯防浪石护台（Sea-wall Talus Bastion）
    seaWallPlinth: {
      offsetX: 2.35,
      width: 2.4,
      depth: 4.6,
      height: 3.25,
      foundationDepth: 4.8,
    },
  },
  bridge: {
    // 严格水平对称廊桥
    startX: -1.6,
    endX: 5.6,
    z: -37.4,
    floorY: 5.25,
    width: 3.8,
    wallHeight: 1.85,
    ridgeHeight: 3.9,
    archClearBottomY: 2.05,
    archClearTopY: 5.05,
  },
  backHouse: {
    // 真实两跨水平屋脊后屋（彻底废弃歪斜扭曲屋顶！）
    z: -37.4,
    foundationDepth: 4.6,
    // 右跨：紧邻廊桥的高耸门楼厅（x ∈ [-4.1, -1.2]）
    mainHall: {
      xMin: -4.1,
      xMax: -1.2,
      baseY: 2.5,
      width: 8.0,
      wallHeight: 4.15,
      ridgeHeight: 8.1,
    },
    // 左跨：自然低一级的西侧附屋（x ∈ [-8.8, -4.1]）
    westAnnex: {
      xMin: -8.8,
      xMax: -4.1,
      baseY: 2.5,
      width: 7.4,
      wallHeight: 3.65,
      ridgeHeight: 6.95,
    },
    chimneyWorldPos: [-3.9, 2.5, -34.0],
    chimneyHeight: 9.85,
  },
};

export const SEA_LEVEL = -10.5;

export function localToWorld(local, origin, yawDeg) {
  const rad = (yawDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const [lx, ly, lz] = local;
  return [
    origin[0] + lx * c + lz * s,
    origin[1] + ly,
    origin[2] - lx * s + lz * c,
  ];
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 弯曲土路中心线 X(z)
 */
export function getRoadCenterX(z) {
  if (z >= 10) {
    const t = smoothstep(10, 28, z);
    return -1.4 + t * 1.1 + Math.sin(z * 0.14) * 0.32;
  }
  if (z >= -37.4) {
    const t = smoothstep(10, -37.4, z);
    const bend = Math.sin(t * Math.PI) * -1.45;
    return -1.4 + t * 3.45 + bend;
  }
  const t = smoothstep(-37.4, -75, z);
  return 2.05 - t * 3.6 + Math.sin((z + 37.4) * 0.08) * 0.8;
}

/**
 * 道路影响因子 [0, 1]（包含前景主路、中间草带车辙与酒馆暖门岔路）
 */
export function getRoadFactor(x, z) {
  const mainCx = getRoadCenterX(z);
  const mainHalfW = z > 12 ? 2.85 : z > -25 ? 1.95 : 2.1;
  const mainDist = Math.abs(x - mainCx);
  const mainMask = 1 - smoothstep(mainHalfW * 0.5, mainHalfW * 1.28, mainDist);

  // 通往酒馆暖门的支路（连接主路 (-2.0, 6.2) 与新暖门世界坐标 (-8.1, -6.2)）
  const doorW = localToWorld([TAVERN_SPEC.wingB.xMax + 0.8, 0, TAVERN_SPEC.glowingDoor.localZCenter], TAVERN_SPEC.origin, TAVERN_SPEC.yawDeg);
  const ax = -2.0, az = 6.2;
  const bx = doorW[0], bz = doorW[2];
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const proj = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
  const px = ax + proj * dx;
  const pz = az + proj * dz;
  const spurDist = Math.hypot(x - px, z - pz);
  const spurMask = 1 - smoothstep(0.85, 2.1, spurDist);

  // 酒馆门前平整土坪
  const yardDist = Math.hypot((x - (bx + 0.8)) * 0.8, (z - (bz - 1.5)) * 0.42);
  const yardMask = 1 - smoothstep(1.8, 4.0, yardDist);

  return Math.max(mainMask, spurMask * 0.96, yardMask * 0.9);
}

/**
 * 唯一统一连续海岸半岛地形高度函数 getTerrainHeight(x, z)（覆盖 260m×260m 连续海湾半岛地貌）
 * - 村落与道路坐落在向东南延展的半岛高地上；
 * - 东侧悬崖经多级阶地礁岩与缓滩自然跌落入海（y = -10.5m），彻底消除生硬的“切块孤岛”边界；
 * - 北侧海岸线在 z ∈ [-175, -120], x ∈ [18, 82] 处自然弯折延伸出连续远景海岬（不再是海面上孤立的贴片圆盘！）。
 */
export function getTerrainHeight(x, z) {
  let h = 2.08;

  // 1. 左侧近景山坡（酒馆范围柔和贴合，x < -22 缓升至近山肩 y≈9.2m 后平缓收束，让后方多层群山雄浑耸立）
  if (x < -8.0) {
    const gentleU = Math.min(12.0, -8.0 - x);
    h += gentleU * 0.145;
    if (x < -20.0) {
      const shoulderT = smoothstep(-20.0, -34.0, x);
      const zSlope = 0.85 + 0.25 * smoothstep(22, -14, z);
      h += shoulderT * 5.8 * zSlope;
      if (x < -36.0) {
        h -= smoothstep(-36.0, -76.0, x) * 6.8;
      }
    }
  }

  // 2. 连续蜿蜒的东侧半岛海岸线（舒展平缓的岬湾曲折，避免网格折齿与纸片断崖）
  const coveWave =
    Math.sin(z * 0.036 + 0.5) * 4.0 +
    Math.cos(z * 0.068 - 0.8) * 1.8;
  const cliffEdgeX = 11.4 + smoothstep(-26, 22, z) * 14.5 + coveWave * smoothstep(16, -24, z);

  // 前景右侧柔和草脊（承托前景大灌木）
  if (x > 4.5 && x < cliffEdgeX) {
    const fgRidge = smoothstep(-8, 18, z) * Math.sin(smoothstep(4.5, cliffEdgeX, x) * Math.PI) * 0.82;
    h += fgRidge;
  }

  // 多级海岸阶地崖壁自然跌落至海面以下（缓坡接海，高空与近景均浑然一体）
  if (x > cliffEdgeX - 3.5) {
    const cliffT = smoothstep(cliffEdgeX - 3.5, cliffEdgeX + 24.0, x);
    const terraceShelf = smoothstep(cliffEdgeX + 12.0, cliffEdgeX + 44.0, x);
    h -= Math.pow(cliffT, 1.2) * 10.6 + Math.pow(terraceShelf, 1.1) * 6.0;
  }

  // 3. 北侧海湾渐降入海（z < -48），并沿 x ∈ [16, 78], z ∈ [-175, -110] 自然延展宽润圆顶海岸长岬
  if (z < -48) {
    const backDrop = smoothstep(-48, -118, z);
    const coastalBias = smoothstep(-24, 6, x);
    h -= backDrop * coastalBias * 14.5;
  }

  // 连续海湾半岛长岬（平滑软叠加 smooth-max 宽润低缓海岬，杜绝尖鳍接缝！）
  const spitCenterZ = -146 + (x - 36) * 0.24;
  const spitSpanX = smoothstep(-18, 20, x) * (1 - smoothstep(46, 86, x));
  const spitSpanZ = Math.exp(-Math.pow((z - spitCenterZ) / 30.0, 2));
  const spitRidge = spitSpanX * spitSpanZ;
  if (spitRidge > 0.005) {
    const spitHeight = SEA_LEVEL - 1.2 + spitRidge * 9.8 * (0.88 + 0.12 * Math.sin(x * 0.09 + z * 0.08));
    // 软最大值融合（k = 2.6m），确保海岬与半岛斜坡平滑连续无尖锐接缝
    const k = 2.6;
    const diff = Math.max(k - Math.abs(h - spitHeight), 0) / k;
    h = Math.max(h, spitHeight) + diff * diff * k * 0.25;
  }

  // 4. 瞭望塔基座岩石微丘（x≈7.1, z≈-37.0）
  const towerDist = Math.hypot((x - 7.1) * 0.85, (z + 37.0) * 0.85);
  h += (1 - smoothstep(2.6, 8.6, towerDist)) * 0.78;

  // 5. 前景近相机南端柔和缓坡入海湾（z > 20）
  if (z > 20) {
    h -= smoothstep(20, 48, z) * 3.8;
    if (z > 42) {
      h -= smoothstep(42, 68, z) * 9.5;
    }
  }

  // 6. 自然低频地貌起伏
  h +=
    Math.sin(x * 0.095 + z * 0.055) * 0.22 +
    Math.cos(x * 0.045 - z * 0.085) * 0.18 +
    Math.sin(x * 0.21 + z * 0.17) * 0.05;

  // 7. 道路与桥洞平顺化
  const roadMask = getRoadFactor(x, z);
  const targetRoadY =
    z > 0
      ? 2.02 + smoothstep(22, -4, z) * 0.36
      : 2.38 - smoothstep(0, -37.4, z) * 0.34 - smoothstep(-37.4, -75, z) * 2.2;
  h = h * (1 - roadMask * 0.84) + targetRoadY * (roadMask * 0.84);

  // 桥洞正下方压实净空
  const archX = 1 - smoothstep(2.2, 4.4, Math.abs(x - 1.8));
  const archZ = 1 - smoothstep(2.8, 6.2, Math.abs(z + 37.4));
  const archMask = archX * archZ;
  if (archMask > 0) {
    h = h * (1 - archMask * 0.88) + 2.0 * (archMask * 0.88);
  }

  // 酒馆暖门前平台（精确贴合暖门门槛 y=2.55）
  const doorW = localToWorld([TAVERN_SPEC.wingB.xMax + 0.6, 0, TAVERN_SPEC.glowingDoor.localZCenter], TAVERN_SPEC.origin, TAVERN_SPEC.yawDeg);
  const doorDist = Math.hypot((x - doorW[0]) * 0.82, (z - doorW[2]) * 0.62);
  const doorPad = 1 - smoothstep(2.0, 4.8, doorDist);
  if (doorPad > 0) {
    h = h * (1 - doorPad * 0.9) + 2.52 * (doorPad * 0.9);
  }

  // 酒馆前山墙石阶外坡微修（确保左山墙石阶敞亮不埋墙）
  const porchDist = Math.hypot((x + 16.5) * 0.45, (z - 3.2) * 0.45);
  const porchClear = 1 - smoothstep(2.2, 4.8, porchDist);
  if (porchClear > 0) {
    const targetPorchSlope = 2.95 + Math.max(0, (-15.0 - x) * 0.22);
    h = h * (1 - porchClear * 0.85) + targetPorchSlope * (porchClear * 0.85);
  }

  return h;
}

/**
 * 5 项纯建筑空间锚点（去畸变建筑体态下验证构图神似与合理误差公差）
 */
export const REPROJECTION_ANCHORS = [
  {
    name: '酒馆左山墙屋脊顶点',
    world: localToWorld([0.0, TAVERN_SPEC.wingA.ridgeHeight, 0], TAVERN_SPEC.origin, TAVERN_SPEC.yawDeg),
    refPixel: [206, 336],
    tolerancePx: 52,
  },
  {
    name: '前景主烟囱顶端中心',
    world: localToWorld(
      [
        TAVERN_SPEC.mainChimney.localPos[0],
        TAVERN_SPEC.mainChimney.localPos[1] + TAVERN_SPEC.mainChimney.height,
        TAVERN_SPEC.mainChimney.localPos[2],
      ],
      TAVERN_SPEC.origin,
      TAVERN_SPEC.yawDeg,
    ),
    refPixel: [478, 134],
    tolerancePx: 45,
  },
  {
    name: '酒馆暖光大门中心',
    world: localToWorld([TAVERN_SPEC.wingB.xMax, 1.28, TAVERN_SPEC.glowingDoor.localZCenter], TAVERN_SPEC.origin, TAVERN_SPEC.yawDeg),
    refPixel: [586, 628],
    tolerancePx: 65,
  },
  {
    name: '过街廊桥拱洞中心',
    world: [2.0, 3.6, GATEHOUSE_SPEC.bridge.z],
    refPixel: [1005, 618],
    tolerancePx: 40,
  },
  {
    name: '瞭望塔尖顶',
    world: [
      GATEHOUSE_SPEC.watchtower.center[0],
      GATEHOUSE_SPEC.watchtower.center[1] +
        GATEHOUSE_SPEC.watchtower.shaftHeight +
        GATEHOUSE_SPEC.watchtower.hoardingHeight +
        GATEHOUSE_SPEC.watchtower.spireHeight -
        0.09,
      GATEHOUSE_SPEC.watchtower.center[2],
    ],
    refPixel: [1100, 272],
    tolerancePx: 42,
  },
];
