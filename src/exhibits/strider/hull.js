import * as T from 'three';
import { STRIDER } from './specs.js';
import {
  addMesh,
  bevelBox,
  chamferRectShape,
  extrudePolygon,
  loftClosedRings,
  roundedRectShape,
} from './geometry.js';

// 生成带微倒角的 16 点八边形截面环（从 +Z 看逆时针排列，保证放样法线朝外）
function makeOctagonRing(z, halfW, halfWTop, yBot, yUnder, yShoulder, yTop, b = 0.016, wallInset = 0) {
  const halfWBot = halfW - (yBot - yUnder) * 0.9;
  const hw = halfW - wallInset;
  // 当侧壁内收（为独立外装甲板让位）时，将内收转折严格留在肩线下方 10mm，杜绝与侧壁顶倒角擦碰产生锯齿！
  const yWallTop = wallInset > 0 ? yShoulder - 0.010 : yShoulder - b * 0.5;
  const pts = [
    [halfWBot - b * 0.5, yUnder],
    [halfWBot + b * 0.5, yUnder + b * 0.45],
    [hw - b * 0.4, yBot - b * 0.4],
    [hw, yBot + b * 0.4],
    [hw, yWallTop],
    [halfW - b * 0.45, yShoulder + b * 0.45],
    [halfWTop + b * 0.45, yTop - b * 0.45],
    [halfWTop - b * 0.5, yTop],
    [-halfWTop + b * 0.5, yTop],
    [-halfWTop - b * 0.45, yTop - b * 0.45],
    [-halfW + b * 0.45, yShoulder + b * 0.45],
    [-hw, yWallTop],
    [-hw, yBot + b * 0.4],
    [-hw + b * 0.4, yBot - b * 0.4],
    [-halfWBot - b * 0.5, yUnder + b * 0.45],
    [-halfWBot + b * 0.5, yUnder],
  ];
  return pts.map(([x, y]) => [x, y, z]);
}

// 生成跑道形/大圆角矩形环（顺时针排列，用于构造法线朝向腔体内部的丝滑凹槽放样！）
function makeInwardStadiumRing(w, h, r, z, segPerCorner = 6) {
  const hw = Math.max(0.004, w * 0.5);
  const hh = Math.max(0.004, h * 0.5);
  const rad = Math.min(r, hw * 0.96, hh * 0.96);
  const corners = [
    { cx: hw - rad, cy: hh - rad, a0: Math.PI * 0.5, a1: 0 },
    { cx: hw - rad, cy: -hh + rad, a0: 0, a1: -Math.PI * 0.5 },
    { cx: -hw + rad, cy: -hh + rad, a0: -Math.PI * 0.5, a1: -Math.PI },
    { cx: -hw + rad, cy: hh - rad, a0: Math.PI, a1: Math.PI * 0.5 },
  ];
  const ring = [];
  for (const c of corners) {
    for (let i = 0; i <= segPerCorner; i++) {
      const a = c.a0 + (c.a1 - c.a0) * (i / segPerCorner);
      ring.push([c.cx + Math.cos(a) * rad, c.cy + Math.sin(a) * rad, z]);
    }
  }
  return ring;
}

