import * as T from 'three';
import { STRIDER } from './specs.js';
import { addMesh, bevelBox, extrudePolygon } from './geometry.js';

// 辅助构造带亮青柠外环与多孔内芯的圆形工业航空插座
function buildCircularSocket(parent, name, radius, depth, materials, { limeRing = true, pinDots = 7 } = {}) {
  const g = new T.Group();
  g.name = name;
  parent.add(g);

  // 黑色外座环
  const outerGeo = new T.CylinderGeometry(radius, radius * 1.06, depth, 24);
  outerGeo.rotateZ(Math.PI / 2);
  addMesh(g, `${name}_外座`, outerGeo, materials.chassisDark);

  // 青柠高亮嵌圈
  if (limeRing) {
    const ringGeo = new T.TorusGeometry(radius * 0.78, radius * 0.13, 10, 24);
    ringGeo.rotateY(Math.PI / 2);
    const ring = addMesh(g, `${name}_青柠圈`, ringGeo, materials.limeBright, { cast: false });
    ring.position.x = depth * 0.45;
  }

  // 暗绿内芯与触针孔点
  const coreGeo = new T.CylinderGeometry(radius * 0.64, radius * 0.64, depth * 0.9, 18);
  coreGeo.rotateZ(Math.PI / 2);
  const core = addMesh(g, `${name}_内芯`, coreGeo, materials.chassisOlive, { cast: false });
  core.position.x = depth * 0.12;

  if (pinDots > 1) {
    const pinGeo = new T.CylinderGeometry(radius * 0.08, radius * 0.08, 0.006, 8);
    pinGeo.rotateZ(Math.PI / 2);
    for (let i = 0; i < pinDots; i++) {
      const a = (i / pinDots) * Math.PI * 2;
      const r = i === 0 ? 0 : radius * 0.34;
      const pin = addMesh(g, `${name}_插针_${i}`, pinGeo, materials.chassisDark, { cast: false });
      pin.position.set(depth * 0.56, Math.sin(a) * r, Math.cos(a) * r);
    }
  }
  return g;
}

