// TRA Autonomic Strider（TRA 自律行者）统一工程尺寸与相机参数
// 单位：米（m）。坐标系：+Y 向上，地面 y = 0；+Z 朝前（黑屏面）；+X 朝机身左侧（参考图 TRA 标牌侧）。

export const STRIDER = {
  // 上部装甲壳体核心包络（总长 2.66m、总宽 1.38m、总高 1.85m，经多轮同机位 50% 叠图精校对齐）
  hull: {
    zFront: 1.24,      // 前端黑屏面 Z
    zProw: 0.70,       // 斜面车头与主侧壁竖向分缝 Z
    zSeam: -1.00,      // 主侧壁与尾部端盖竖向分缝 Z
    zRearBevel: -1.28, // 尾部收角起始 Z
    zRear: -1.42,      // 尾端平面 Z

    halfWFront: 0.422, // 前端屏幕处半宽（收窄微校贴合原图前楔轮廓）
    halfWTop: 0.440,   // 顶部平顶半宽
    halfWBody: 0.69,   // 主体满宽半宽（总宽 1.38m）
    halfWRear: 0.56,   // 尾端收口半宽

    yBot: 0.74,        // 壳体主底边高度
    yUnder: 0.70,      // 下收折面底边高度
    yShoulder: 1.592,  // 45° 肩部折角高度
    yTop: 1.848,       // 顶盖高度（与原图顶线精确贴合）

    // 前端黑屏内框（与楔形车头一体齐平过渡 + 内嵌下颌黄绿灯带槽）
    screen: {
      halfW: 0.388,
      yBot: 0.798,
      yTop: 1.438,
      chamfer: 0.054,
      recess: 0.015,
    },

    // 下侧壁梯形缺口（露出深色接口舱与灰/橙底裙）
    bay: {
      zFront: 0.24,
      zRear: -0.78,
      yTop: 1.005,
      yBot: 0.70,
    },

    // 侧壁青柠色 3 口斜肋线缆接口座（+X 侧主接入）
    sideHub: {
      zCenter: -0.28,
      length: 0.30,
      yTop: 0.81,
      yBot: 0.60,
      protrudeX: 0.048,
    },
  },

  // 下部机械底盘与侧轨
  chassis: {
    railX: 0.56,       // 纵向青柠金属侧轨外表面 X
    railWidth: 0.145,
    railYBot: 0.44,
    railYTop: 0.59,
    railZFront: 0.64,
    railZRear: -1.62,

    // 前端颈座与双充电插座板
    pedestal: {
      zFront: 1.08,
      zRear: 0.54,
      halfW: 0.345,
      yBot: 0.55,
      yTop: 0.735,
    },
    frontPlate: {
      z: 1.14,
      halfW: 0.285,
      yBot: 0.41,
      yTop: 0.585,
      socketXs: [-0.115, 0.095],
      socketY: 0.505,
      socketR: 0.074,
    },

    // 前横梁（连接左右前腿髋部）
    frontBeam: {
      z: 0.84,
      yBot: 0.42,
      yTop: 0.545,
      halfSpan: 0.82,
    },
  },

  // 四足模块化支腿（左右严格镜像对称，脚垫底面数学锁死 y = 0.000）
  legs: [
    {
      id: 'FL',
      label: '前左腿（远侧）',
      mount: [-0.65, 0.472, 0.84],
      knee: [-0.84, 0.472, 0.84],
      foot: [-1.37, 0.0, 1.00],
      drumFacing: 'front',
      side: -1,
      isFront: true,
    },
    {
      id: 'FR',
      label: '前右腿（近侧）',
      mount: [0.65, 0.472, 0.84],
      knee: [0.84, 0.472, 0.84],
      foot: [1.37, 0.0, 1.00],
      drumFacing: 'front',
      side: +1,
      isFront: true,
    },
    {
      id: 'RL',
      label: '后左腿（远侧）',
      mount: [-0.54, 0.472, -1.42],
      knee: [-0.56, 0.470, -1.59],
      foot: [-0.69, 0.0, -2.26],
      drumFacing: 'side',
      side: -1,
      isFront: false,
    },
    {
      id: 'RR',
      label: '后右腿（近侧）',
      mount: [0.54, 0.472, -1.42],
      knee: [0.56, 0.470, -1.59],
      foot: [0.69, 0.0, -2.26],
      drumFacing: 'side',
      side: +1,
      isFront: false,
    },
  ],

  legProfile: {
    drumRadius: 0.108,
    drumWidth: 0.122,
    shieldTopWidth: 0.328,
    shieldBotWidth: 0.124,
    shieldThickness: 0.058,
    footHeight: 0.048,
    footLength: 0.132,
    footWidth: 0.104,
  },

  // 线缆半径（所有触地段中心高度严格 >= radius，保证不穿地）
  cables: {
    frontRadius: 0.013,
    sideRadius: 0.011,
    bellyRadius: 0.007,
  },
};