// 构造斜颊装甲外板（真实跑道形挖空窗口 + 一体化平滑内凹曲面警示橙抓手凹腔！）+ 细长黑槽与双螺孔
function buildCheekPanelAndPocket(parent, sideSign, materials) {
  const h = STRIDER.hull;
  const x0 = sideSign * (h.halfWFront - 0.002);
  const z0 = h.zFront - 0.008;
  const x1 = sideSign * h.halfWBody;
  const z1 = h.zProw + 0.002;

  const dx = x1 - x0;
  const dz = z1 - z0;
  const segLen = Math.hypot(dx, dz);

  const tangentBack = new T.Vector3(dx, 0, dz).normalize();
  const up = new T.Vector3(0, 1, 0);
  const outNormal = new T.Vector3(sideSign * -dz, 0, sideSign * dx).normalize();

  const cross = new T.Vector3().crossVectors(tangentBack, up);
  const flipX = cross.dot(outNormal) < 0;
  const basisX = flipX ? tangentBack.clone().negate() : tangentBack.clone();

  const cheekGroup = new T.Group();
  cheekGroup.name = sideSign > 0 ? '近侧斜颊装甲与橙色凹槽' : '远侧斜颊装甲与橙色凹槽';
  cheekGroup.position.set(x0, 0, z0);
  cheekGroup.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(basisX, up, outNormal));
  parent.add(cheekGroup);

  const uOf = dist => (flipX ? -dist : dist);

  // 斜颊外板梯形轮廓（顶边与前部放样肩线严格共线，前端无缝融入前鼻倒角，彻底消除顶前角凹缺）
  const yFrontBot = h.yBot + 0.014;
  const yFrontTop = 1.440;
  const yRearBot = h.yBot - 0.006;
  const yRearTop = h.yShoulder - 0.005;

  // 标志性深凹警示橙跑道形抓手槽参数（宽 0.126m、高 0.468m、圆润大倒角 r = 0.042m、深 0.056m）
  const pDist = segLen * 0.72;
  const pCx = uOf(pDist);
  const pCy = 1.142;
  const pw = 0.126;
  const ph = 0.468;
  const pr = 0.042;
  const pd = 0.056;

  // 1. 带真实光滑跑道形挖孔的浅薄荷白斜颊装甲板
  const platePts = [
    [uOf(0.000), yFrontBot],
    [uOf(segLen), yRearBot],
    [uOf(segLen), yRearTop],
    [uOf(0.000), yFrontTop],
  ];
  const orderedPts = flipX ? [...platePts].reverse() : platePts;
  const cheekShape = new T.Shape();
  orderedPts.forEach(([px, py], i) => (i === 0 ? cheekShape.moveTo(px, py) : cheekShape.lineTo(px, py)));
  cheekShape.closePath();

  const hole = new T.Path();
  const hw = pw * 0.5;
  const hh = ph * 0.5;
  hole.moveTo(pCx - hw + pr, pCy - hh);
  hole.lineTo(pCx + hw - pr, pCy - hh);
  hole.quadraticCurveTo(pCx + hw, pCy - hh, pCx + hw, pCy - hh + pr);
  hole.lineTo(pCx + hw, pCy + hh - pr);
  hole.quadraticCurveTo(pCx + hw, pCy + hh, pCx + hw - pr, pCy + hh);
  hole.lineTo(pCx - hw + pr, pCy + hh);
  hole.quadraticCurveTo(pCx - hw, pCy + hh, pCx - hw, pCy + hh - pr);
  hole.lineTo(pCx - hw, pCy - hh + pr);
  hole.quadraticCurveTo(pCx - hw, pCy - hh, pCx - hw + pr, pCy - hh);
  cheekShape.holes.push(hole);

  const plateThick = 0.020;
  const cheekGeo = new T.ExtrudeGeometry(cheekShape, {
    depth: plateThick,
    bevelEnabled: true,
    bevelThickness: 0.0035,
    bevelSize: 0.003,
    bevelSegments: 4,
    curveSegments: 16,
  });
  cheekGeo.translate(0, 0, -plateThick);
  addMesh(cheekGroup, '斜颊带孔浅薄荷装甲板', cheekGeo, materials.hullMint);

  // 2. 光滑曲面内凹警示橙抓手凹腔（7 站位平滑顺时针放样，彻底净空无穿插，上下自然收深！）
  const pocketGroup = new T.Group();
  pocketGroup.name = '深陷警示橙抓手凹腔';
  pocketGroup.position.set(pCx, pCy, -0.002);
  cheekGroup.add(pocketGroup);

  const scoopStations = [
    { z: 0.000, w: pw + 0.004, h: ph + 0.004, r: pr + 0.002 },
    { z: -0.006, w: pw - 0.004, h: ph - 0.006, r: pr },
    { z: -0.015, w: pw - 0.012, h: ph - 0.020, r: pr * 0.92 },
    { z: -0.028, w: pw - 0.018, h: ph - 0.044, r: pr * 0.84 },
    { z: -0.042, w: pw - 0.024, h: ph - 0.074, r: pr * 0.74 },
    { z: -0.051, w: pw - 0.032, h: ph - 0.104, r: pr * 0.64 },
    { z: -pd, w: pw - 0.042, h: ph - 0.128, r: pr * 0.54 },
  ];
  const scoopRings = scoopStations.map(st => makeInwardStadiumRing(st.w, st.h, st.r, st.z, 6));
  const scoopGeo = loftClosedRings(scoopRings, { capStart: false, capEnd: true, smoothAngle: 78 });
  addMesh(pocketGroup, '把手光滑曲面橙凹腔', scoopGeo, materials.orangeRecess);

  // 凹腔最外缘贴合浅色孔壁的精致微橙唇环（零共面冲突，令孔口收边更干净利落）
  const rimOuter = roundedRectShape(pw + 0.006, ph + 0.006, pr + 0.002);
  const rimInner = roundedRectShape(pw - 0.010, ph - 0.012, pr - 0.004);
  rimOuter.holes.push(rimInner);
  const rimGeo = new T.ExtrudeGeometry(rimOuter, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.002,
    bevelSegments: 3,
    curveSegments: 16,
  });
  rimGeo.translate(0, 0, -0.012);
  addMesh(pocketGroup, '把手圆润橙唇环', rimGeo, materials.orangeRecess);

  // 3. 靠前方竖直细黑通气槽 + 上下两枚暗色螺孔
  const slotX = uOf(segLen * 0.24);
  const slot = addMesh(
    cheekGroup,
    '前颊竖直通气槽',
    bevelBox(0.014, 0.155, 0.010, 0.003, 0.006),
    materials.hullSeam,
  );
  slot.position.set(slotX, 1.07, 0.002);

  const pinGeo = new T.CylinderGeometry(0.006, 0.006, 0.008, 14);
  pinGeo.rotateX(Math.PI / 2);
  for (const py of [1.29, 0.87]) {
    const pin = addMesh(cheekGroup, '前颊紧固螺孔', pinGeo, materials.hullSeam, { cast: false });
    pin.position.set(slotX, py, 0.002);
  }
}