export function buildChassis(materials) {
  const root = new T.Group();
  root.name = '下部底盘与机电框架总成';
  const ch = STRIDER.chassis;
  const ped = ch.pedestal;
  const fp = ch.frontPlate;

  // === 1. 前端颈座控制台（位于黑屏正下方，含顶部亮青柠双耳托、2×2 发光青柠缝灯、侧斜青柠灯与圆环靶标） ===
  const pedGroup = new T.Group();
  pedGroup.name = '前端颈座控制台';
  root.add(pedGroup);

  // 顶部亮青柠色托盘与前缘双凸耳
  const limeCollar = addMesh(
    pedGroup,
    '前颈亮青柠托环',
    bevelBox(ped.halfW * 2.02, 0.036, 0.48, 0.006, 0.010),
    materials.limeBright,
  );
  limeCollar.position.set(0, ped.yTop - 0.022, 0.80);

  for (const sx of [-1, 1]) {
    const ear = addMesh(
      pedGroup,
      '前颈青柠凸耳',
      bevelBox(0.056, 0.048, 0.068, 0.006, 0.008),
      materials.limeBright,
    );
    ear.position.set(sx * (ped.halfW - 0.038), ped.yTop + 0.008, 1.00);
  }

  // 斜面深橄榄绿主控制台盒体（从顶部前缘向下方前伸）
  const pedProfile = [
    [0.54, ped.yBot - 0.04],
    [1.06, ped.yBot - 0.04],
    [1.00, ped.yTop - 0.03],
    [0.54, ped.yTop - 0.03],
  ];
  const pedBodyGeo = extrudePolygon(pedProfile, ped.halfW * 1.94, 0.008);
  pedBodyGeo.rotateY(-Math.PI / 2);
  addMesh(pedGroup, '前颈深橄榄主机箱', pedBodyGeo, materials.chassisOlive);

  // 控制台前斜面上 2×2 发光水平青柠缝灯
  for (const sx of [-0.115, 0.115]) {
    for (const [rowIdx, sy] of [0.688, 0.638].entries()) {
      const sz = 1.015 + rowIdx * 0.018;
      const bezel = addMesh(
        pedGroup,
        '前颈LED暗框',
        bevelBox(0.118, 0.024, 0.016, 0.002, 0.004),
        materials.chassisDark,
      );
      bezel.position.set(sx, sy, sz);
      bezel.rotation.x = -0.32;

      const led = addMesh(
        pedGroup,
        '前颈青柠缝灯',
        bevelBox(0.056, 0.011, 0.012, 0.001, 0.003),
        materials.ledLime,
        { cast: false, receive: false },
      );
      led.position.set(sx + 0.022, sy, sz + 0.006);
      led.rotation.x = -0.32;
    }
  }

  // 颈座左右侧面（±X）：倾斜发光青柠短灯条 + 发光圆环靶标 ◎
  for (const sideSign of [+1, -1]) {
    const sx = sideSign * (ped.halfW * 0.98 + 0.006);
    const bar = addMesh(
      pedGroup,
      '颈座侧面斜青柠灯条',
      bevelBox(0.016, 0.088, 0.022, 0.003, 0.005),
      materials.ledLime,
      { cast: false, receive: false },
    );
    bar.position.set(sx, 0.648, 0.855);
    bar.rotation.x = 0.38;

    // 圆形发光靶标 ◎
    const eyeBg = new T.CylinderGeometry(0.044, 0.044, 0.018, 22);
    eyeBg.rotateZ(Math.PI / 2);
    const eye = addMesh(pedGroup, '颈座侧面圆形靶座', eyeBg, materials.chassisDark);
    eye.position.set(sx - sideSign * 0.002, 0.635, 0.725);

    const eyeRing = new T.TorusGeometry(0.030, 0.0065, 10, 24);
    eyeRing.rotateY(Math.PI / 2);
    const ringM = addMesh(pedGroup, '颈座侧面发光青柠环', eyeRing, materials.ledLime, { cast: false, receive: false });
    ringM.position.set(sx + sideSign * 0.008, 0.635, 0.725);

    const eyeDot = new T.CylinderGeometry(0.010, 0.010, 0.012, 14);
    eyeDot.rotateZ(Math.PI / 2);
    const dotM = addMesh(pedGroup, '颈座侧面发光青柠心', eyeDot, materials.ledLime, { cast: false, receive: false });
    dotM.position.set(sx + sideSign * 0.008, 0.635, 0.725);
  }

  // === 2. 前端双充电插座背板 + 双大圆充电口 + 右侧古铜散热鳍片块与橙色线套 ===
  const plateGroup = new T.Group();
  plateGroup.name = '前端双充电插座总成';
  root.add(plateGroup);

  const plate = addMesh(
    plateGroup,
    '前端黑色插座背板',
    bevelBox(fp.halfW * 2, fp.yTop - fp.yBot, 0.064, 0.008, 0.012),
    materials.chassisDark,
  );
  plate.position.set(-0.01, (fp.yBot + fp.yTop) * 0.5, fp.z);

  for (const [idx, sx] of fp.socketXs.entries()) {
    // 圆柱重型充电插头壳体（朝前 +Z 突出）
    const cylGeo = new T.CylinderGeometry(fp.socketR, fp.socketR * 1.06, 0.11, 26);
    cylGeo.rotateX(Math.PI / 2);
    const cyl = addMesh(plateGroup, `前大圆充电插座_${idx}`, cylGeo, materials.cableBoot);
    cyl.position.set(sx, fp.socketY, fp.z + 0.056);

    // 端面深色切缝圆盖
    const capGeo = new T.CylinderGeometry(fp.socketR * 0.84, fp.socketR * 0.84, 0.018, 22);
    capGeo.rotateX(Math.PI / 2);
    const cap = addMesh(plateGroup, `前充电口端盖_${idx}`, capGeo, materials.chassisDark, { cast: false });
    cap.position.set(sx, fp.socketY, fp.z + 0.112);

    // 下伸线缆颈口（带亮青柠圈 + 警示橙圈，与前双黑缆无缝衔接！）
    const neckY = fp.socketY - fp.socketR - 0.022;
    const neckZ = fp.z + 0.068;
    const limeCol = addMesh(
      plateGroup,
      `前缆青柠色环_${idx}`,
      new T.CylinderGeometry(0.024, 0.024, 0.016, 16),
      materials.limeBright,
    );
    limeCol.position.set(sx, neckY + 0.014, neckZ);

    const orangeCol = addMesh(
      plateGroup,
      `前缆警示橙环_${idx}`,
      new T.CylinderGeometry(0.022, 0.022, 0.014, 16),
      materials.orangeRecess,
    );
    orangeCol.position.set(sx, neckY, neckZ);

    const bootCol = addMesh(
      plateGroup,
      `前缆收口黑套_${idx}`,
      new T.CylinderGeometry(0.020, 0.015, 0.026, 16),
      materials.cableBoot,
    );
    bootCol.position.set(sx, neckY - 0.018, neckZ);
  }

  // 右侧（+X）古铜色多鳍片散热块 + 橙色跨接线护套
  const hsX = fp.halfW + 0.048;
  const hsY = fp.socketY - 0.008;
  const hsZ = fp.z - 0.025;
  const hsCore = addMesh(
    plateGroup,
    '前散热器核心',
    bevelBox(0.11, 0.092, 0.115, 0.004, 0.006),
    materials.chassisDark,
  );
  hsCore.position.set(hsX, hsY, hsZ);

  for (let i = 0; i < 7; i++) {
    const fin = addMesh(
      plateGroup,
      `散热器鳍片_${i}`,
      bevelBox(0.008, 0.098, 0.125, 0.001, 0.002),
      materials.heatsinkBronze,
    );
    fin.position.set(hsX - 0.048 + i * 0.016, hsY, hsZ + 0.006);
  }

  // 右侧伸出的醒目亮橙色跨接线护套（对接腹部亮青柠跨接线）
  const orangeBoot = addMesh(
    plateGroup,
    '青柠跳线橙色护套',
    bevelBox(0.044, 0.040, 0.036, 0.005, 0.007),
    materials.orangeRecess,
  );
  orangeBoot.position.set(hsX + 0.072, hsY + 0.018, hsZ + 0.010);

  // === 3. 前横梁与左右双水平开槽髋部保险杠块（与参考图完全对称！） ===
  const fb = ch.frontBeam;
  const frontBeam = addMesh(
    root,
    '前部主横梁',
    bevelBox(fb.halfSpan * 2, fb.yTop - fb.yBot, 0.18, 0.010, 0.014),
    materials.chassisDark,
  );
  frontBeam.position.set(0, (fb.yBot + fb.yTop) * 0.5, fb.z);

  // 左右两侧前脸带双水平深凹槽的黑色髋部护块（-X 在前左膝旁，+X 在前右腿前方）
  for (const sideSign of [-1, +1]) {
    const bx = sideSign * 0.54;
    const by = 0.478;
    const bz = sideSign > 0 ? 0.90 : 0.96; // 左右近似对齐前横梁前缘
    const block = addMesh(
      root,
      sideSign > 0 ? '近侧前双槽护块' : '远侧前双槽护块',
      bevelBox(0.24, 0.132, 0.18, 0.008, 0.012),
      materials.chassisDark,
    );
    block.position.set(bx, by, bz);

    // 双水平深凹槽
    for (const dy of [-0.028, 0.028]) {
      const slot = addMesh(
        root,
        '前护块水平凹槽',
        bevelBox(0.155, 0.026, 0.024, 0.003, 0.006),
        materials.hullSeam,
      );
      slot.position.set(bx, by + dy, bz + 0.088);
    }
  }

  // === 4. 左右纵向阳极氧化橄榄青柠主纵轨（连接前横梁与后腿髋关节） ===
  const railLen = ch.railZFront - ch.railZRear;
  const railCenterZ = (ch.railZFront + ch.railZRear) * 0.5;
  const railH = ch.railYTop - ch.railYBot;
  const railCenterY = (ch.railYBot + ch.railYTop) * 0.5;

  for (const sideSign of [+1, -1]) {
    const railGroup = new T.Group();
    railGroup.name = sideSign > 0 ? '近侧青柠纵轨总成' : '远侧青柠纵轨总成';
    root.add(railGroup);

    // 主体纵轨段（前中段为平滑阳极氧化青柠金属，尾段衔接后腿为哑光炭黑）
    const limeLen = 1.28;
    const limeRail = addMesh(
      railGroup,
      '阳极氧化青柠侧纵轨',
      bevelBox(ch.railWidth, railH, limeLen, 0.008, 0.010),
      materials.limeAnodized,
    );
    limeRail.position.set(sideSign * (ch.railX - ch.railWidth * 0.5), railCenterY, -0.18);

    // 后段哑光深黑延长纵轨（延伸至后腿膝关节 z = -1.62）
    const rearRailLen = 0.88;
    const rearRail = addMesh(
      railGroup,
      '后段深黑延展纵轨',
      bevelBox(ch.railWidth * 0.96, railH * 0.94, rearRailLen, 0.008, 0.010),
      materials.chassisDark,
    );
    rearRail.position.set(sideSign * (ch.railX - ch.railWidth * 0.5), railCenterY - 0.002, -1.21);

    // 纵轨外侧嵌入式圆形航空接口阵列（完全复现参考图 2 大 + 2 小 + 3 中 排布！）
    const xOut = sideSign * (ch.railX + 0.002);
    const socketGroup = new T.Group();
    socketGroup.name = '纵轨圆形接口阵列';
    railGroup.add(socketGroup);

    const addRailSocket = (zPos, r, opts) => {
      const s = buildCircularSocket(socketGroup, `纵轨接口_${zPos.toFixed(2)}`, r, 0.028, materials, opts);
      s.position.set(xOut, railCenterY, zPos);
      if (sideSign < 0) s.rotation.y = Math.PI;
    };

    // 前部一对大圆形青柠圈多针航空插头
    addRailSocket(0.28, 0.048, { limeRing: true, pinDots: 8 });
    addRailSocket(0.14, 0.048, { limeRing: true, pinDots: 8 });
    // 中部一对小圆形青柠圈同轴口
    addRailSocket(0.01, 0.026, { limeRing: true, pinDots: 1 });
    addRailSocket(-0.09, 0.026, { limeRing: true, pinDots: 1 });
    // 后部三个深暗青柠内圈接口
    addRailSocket(-0.42, 0.036, { limeRing: true, pinDots: 1 });
    addRailSocket(-0.54, 0.036, { limeRing: true, pinDots: 1 });
    addRailSocket(-0.66, 0.036, { limeRing: true, pinDots: 1 });
  }

  // === 5. 中央核心承重腹梁 + 后部横向加强梁（保证任意 360° 视角下底盘紧凑实体、绝无悬空） ===
  const coreChassis = addMesh(
    root,
    '中央承重底盘核心箱',
    bevelBox(0.84, 0.22, 1.88, 0.012, 0.018),
    materials.chassisDark,
  );
  coreChassis.position.set(0, 0.565, -0.18);

  const rearBeam = addMesh(
    root,
    '后部横向加强梁',
    bevelBox(1.06, 0.125, 0.18, 0.008, 0.012),
    materials.chassisDark,
  );
  rearBeam.position.set(0, railCenterY, -1.16);

  return root;
}
