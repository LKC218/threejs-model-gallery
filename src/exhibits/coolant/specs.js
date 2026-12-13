// 单位统一为米（m），坐标系：+Y 向上，地面为 y = 0。
// 接液盆以盆心为原点 (0, 0, 0)，导流嘴朝向 -X，宽扁单侧提手朝向 +X。

export const PAN = {
  // 参考 Steelman 76060 4.5加仑（约17L）低矮圆形绿色冷却液接液盆实测比例
  outerRadiusTop: 0.222,     // 上沿主圆外径 444mm
  bottomRadius: 0.166,       // 底部接地外径 332mm
  lowerWallTopY: 0.052,      // 下段斜壁过渡高度
  lowerWallTopR: 0.194,      // 下段斜壁顶半径
  height: 0.144,             // 总高 144mm（低矮底盘适配）
  wallThickness: 0.0065,     // HDPE 壁厚 6.5mm
  floorThickness: 0.007,     // 盆底厚度 7mm
  rimTubeRadius: 0.010,      // 顶部卷边圆润半径

  // 加强筋与外侧阶梯凸块（对应图1的12等分结构，导流嘴与右侧直边区平滑避让）
  ribCount: 12,
  innerRibDepth: 0.010,      // 内壁竖向圆凸肋深度
  outerButtressOut: 0.011,   // 外壁宽凸块径向外扩量
  outerButtressDropY: 0.036, // 外壁凸块下探高度（形成清晰阶梯剪影）
  outerValleyDropY: 0.058,   // 外壁凹槽底高度

  // 左侧（-X）向下弯嘴导流口
  spoutReach: 0.104,         // 导流嘴水平外伸（超出主圆边缘）
  spoutDropY: 0.068,         // 弯嘴末端离地高度
  spoutWidth: 0.028,         // 导流槽外宽
  spoutHeight: 0.022,        // 导流管截面高度

  // 左侧双耳提手（紧贴导流嘴两侧对称环抱，与图1一致）
  earAngleOffset: 0.37,      // 相对 -X 轴夹角约 21.2°，紧凑环抱导流嘴
  earProtrusion: 0.050,      // 向外伸出距离
  earSpanWidth: 0.076,       // 沿切向跨度
  earTiltDown: 0.14,         // 轻微下倾弧度

  // 右侧（+X）一体化平齐宽扁镂空提手翼缘
  rightFlangeOut: 0.040,     // 超出主圆外缘宽度
  rightFlangeSpanZ: 0.172,   // 沿 Z 方向总跨度
  rightSlotLengthZ: 0.092,   // 镂空手孔长度
  rightSlotWidthX: 0.016,    // 镂空手孔宽度
};

export const HOSE = {
  // 参考新能源汽车透明编织冷却液排放管（ID 13mm / OD 19mm，全长约 1.4m）
  outerRadius: 0.0095,       // 外径 19mm
  innerRadius: 0.0064,       // 内径 12.8mm
  coilCenter: [0.445, 0, 0.135], // 组合场景中位于接液盆右侧地面，与接液盆留出干净净距
  coilRadius: 0.118,
  turns: 1.48,
};

// 相机机位：pan.ref 精确对齐图1（1:1 方形画幅下的绿色接液盆三分之四俯视构图）
export const VIEWS = {
  assembly: {
    hero: { pos: [-0.20, 0.49, 1.34], target: [0.13, 0.064, 0.05], fov: 28 },
    ref:  { pos: [-0.56, 0.57, 1.24], target: [0.005, 0.068, 0.0], fov: 28 },
    top:  { pos: [0.15, 1.22, 0.02],  target: [0.15, 0.05, 0.04], fov: 30 },
    hose: { pos: [0.08, 0.25, 0.64],  target: [0.36, 0.024, 0.23], fov: 28 },
    side: { pos: [0.14, 0.16, 1.32],  target: [0.14, 0.068, 0.03], fov: 28 },
  },
  pan: {
    // 精准对齐图1主参考：左前弯嘴与双耳提手、右后平齐椭圆手孔、整盆画幅比例与图1贴合
    hero: { pos: [-0.56, 0.58, 1.24], target: [0.006, 0.068, 0.0], fov: 28 },
    ref:  { pos: [-0.56, 0.58, 1.24], target: [0.006, 0.068, 0.0], fov: 28 },
    top:  { pos: [-0.02, 0.94, 0.001], target: [-0.02, 0.06, 0.0], fov: 30 },
    hose: { pos: [-0.56, 0.22, 0.36], target: [-0.24, 0.095, 0.0], fov: 28 },
    side: { pos: [-0.02, 0.13, 0.96], target: [-0.02, 0.072, 0.0], fov: 28 },
  },
  hose: {
    hero: { pos: [-0.30, 0.36, 0.68], target: [-0.08, 0.024, 0.08], fov: 28 },
    ref:  { pos: [-0.30, 0.36, 0.68], target: [-0.08, 0.024, 0.08], fov: 28 },
    top:  { pos: [-0.06, 0.76, 0.07], target: [-0.06, 0.02, 0.07], fov: 30 },
    hose: { pos: [-0.34, 0.16, 0.44], target: [-0.18, 0.022, 0.19], fov: 26 },
    side: { pos: [-0.08, 0.12, 0.72], target: [-0.08, 0.026, 0.07], fov: 28 },
  },
};