// 构造前端大屏占八边形黑晶显示屏（与车头壳体无缝一体收边、全密闭黑内槽防漏光、内嵌下颌黄绿灯带）
function buildFrontDisplay(parent, materials) {
  const h = STRIDER.hull;
  const sc = h.screen;
  const cy = (sc.yBot + sc.yTop) * 0.5;
  const sw = sc.halfW * 2;
  const sh = sc.yTop - sc.yBot;

  const group = new T.Group();
  group.name = '前端黑屏显示总成';
  parent.add(group);

  // 1. 与前部楔形车头壳体齐平衔接的窄外框（消除“外挂画框”台阶，保留精致柔和倒角反光边）
  const outerW = h.halfWFront * 2 - 0.004;
  const outerTop = 1.466;
  const outerBot = 0.730;
  const outerH = outerTop - outerBot;
  const outerCy = (outerTop + outerBot) * 0.5;
  const holeTop = sc.yTop;
  const holeBot = 0.746;
  const holeH = holeTop - holeBot;
  const holeCy = (holeTop + holeBot) * 0.5;

  const outerShape = chamferRectShape(outerW, outerH, 0.064, 0.050);
  const innerHole = chamferRectShape(sw, holeH, sc.chamfer, 0.042);
  const shiftedHole = new T.Path(innerHole.getPoints().map(p => new T.Vector2(p.x, p.y + (holeCy - outerCy))));
  outerShape.holes.push(shiftedHole);

  const bezelGeo = new T.ExtrudeGeometry(outerShape, {
    depth: 0.046,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 4,
    curveSegments: 6,
  });
  bezelGeo.translate(0, 0, -0.046);
  const bezel = addMesh(group, '前端屏幕浅色窄外框', bezelGeo, materials.hullMint);
  bezel.position.set(0, outerCy, h.zFront);

  // 2. 全深密闭黑内衬槽框（外扩咬入浅色外框内壁、纵深 56mm 彻底消除任意斜视角的右缘漏亮缝！）
  const darkOuter = chamferRectShape(sw + 0.016, holeH + 0.016, sc.chamfer + 0.004, 0.044);
  const darkInner = chamferRectShape(sw - 0.016, holeH - 0.016, sc.chamfer * 0.84, 0.034);
  darkOuter.holes.push(darkInner);
  const darkRimGeo = new T.ExtrudeGeometry(darkOuter, {
    depth: 0.056,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  darkRimGeo.translate(0, 0, -0.056);
  const darkRim = addMesh(group, '前端屏幕黑内框', darkRimGeo, materials.screenFrameDark);
  darkRim.position.set(0, holeCy, h.zFront - 0.001);

  // 3. 宽幅纯黑防漏光背板（彻底封死前开口后腔）
  const backPlateGeo = new T.ShapeGeometry(chamferRectShape(sw + 0.036, holeH + 0.036, sc.chamfer, 0.04));
  const backPlate = addMesh(group, '前端屏幕防漏光背板', backPlateGeo, materials.screenFrameDark, { cast: false });
  backPlate.position.set(0, holeCy, h.zFront - sc.recess - 0.022);

  // 4. 八边形黑晶 OLED 显示玻璃（边缘咬入黑内衬 7mm，严密无缝，表面带高光斜反射）
  const glassShape = chamferRectShape(sw - 0.002, sh + 0.004, sc.chamfer * 0.88, 0.018);
  const glassGeo = new T.ShapeGeometry(glassShape, 6);
  const pos = glassGeo.getAttribute('position');
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uvs[i * 2] = (x + sw * 0.5) / sw;
    uvs[i * 2 + 1] = (y + sh * 0.5) / sh;
  }
  glassGeo.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  const glass = addMesh(group, '前端黑晶显示玻璃', glassGeo, materials.screenFace, { cast: false, receive: true });
  glass.position.set(0, cy, h.zFront - sc.recess);

  // 5. 内嵌黑颌暗槽 + 精致窄幅内凹黄绿状态灯带（不再前凸溢出白边，边缘干净锐利）
  const chin = addMesh(
    group,
    '前端屏幕下颌暗槽',
    bevelBox(sw * 0.98, 0.064, 0.048, 0.004, 0.007),
    materials.screenFrameDark,
  );
  chin.position.set(0, holeBot + 0.028, h.zFront - 0.026);
  chin.rotation.x = 0.24;

  const ledTrough = addMesh(
    group,
    '前端灯带遮光暗槽',
    bevelBox(sw * 0.87, 0.020, 0.014, 0.002, 0.004),
    materials.hullSeam,
    { cast: false },
  );
  ledTrough.position.set(0, holeBot + 0.029, h.zFront - 0.011);
  ledTrough.rotation.x = 0.24;

  const led = addMesh(
    group,
    '前端底部黄绿状态灯带',
    bevelBox(sw * 0.83, 0.0105, 0.010, 0.002, 0.003),
    materials.ledChinLime || materials.ledLime,
    { cast: false, receive: false },
  );
  led.position.set(0, holeBot + 0.029, h.zFront - 0.006);
  led.rotation.x = 0.24;
}

// 构造主侧壁（含 TRA 涂装平面、下缘梯形接口缺口、深炭黑技术舱、灰/橙底裙与青柠 3 口线缆座）
function buildSideModules(parent, sideSign, materials) {
  const h = STRIDER.hull;
  const isRight = sideSign > 0;
  const g = new T.Group();
  g.name = isRight ? '近侧主壁与接口总成' : '远侧主壁与接口总成';
  parent.add(g);

  const z0 = h.zProw - 0.002;
  const z1 = h.zSeam + 0.002;
  const panelLen = z0 - z1;
  // 顶边留出 6mm 干净工艺收缝，与顶肩倒角零擦碰、零锯齿！
  const yTop = h.yShoulder - 0.006;
  const yBot = h.yBot;
  const panelH = yTop - yBot;

  // 1. 带梯形接口舱缺口的平整主侧装甲板
  const cutPts = [
    [0, 0],
    [0.46, 0],          // 前下部完整装甲
    [0.51, 0.145],      // 陡斜切上
    [0.64, 0.155],      // 水平短平台
    [0.77, 0.265],      // 45° 斜切至拱顶
    [1.40, 0.265],      // 接口舱拱顶平直段
    [1.53, 0.145],      // 45° 斜降
    [panelLen, 0.145],  // 至后缝 zSeam
    [panelLen, panelH], // 右上肩角
    [0, panelH],        // 左上肩角
  ];
  const shapePts = isRight
    ? cutPts
    : [...cutPts].reverse().map(([px, py]) => [panelLen - px, py]);
  const wallShape = new T.Shape();
  shapePts.forEach(([px, py], i) => (i === 0 ? wallShape.moveTo(px, py) : wallShape.lineTo(px, py)));
  wallShape.closePath();

  const plateThick = 0.022;
  const wallGeo = new T.ExtrudeGeometry(wallShape, {
    depth: plateThick,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 3,
  });
  const pos = wallGeo.getAttribute('position');
  const uv = wallGeo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    uv.setXY(i, px / panelLen, py / panelH);
  }
  uv.needsUpdate = true;

  const wallMesh = addMesh(
    g,
    isRight ? '近侧TRA涂装主装甲板' : '远侧TRA涂装主装甲板',
    wallGeo,
    isRight ? materials.sideGraphicRight : materials.sideGraphicLeft,
  );
  if (isRight) {
    wallMesh.rotation.y = Math.PI / 2;
    wallMesh.position.set(h.halfWBody - plateThick, yBot, z0);
  } else {
    wallMesh.rotation.y = -Math.PI / 2;
    wallMesh.position.set(-h.halfWBody + plateThick, yBot, z1);
  }

  // 2. 前下角三联水平黑色散热凹槽
  for (let i = 0; i < 3; i++) {
    const slot = addMesh(
      g,
      `侧壁前下散热槽_${i}`,
      bevelBox(0.016, 0.018, 0.156, 0.003, 0.007),
      materials.hullSeam,
    );
    slot.position.set(sideSign * (h.halfWBody + 0.002), yBot + 0.068 + i * 0.044, z0 - 0.17);
  }

  // 3. 后下角 2×3 绿色细边状态胶囊指示灯
  for (let col = 0; col < 2; col++) {
    for (let row = 0; row < 3; row++) {
      const bz = z1 + 0.058 + col * 0.076;
      const by = yBot + 0.172 + row * 0.027;
      const bezel = addMesh(
        g,
        `后下胶囊灯框_${col}_${row}`,
        bevelBox(0.012, 0.014, 0.046, 0.002, 0.005),
        materials.chassisOlive,
      );
      bezel.position.set(sideSign * (h.halfWBody + 0.001), by, bz);
      const capMat = Array.isArray(materials.capsuleLevelMats)
        ? materials.capsuleLevelMats[row * 2 + col]
        : materials.limeBright;
      const pill = addMesh(
        g,
        `后下胶囊绿灯_${col}_${row}`,
        bevelBox(0.014, 0.008, 0.038, 0.001, 0.003),
        capMat,
      );
      pill.position.set(sideSign * (h.halfWBody + 0.003), by, bz);
    }
  }

  // 4. 下侧壁深炭黑内凹接口技术舱
  const bayX = sideSign * (h.halfWBody - 0.032);
  const bayBack = addMesh(
    g,
    '侧壁接口舱暗底墙',
    bevelBox(0.044, 0.29, 1.40, 0.004, 0.004),
    materials.chassisDark,
  );
  bayBack.position.set(bayX - sideSign * 0.018, 0.905, -0.32);

  for (const lz of [0.16, 0.085, -0.69, -0.765]) {
    for (let r = 0; r < 4; r++) {
      const fin = addMesh(
        g,
        '接口舱百叶条',
        bevelBox(0.018, 0.011, 0.058, 0.001, 0.002),
        materials.hullSeam,
      );
      fin.position.set(bayX + sideSign * 0.006, 0.84 + r * 0.023, lz);
    }
  }

  const portSpecs = [
    [-0.005, 0.952, false],
    [-0.065, 0.952, true],
    [-0.005, 0.890, false],
    [-0.065, 0.890, false],
  ];
  for (const [pz, py, lit] of portSpecs) {
    const ringGeo = new T.CylinderGeometry(0.020, 0.022, 0.022, 16);
    ringGeo.rotateZ(Math.PI / 2);
    const ring = addMesh(g, '接口舱圆形接口座', ringGeo, materials.cableBoot);
    ring.position.set(bayX + sideSign * 0.010, py, pz);

    const coreGeo = new T.CylinderGeometry(0.0115, 0.0115, 0.026, 14);
    coreGeo.rotateZ(Math.PI / 2);
    const core = addMesh(
      g,
      lit ? '接口舱暖橙发光孔' : '接口舱深孔',
      coreGeo,
      lit ? (materials.ledBayOrange || materials.ledOrange) : materials.hullSeam,
      { cast: false },
    );
    core.position.set(bayX + sideSign * 0.012, py, pz);
  }

  for (const mz of [-0.20, -0.34]) {
    const mod = addMesh(
      g,
      '接口舱中央黑模块',
      bevelBox(0.052, 0.102, 0.132, 0.006, 0.008),
      materials.cableBoot,
    );
    mod.position.set(bayX + sideSign * 0.020, 0.928, mz);
  }

  for (const ez of [-0.50, -0.605]) {
    const housing = addMesh(
      g,
      '双条橙灯凹框',
      bevelBox(0.022, 0.056, 0.062, 0.004, 0.006),
      materials.hullSeam,
    );
    housing.position.set(bayX + sideSign * 0.008, 0.922, ez);
    for (const dy of [-0.011, 0.011]) {
      const bar = addMesh(
        g,
        '接口舱暖橙灯条',
        bevelBox(0.014, 0.012, 0.038, 0.002, 0.003),
        materials.ledBayOrange || materials.ledOrange,
        { cast: false, receive: false },
      );
      bar.position.set(bayX + sideSign * 0.016, 0.922 + dy, ez);
    }
  }

  // 5. 冷灰阶梯底裙护板 + 前后两段警示橙斜边饰条
  const skirtShape = new T.Shape();
  skirtShape.moveTo(0.70, 0.715);
  skirtShape.lineTo(0.28, 0.715);
  skirtShape.lineTo(0.14, 0.630);
  skirtShape.lineTo(-0.78, 0.630);
  skirtShape.lineTo(-0.95, 0.735);
  skirtShape.lineTo(-0.95, 0.840);
  skirtShape.lineTo(-0.62, 0.840);
  skirtShape.lineTo(-0.54, 0.805);
  skirtShape.lineTo(0.18, 0.805);
  skirtShape.lineTo(0.28, 0.768);
  skirtShape.lineTo(0.70, 0.768);
  skirtShape.closePath();
  const skirtGeo = new T.ExtrudeGeometry(skirtShape, {
    depth: 0.078,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  skirtGeo.rotateY(-Math.PI / 2);
  const skirt = addMesh(g, '冷灰下缘底裙', skirtGeo, materials.underGrey);
  skirt.position.set(sideSign > 0 ? h.halfWBody - 0.014 : -h.halfWBody + 0.092, 0, 0);

  for (const sz of [0.05, -0.54]) {
    const portSlot = addMesh(
      g,
      '灰裙数据槽口',
      bevelBox(0.016, 0.024, 0.120, 0.003, 0.004),
      materials.chassisDark,
    );
    portSlot.position.set(sideSign * (h.halfWBody - 0.010), 0.768, sz);
  }
  for (const sz of [0.16, -0.65]) {
    const notch = addMesh(
      g,
      '灰裙小楔槽',
      bevelBox(0.014, 0.016, 0.044, 0.002, 0.003),
      materials.chassisDark,
    );
    notch.position.set(sideSign * (h.halfWBody - 0.010), 0.768, sz);
  }

  const frontOrange = new T.Shape();
  frontOrange.moveTo(0.72, 0.716);
  frontOrange.lineTo(0.27, 0.716);
  frontOrange.lineTo(0.12, 0.628);
  frontOrange.lineTo(0.175, 0.628);
  frontOrange.lineTo(0.30, 0.692);
  frontOrange.lineTo(0.72, 0.692);
  frontOrange.closePath();
  const foGeo = new T.ExtrudeGeometry(frontOrange, {
    depth: 0.054,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  foGeo.rotateY(-Math.PI / 2);
  const foMesh = addMesh(g, '前段警示橙下缘饰条', foGeo, materials.orangeTrim);
  foMesh.position.set(sideSign > 0 ? h.halfWBody - 0.008 : -h.halfWBody + 0.062, 0, 0);

  const rearOrange = new T.Shape();
  rearOrange.moveTo(-0.73, 0.630);
  rearOrange.lineTo(-0.87, 0.742);
  rearOrange.lineTo(-0.93, 0.742);
  rearOrange.lineTo(-0.79, 0.630);
  rearOrange.closePath();
  const roGeo = new T.ExtrudeGeometry(rearOrange, {
    depth: 0.058,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  roGeo.rotateY(-Math.PI / 2);
  const roMesh = addMesh(g, '后段警示橙斜角饰块', roGeo, materials.orangeTrim);
  roMesh.position.set(sideSign > 0 ? h.halfWBody - 0.008 : -h.halfWBody + 0.066, 0, 0);

  // 6. 中央亮青柠色 3 口斜肋线缆接口座
  const hub = h.sideHub;
  const hubGroup = new T.Group();
  hubGroup.name = isRight ? '近侧青柠三口线缆座' : '远侧青柠辅助护座';
  hubGroup.position.set(sideSign * (h.halfWBody - 0.016), 0, hub.zCenter);
  g.add(hubGroup);

  const hubTop = addMesh(
    hubGroup,
    '青柠接口座上主体',
    bevelBox(0.092, 0.122, hub.length, 0.006, 0.008),
    materials.limeBright,
  );
  hubTop.position.set(sideSign * 0.014, 0.768, 0);

  const wedgePts = [
    [-0.032, 0.722],
    [0.054, 0.722],
    [-0.015, 0.600],
    [-0.074, 0.600],
  ];
  const wedgeGeo = extrudePolygon(
    sideSign > 0 ? wedgePts : wedgePts.map(([wx, wy]) => [-wx, wy]),
    hub.length - 0.016,
    0.004,
  );
  addMesh(hubGroup, '青柠接口座斜底托', wedgeGeo, materials.limeBright);

  for (let r = 0; r < 4; r++) {
    const rz = -hub.length * 0.34 + r * (hub.length * 0.226);
    const ribPts = [
      [-0.025, 0.726],
      [0.060, 0.726],
      [-0.002, 0.598],
      [-0.056, 0.598],
    ];
    const ribGeo = extrudePolygon(
      sideSign > 0 ? ribPts : ribPts.map(([wx, wy]) => [-wx, wy]),
      0.030,
      0.003,
    );
    const rib = addMesh(hubGroup, `青柠斜肋_${r}`, ribGeo, materials.limeBright);
    rib.position.z = rz;
  }

  if (isRight) {
    const portZOffsets = [0.075, 0.0, -0.075];
    for (const [idx, dz] of portZOffsets.entries()) {
      const gromGeo = new T.CylinderGeometry(0.022, 0.026, 0.028, 18);
      gromGeo.rotateZ(Math.PI / 2);
      const grom = addMesh(hubGroup, `侧线缆橡胶护圈_${idx}`, gromGeo, materials.chassisDark);
      grom.position.set(0.058, 0.768, dz);
    }
  }
}

// 构造尾部端盖细节 + 背面推定检修总成
function buildRearCapDetails(parent, materials) {
  const h = STRIDER.hull;
  for (const sideSign of [+1, -1]) {
    const g = new T.Group();
    g.name = sideSign > 0 ? '近侧尾部端盖细节' : '远侧尾部端盖细节';
    parent.add(g);

    const xSurf = sideSign * (h.halfWBody - 0.004);
    const zMid = (h.zSeam + h.zRearBevel) * 0.5;

    for (const dz of [0.044, -0.044]) {
      for (const dy of [1.145, 1.055]) {
        const dia = addMesh(
          g,
          '尾部菱形锁扣',
          bevelBox(0.012, 0.028, 0.028, 0.002, 0.003),
          materials.hullSeam,
        );
        dia.position.set(xSurf + sideSign * 0.003, dy, zMid + dz);
        dia.rotation.x = Math.PI / 4;
      }
    }

    const boxY = 0.895;
    const boxZ = zMid - 0.010;
    const srvBox = addMesh(
      g,
      '尾部服务盒暗底框',
      bevelBox(0.018, 0.152, 0.094, 0.004, 0.010),
      materials.chassisDark,
    );
    srvBox.position.set(xSurf + sideSign * 0.003, boxY, boxZ);

    const topLed = addMesh(
      g,
      '尾部顶部暖橙灯条',
      bevelBox(0.012, 0.021, 0.060, 0.002, 0.004),
      materials.ledOrange,
      { cast: false, receive: false },
    );
    topLed.position.set(xSurf + sideSign * 0.010, boxY + 0.048, boxZ);

    const dotLed = addMesh(
      g,
      '尾部暖橙指示点',
      new T.SphereGeometry(0.0075, 12, 12),
      materials.ledOrange,
      { cast: false, receive: false },
    );
    dotLed.position.set(xSurf + sideSign * 0.012, boxY - 0.010, boxZ + 0.022);

    for (const by of [boxY - 0.006, boxY - 0.044]) {
      const btn = addMesh(
        g,
        '尾部维护灰按键',
        bevelBox(0.014, 0.029, 0.033, 0.003, 0.004),
        materials.buttonGrey,
      );
      btn.position.set(xSurf + sideSign * 0.009, by, boxZ - 0.018);
    }

    const seamVert = addMesh(
      g,
      '尾部竖直分缝',
      new T.BoxGeometry(0.006, 0.44, 0.005),
      materials.hullSeam,
      { cast: false },
    );
    seamVert.position.set(xSurf + sideSign * 0.003, 1.30, h.zSeam);
  }

  // 背面（-Z 尾平面）推定工程结构
  const backGroup = new T.Group();
  backGroup.name = '尾部背面推定检修总成';
  backGroup.position.set(0, 0, h.zRear);
  parent.add(backGroup);

  const backPanel = addMesh(
    backGroup,
    '尾端检修门板',
    new T.PlaneGeometry(0.76, 0.38),
    materials.rearDecal,
  );
  backPanel.rotation.y = Math.PI;
  backPanel.position.set(0, 1.18, -0.004);

  for (let i = 0; i < 4; i++) {
    const vent = addMesh(
      backGroup,
      `尾端散热百叶_${i}`,
      bevelBox(0.68, 0.016, 0.016, 0.002, 0.004),
      materials.hullSeam,
    );
    vent.position.set(0, 0.85 + i * 0.034, -0.006);
  }

  const tailLight = addMesh(
    backGroup,
    '尾端警示橙灯带',
    bevelBox(0.56, 0.018, 0.014, 0.003, 0.005),
    materials.ledTailOrange || materials.ledOrange,
    { cast: false, receive: false },
  );
  tailLight.position.set(0, 1.39, -0.006);
}

export function buildHull(materials) {
  const root = new T.Group();
  root.name = '上部装甲壳体总成';
  const h = STRIDER.hull;

  // === 1. 前部楔形车头罩（肩线与斜颊顶边严格线性共面无凹缺；前段 wallInset=0.012 绝不穿入黑屏，后段内收 0.145m 为曲面橙槽留足净空！） ===
  const zP0 = h.zFront - 0.001;
  const zP1 = h.zProw + 0.002;
  const prowSpan = zP0 - zP1;
  const prowStation = (z, wallInset, b = 0.016, endDrop = 0) => {
    const t = T.MathUtils.clamp((zP0 - z) / prowSpan, 0, 1);
    const hw = T.MathUtils.lerp(h.halfWFront - 0.002, h.halfWBody, t) - endDrop;
    const hwt = T.MathUtils.lerp(h.halfWFront - 0.056, h.halfWTop, t) - endDrop;
    const yb = T.MathUtils.lerp(h.yBot + 0.018, h.yBot, t);
    const yu = T.MathUtils.lerp(h.yUnder + 0.026, h.yUnder, t);
    const ys = T.MathUtils.lerp(1.442, h.yShoulder, t) - endDrop;
    const yt = T.MathUtils.lerp(1.474, h.yTop, t) - endDrop;
    return makeOctagonRing(z, hw, hwt, yb, yu, ys, yt, b, wallInset);
  };
  const prowRings = [
    prowStation(zP0, 0.012, 0.013, 0.004),
    prowStation(h.zFront - 0.012, 0.012, 0.015, 0.0),
    prowStation(h.zFront - 0.044, 0.014, 0.016, 0.0),
    prowStation(h.zFront - 0.095, 0.145, 0.016, 0.0),
    prowStation(h.zProw + 0.018, 0.145, 0.018, 0.0),
    prowStation(zP1, 0.145, 0.016, 0.002),
  ];
  addMesh(
    root,
    '前部楔形车头装甲',
    loftClosedRings(prowRings, { capStart: false, capEnd: true, smoothAngle: 30 }),
    materials.hullMint,
  );

  // === 2. 中段主体顶盖与 45° 肩部装甲（精致 3.5mm 分缝倒角 + 侧壁内收退让肩线下方杜绝擦碰锯齿） ===
  const midCoreRings = [
    makeOctagonRing(h.zProw - 0.002, h.halfWBody - 0.002, h.halfWTop - 0.002, h.yBot + 0.01, h.yUnder + 0.01, h.yShoulder - 0.002, h.yTop - 0.002, 0.016, 0.076),
    makeOctagonRing(h.zProw - 0.012, h.halfWBody, h.halfWTop, h.yBot + 0.01, h.yUnder + 0.01, h.yShoulder, h.yTop, 0.018, 0.076),
    makeOctagonRing(h.zSeam + 0.012, h.halfWBody, h.halfWTop, h.yBot + 0.01, h.yUnder + 0.01, h.yShoulder, h.yTop, 0.018, 0.076),
    makeOctagonRing(h.zSeam + 0.002, h.halfWBody - 0.002, h.halfWTop - 0.002, h.yBot + 0.01, h.yUnder + 0.01, h.yShoulder - 0.002, h.yTop - 0.002, 0.016, 0.076),
  ];
  addMesh(root, '中段主体顶盖与肩部装甲', loftClosedRings(midCoreRings, { smoothAngle: 30 }), materials.hullMint);

  // === 3. 尾部端盖罩（zSeam -> zRearBevel -> zRear，尾部 45° 收角） ===
  const rearRings = [
    makeOctagonRing(h.zSeam - 0.002, h.halfWBody - 0.002, h.halfWTop - 0.002, h.yBot, h.yUnder + 0.02, h.yShoulder - 0.002, h.yTop - 0.002, 0.016),
    makeOctagonRing(h.zSeam - 0.012, h.halfWBody, h.halfWTop, h.yBot, h.yUnder + 0.02, h.yShoulder, h.yTop, 0.018),
    makeOctagonRing(h.zRearBevel, h.halfWBody, h.halfWTop, h.yBot, h.yUnder + 0.02, h.yShoulder, h.yTop, 0.018),
    makeOctagonRing(h.zRear + 0.020, h.halfWRear + 0.018, h.halfWTop - 0.04, h.yBot + 0.02, h.yUnder + 0.05, h.yShoulder - 0.04, h.yTop - 0.08, 0.015),
    makeOctagonRing(h.zRear, h.halfWRear, h.halfWTop - 0.06, h.yBot + 0.03, h.yUnder + 0.06, h.yShoulder - 0.055, h.yTop - 0.10, 0.014),
  ];
  addMesh(root, '尾部收角装甲端盖', loftClosedRings(rearRings, { smoothAngle: 30 }), materials.hullMint);

  // === 4. 两道极精致的环绕式暗色装甲分缝内衬 ===
  for (const [idx, zSeam] of [h.zProw, h.zSeam].entries()) {
    const collarRings = [
      makeOctagonRing(zSeam + 0.005, h.halfWBody - 0.006, h.halfWTop - 0.006, h.yBot + 0.01, h.yUnder + 0.01, h.yShoulder - 0.006, h.yTop - 0.006, 0.012),
      makeOctagonRing(zSeam - 0.005, h.halfWBody - 0.006, h.halfWTop - 0.006, h.yBot + 0.01, h.yUnder + 0.01, h.yShoulder - 0.006, h.yTop - 0.006, 0.012),
    ];
    addMesh(
      root,
      `装甲分缝暗槽_${idx}`,
      loftClosedRings(collarRings, { capStart: false, capEnd: false, smoothAngle: 22 }),
      materials.hullSeam,
      { cast: false },
    );
  }

  // === 5. 下腹承重托盘 ===
  const bellyPlate = addMesh(
    root,
    '壳体底部承重托盘',
    bevelBox(h.halfWBody * 1.42, 0.10, 2.10, 0.012, 0.02),
    materials.chassisDark,
  );
  bellyPlate.position.set(0, 0.65, -0.08);

  // 组装各精细模块
  buildFrontDisplay(root, materials);
  buildCheekPanelAndPocket(root, +1, materials);
  buildCheekPanelAndPocket(root, -1, materials);
  buildSideModules(root, +1, materials);
  buildSideModules(root, -1, materials);
  buildRearCapDetails(root, materials);

  return root;
}