// 从概念图实采并按定制柔光箱 ACES 色调校准后的工业配色
export const PALETTE = {
  bgTop: '#4e5446',
  bgHorizon: '#5d6452',
  floorBase: '#7c8570',
  hullMint: '#cad7bf',
  hullMintPanel: '#c4d2b9',
  hullSeam: '#1c211a',
  underGrey: '#8d9588',
  orangeRecess: '#de4b03',
  orangeTrim: '#d44e0a',
  limeBright: '#a9cb07',
  limeAnodized: '#66840f',
  limeInner: '#88ae05',
  limeWire: '#8eb909',
  chassisDark: '#191c17',
  chassisOlive: '#2c3b13',
  heatsinkBronze: '#4a3f22',
  screenBlack: '#080a08',
  cableRubber: '#191c19',
  plugMetal: '#959d93',
  footRubber: '#292c28',
  ledLime: '#dcfb1a',
  ledOrange: '#ff7a12',
};

export const STAGE = {
  floorRadius: 28,
  backdropRadius: 26,
};

// 观察机位：hero 与 2000×1273 参考图多轮精校对齐（长焦棚拍镜头 fov 19.0°）
export const VIEWS = {
  scene: {
    hero:   { pos: [5.58, 0.90, 5.72],  target: [-0.02, 0.85, -0.12], fov: 19.0 },
    ref:    { pos: [5.58, 0.90, 5.72],  target: [-0.02, 0.85, -0.12], fov: 19.0 },
    front:  { pos: [0.0, 1.02, 5.20],   target: [0.0, 0.92, 0.20],    fov: 28 },
    side:   { pos: [5.80, 0.96, -0.08], target: [0.0, 0.88, -0.08],   fov: 26 },
    rear:   { pos: [-4.40, 1.38, -4.85],target: [0.0, 0.88, -0.15],   fov: 26 },
    top:    { pos: [0.02, 6.40, 0.02],  target: [0.0, 0.70, -0.15],   fov: 28 },
    screen: { pos: [1.38, 1.04, 2.86],  target: [0.04, 1.04, 1.08],   fov: 26 },
    bay:    { pos: [2.65, 0.84, 0.85],  target: [0.46, 0.74, -0.26],  fov: 26 },
  },
  hull: {
    hero:   { pos: [4.70, 1.34, 4.80],  target: [0.0, 1.22, -0.05],   fov: 22 },
    ref:    { pos: [4.70, 1.34, 4.80],  target: [0.0, 1.22, -0.05],   fov: 22 },
    front:  { pos: [0.0, 1.24, 4.30],   target: [0.0, 1.22, 0.20],    fov: 26 },
    side:   { pos: [4.75, 1.24, -0.05], target: [0.0, 1.22, -0.05],   fov: 26 },
    rear:   { pos: [-3.65, 1.48, -4.10],target: [0.0, 1.20, -0.12],   fov: 26 },
    top:    { pos: [0.02, 5.40, 0.02],  target: [0.0, 1.20, -0.05],   fov: 28 },
    screen: { pos: [1.22, 1.15, 2.68],  target: [0.0, 1.08, 1.08],    fov: 26 },
    bay:    { pos: [2.42, 0.96, 0.75],  target: [0.48, 0.90, -0.26],  fov: 26 },
  },
  chassis: {
    hero:   { pos: [5.00, 0.88, 5.05],  target: [0.0, 0.42, -0.22],   fov: 22 },
    ref:    { pos: [5.00, 0.88, 5.05],  target: [0.0, 0.42, -0.22],   fov: 22 },
    front:  { pos: [0.0, 0.56, 4.55],   target: [0.0, 0.42, 0.20],    fov: 26 },
    side:   { pos: [5.00, 0.58, -0.22], target: [0.0, 0.42, -0.22],   fov: 26 },
    rear:   { pos: [-3.80, 0.96, -4.35],target: [0.0, 0.42, -0.30],   fov: 26 },
    top:    { pos: [0.02, 5.80, 0.02],  target: [0.0, 0.35, -0.25],   fov: 28 },
    screen: { pos: [1.28, 0.55, 2.55],  target: [0.0, 0.48, 0.96],    fov: 26 },
    bay:    { pos: [2.42, 0.55, 0.72],  target: [0.35, 0.46, -0.28],  fov: 26 },
  },
};
