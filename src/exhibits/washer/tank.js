import * as T from 'three';
import { ENVELOPE_MM, MM } from './specs.js';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// 统一缩放 ExtrudeGeometry 的世界米制 UV，使其与放样壳体的微磨砂贴图密度一致
function scaleExtrudeUvs(geo, factor = 12) {
  const uv = geo.getAttribute('uv');
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * factor, uv.getY(i) * factor);
  }
  uv.needsUpdate = true;
  return geo;
}

// 壶顶自然缓坡曲面高度函数（mm）：后部加液口区 91mm，中部圆顶 101.8mm，前缘缓降至 95.5mm
function tankTopHeightMm(x, z) {
  const rearRise = smoothstep(-44, 10, z);
  const frontDrop = smoothstep(34, 65, z);
  let y = 90.8 + 10.8 * rearRise - 5.4 * frontDrop;
  const xNorm = x / 49;
  y += 1.3 * (1 - xNorm * xNorm) - 1.0 * Math.max(0, -xNorm);
  return y;
}

// 热板焊水平合模翻边高度曲线（mm）：后半段略低，前中段平滑微升（还原 A01 / A02 / A04）
function weldSeamYMm(z) {
  const { yRear, yFront } = ENVELOPE_MM.seam;
  return lerp(yRear, yFront, smoothstep(-14, 14, z));
}

// 采样单层封闭 2D 轮廓点（约 48 点，兼顾吹塑曲面顺滑度与 8k~18k 面数预算）
function sampleTankContourMm(pocketDepth, draftInset, filletInset) {
  const { xMin: xMin0, xMax: xMax0, zMin: zMin0, zMax: zMax0 } = ENVELOPE_MM.tank;
  const xL = xMin0 + draftInset;
  const xR = xMax0 - draftInset;
  const zB = zMin0 + draftInset;
  const zF = zMax0 - draftInset;
  const xBack = ENVELOPE_MM.cavity.xBack + draftInset * 0.45;
  const xFrontL = lerp(xL, xBack, pocketDepth);

  const R = 13.0;
  const pts = [];

  const pushArc = (cx, cz, a0, a1, steps) => {
    for (let i = 0; i < steps; i++) {
      const a = lerp(a0, a1, i / steps);
      pts.push([cx + R * Math.cos(a), cz + R * Math.sin(a)]);
    }
  };
  const pushLine = (x0, z0, x1, z1, steps) => {
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      pts.push([lerp(x0, x1, t), lerp(z0, z1, t)]);
    }
  };

  pushLine(xFrontL + R, zF, xR - R, zF, 3);
  pushArc(xR - R, zF - R, Math.PI / 2, 0, 4);
  pushLine(xR, zF - R, xR, zB + R, 6);
  pushArc(xR - R, zB + R, 0, -Math.PI / 2, 4);
  pushLine(xR - R, zB, xL + R, zB, 5);
  pushArc(xL + R, zB + R, -Math.PI / 2, -Math.PI, 4);

  // 外侧 (-X) 含泵腔平滑 S 过渡
  const zOutSamples = [
    zB + R, -40, -26, -14, -7, -3.5, -0.5, 2.5, 5.5, 9.0, 18, 32, 44, zF - R,
  ];
  for (let i = 0; i < zOutSamples.length - 1; i++) {
    const z = zOutSamples[i];
    const s = smoothstep(-4.5, 7.2, z);
    pts.push([lerp(xL, xFrontL, s), z]);
  }
  pushArc(xFrontL + R, zF - R, Math.PI, Math.PI / 2, 4);

  if (filletInset <= 1e-4) return pts;

  const n = pts.length;
  const normals = new Array(n);
  for (let i = 0; i < n; i++) {
    const pPrev = pts[(i - 1 + n) % n];
    const pNext = pts[(i + 1) % n];
    const tx = pNext[0] - pPrev[0];
    const tz = pNext[1] - pPrev[1];
    const len = Math.hypot(tx, tz) || 1;
    normals[i] = [-tz / len, tx / len];
  }
  const smoothN = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = normals[(i - 1 + n) % n];
    const b = normals[i];
    const c = normals[(i + 1) % n];
    const nx = a[0] * 0.22 + b[0] * 0.56 + c[0] * 0.22;
    const nz = a[1] * 0.22 + b[1] * 0.56 + c[1] * 0.22;
    const len = Math.hypot(nx, nz) || 1;
    smoothN[i] = [nx / len, nz / len];
  }

  return pts.map((p, i) => [
    p[0] - smoothN[i][0] * filletInset,
    p[1] - smoothN[i][1] * filletInset,
  ]);
}

// 1. 吹塑平滑主壳体（单一水密流形放样，含泵腔凹槽、微拔模角、底部大圆角与顶部缓坡圆角）
function buildMainTankShellGeometry() {
  const rBot = 9.2;
  const rTop = 10.2;
  const yBot = ENVELOPE_MM.tank.yMin; // -102

  const layers = [];
  // 底部圆角（4 环）
  const botSteps = 4;
  for (let i = 0; i <= botSteps; i++) {
    const a = (i / botSteps) * (Math.PI / 2);
    layers.push({
      yFixed: yBot + rBot * (1 - Math.cos(a)),
      pocket: 1.0,
      draft: 2.0,
      fillet: rBot * (1 - Math.sin(a)),
    });
  }
  // 泵腔垂直主体段
  for (const [y, draft] of [[-70, 1.5], [-34, 0.9], [6, 0.4]]) {
    layers.push({ yFixed: y, pocket: 1.0, draft, fillet: 0 });
  }
  // 泵腔上方圆润悬挑额角过渡（y = 11 -> 27mm）
  const browYs = [12.0, 16.0, 20.5, 24.5, 28.0];
  for (let i = 0; i < browYs.length; i++) {
    const t = (i + 1) / browYs.length;
    const pocket = 0.5 * (1 + Math.cos(Math.PI * t));
    layers.push({ yFixed: browYs[i], pocket, draft: lerp(0.35, 0.0, t), fillet: 0 });
  }
  // 上半部主体
  layers.push({ yFixed: 34.0, pocket: 0, draft: 0.0, fillet: 0 });
  layers.push({ yFixed: 56.0, pocket: 0, draft: 1.0, fillet: 0 });
  layers.push({ yFixed: 74.0, pocket: 0, draft: 1.85, fillet: 0 });

  // 顶部缓坡圆角（4 环）
  const topSteps = 4;
  for (let i = 0; i <= topSteps; i++) {
    const a = (i / topSteps) * (Math.PI / 2);
    layers.push({
      yFixed: null,
      topDrop: rTop * (1 - Math.sin(a)),
      pocket: 0,
      draft: 2.35,
      fillet: rTop * (1 - Math.cos(a)),
    });
  }

  const rings = layers.map(layer => {
    const pts2d = sampleTankContourMm(layer.pocket, layer.draft, layer.fillet);
    return pts2d.map(([x, z]) => {
      const y = layer.yFixed !== null
        ? layer.yFixed
        : tankTopHeightMm(x, z) - layer.topDrop;
      return [x * MM, y * MM, z * MM];
    });
  });

  // 顶部 2 层平滑同心收缩环收拢至中轴
  const lastTopRing = rings[rings.length - 1];
  const nPerRing = lastTopRing.length;
  for (const shrink of [0.55, 0.14]) {
    rings.push(lastTopRing.map(([xm, , zm]) => {
      const xMm = (xm / MM) * shrink;
      const zMm = (zm / MM) * shrink;
      return [xMm * MM, tankTopHeightMm(xMm, zMm) * MM, zMm * MM];
    }));
  }

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    let arcLen = 0;
    const arcLens = [0];
    for (let i = 1; i <= nPerRing; i++) {
      const a = ring[i - 1];
      const b = ring[i % nPerRing];
      arcLen += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      arcLens.push(arcLen);
    }
    const vCoord = r / (rings.length - 1);
    for (let i = 0; i <= nPerRing; i++) {
      const p = ring[i % nPerRing];
      positions.push(p[0], p[1], p[2]);
      uvs.push((arcLens[i] / (arcLen || 1)) * 2.2, vCoord * 1.8);
    }
  }

  const stride = nPerRing + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < nPerRing; i++) {
      const a = r * stride + i;
      const b = a + 1;
      const c = (r + 1) * stride + i;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  // 顶部封盖
  const topCenterIdx = positions.length / 3;
  positions.push(0, tankTopHeightMm(0, 0) * MM, 0);
  uvs.push(0.5, 0.5);
  const topInnerStart = (rings.length - 1) * stride;
  for (let i = 0; i < nPerRing; i++) {
    indices.push(topInnerStart + i, topInnerStart + i + 1, topCenterIdx);
  }

  // 底部精确凹多边形封盖（法线严格朝 -Y）
  const botRing = rings[0];
  const botContour = botRing.map(p => new T.Vector2(p[0], p[2]));
  const botTris = T.ShapeUtils.triangulateShape(botContour, []);
  const botBase = positions.length / 3;
  for (let i = 0; i < nPerRing; i++) {
    const p = botRing[i];
    positions.push(p[0], p[1], p[2]);
    uvs.push(p[0] * 6 + 0.5, p[2] * 6 + 0.5);
  }
  for (const [i0, i1, i2] of botTris) {
    const p0 = botRing[i0], p1 = botRing[i1], p2 = botRing[i2];
    const ny = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]);
    if (ny < 0) indices.push(botBase + i0, botBase + i1, botBase + i2);
    else indices.push(botBase + i0, botBase + i2, botBase + i1);
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// 2. 腰部热板焊水平合模翻边（沿实际外轮廓平滑扫掠）
function buildWeldFlangeGeometry() {
  const basePts = sampleTankContourMm(0, 0.0, 0);
  const n = basePts.length;
  const normals = new Array(n);
  for (let i = 0; i < n; i++) {
    const p0 = basePts[(i - 1 + n) % n];
    const p1 = basePts[(i + 1) % n];
    const tx = p1[0] - p0[0];
    const tz = p1[1] - p0[1];
    const len = Math.hypot(tx, tz) || 1;
    normals[i] = [-tz / len, tx / len];
  }

  const halfH = ENVELOPE_MM.seam.thickness * 0.5;
  const bevel = 0.95;
  const profile = [
    [-2.5, -halfH],
    [0.82, -halfH],
    [1.0, -(halfH - bevel)],
    [1.0, +(halfH - bevel)],
    [0.82, +halfH],
    [-2.5, +halfH],
  ];
  const m = profile.length;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= n; i++) {
    const idx = i % n;
    const [bx, bz] = basePts[idx];
    const [nx, nz] = normals[idx];
    const yc = weldSeamYMm(bz);

    let outMm = ENVELOPE_MM.seam.overhangOuter;
    if (nx > 0.35 && bx > 35) outMm = ENVELOPE_MM.seam.overhangInboard;
    if (bx < -40 && Math.abs(bz - ENVELOPE_MM.clips.upper[2]) < 7.5) {
      const relief = 1 - smoothstep(3.0, 7.5, Math.abs(bz - ENVELOPE_MM.clips.upper[2]));
      outMm = lerp(outMm, 3.0, relief);
    }

    for (let j = 0; j <= m; j++) {
      const [of, dy] = profile[j % m];
      const d = of < 0 ? of : of * outMm;
      positions.push((bx + nx * d) * MM, (yc + dy) * MM, (bz + nz * d) * MM);
      uvs.push((i / n) * 4, j / m);
    }
  }

  const stride = m + 1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = i * stride + (j + 1);
      const d = (i + 1) * stride + (j + 1);
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function roundedRectShape(x, y, w, h, r) {
  const s = new T.Shape();
  const rr = Math.min(r, w * 0.48, h * 0.48);
  s.moveTo(x + rr, y);
  s.lineTo(x + w - rr, y);
  s.quadraticCurveTo(x + w, y, x + w, y + rr);
  s.lineTo(x + w, y + h - rr);
  s.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  s.lineTo(x + rr, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - rr);
  s.lineTo(x, y + rr);
  s.quadraticCurveTo(x, y, x + rr, y);
  return s;
}

function roundedRectPath(x, y, w, h, r) {
  const p = new T.Path();
  const rr = Math.min(r, w * 0.48, h * 0.48);
  p.moveTo(x + rr, y);
  p.lineTo(x + w - rr, y);
  p.quadraticCurveTo(x + w, y, x + w, y + rr);
  p.lineTo(x + w, y + h - rr);
  p.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  p.lineTo(x + rr, y + h);
  p.quadraticCurveTo(x, y + h, x, y + h - rr);
  p.lineTo(x, y + rr);
  p.quadraticCurveTo(x, y, x + rr, y);
  return p;
}

// 3. 顶部加液管圆柱承接口 + 黑色 EPDM 密封胶圈（精确中心 (+23, +102->+154, -39) mm）
function buildFillerNeckGroup(mats) {
  const group = new T.Group();
  group.name = 'Tank_FillerNeck';
  const f = ENVELOPE_MM.filler;
  const rOut = f.outerDia * 0.5;
  const rIn = f.innerDia * 0.5;

  const neckPts = [
    [rIn, 94],
    [rIn, 146],
    [rIn + 0.6, 149.2],
    [rOut - 1.0, 149.2],
    [rOut, 148.0],
    [rOut, 143.5],
    [rOut + 0.7, 142.4],
    [rOut + 0.7, 139.8],
    [rOut, 138.8],
    [rOut, 98.0],
    [rOut + 2.0, 93.0],
    [rOut + 5.2, 88.5],
    [rOut + 6.5, 84.0],
    [rIn, 84.0],
  ].map(([r, y]) => new T.Vector2(r * MM, y * MM));

  const neckMesh = new T.Mesh(new T.LatheGeometry(neckPts, 28), mats.tankHdpe);
  neckMesh.name = 'FillerNeck_Body';
  neckMesh.userData.manualRole = 'tank';
  group.add(neckMesh);

  // 黑色橡胶密封套/胶圈（精确齐平 y = +154.0 mm，对齐 Blender Z = 0.470 m）
  const sealPts = [
    [12.4, 146.5],
    [12.4, 152.6],
    [13.1, 153.8],
    [15.4, 154.0],
    [17.6, 153.6],
    [18.3, 152.2],
    [18.3, 148.0],
    [17.5, 146.5],
    [15.2, 146.5],
    [14.2, 148.5],
    [12.4, 146.5],
  ].map(([r, y]) => new T.Vector2(r * MM, y * MM));

  const sealMesh = new T.Mesh(new T.LatheGeometry(sealPts, 28), mats.epdmRubber);
  sealMesh.name = 'FillerNeck_EPDMSeal';
  sealMesh.userData.manualRole = 'seal';
  group.add(sealMesh);

  const capMesh = new T.Mesh(new T.CircleGeometry(rIn * MM, 20), mats.darkCavity);
  capMesh.name = 'FillerNeck_InnerFloor';
  capMesh.rotation.x = -Math.PI / 2;
  capMesh.position.y = 94.2 * MM;
  capMesh.userData.manualRole = 'seal';
  group.add(capMesh);

  group.position.set(f.x * MM, 0, f.z * MM);
  return group;
}

function buildBushingMesh(mats, holeDiaMm, lengthMm) {
  const rIn = (holeDiaMm * 0.5 + 0.1) * MM;
  const rOut = (holeDiaMm * 0.5 + 2.3) * MM;
  const h = lengthMm * 0.5 * MM;
  const b = 0.5 * MM;
  const pts = [
    new T.Vector2(rIn, -h),
    new T.Vector2(rOut - b, -h),
    new T.Vector2(rOut, -h + b),
    new T.Vector2(rOut, h - b),
    new T.Vector2(rOut - b, h),
    new T.Vector2(rIn, h),
    new T.Vector2(rIn, -h),
  ];
  const mesh = new T.Mesh(new T.LatheGeometry(pts, 20), mats.zincBushing);
  mesh.userData.manualRole = 'seal';
  return mesh;
}

// 4. 3 个带孔安装耳（B1/B2/A，无螺栓/螺母）+ 前侧无悬浮带孔卡扣耳 + 顶部小定位耳
function buildBracketsGroup(mats) {
  const group = new T.Group();
  group.name = 'Tank_MountingBrackets';

  // --- (1) 后上斜伸安装耳 B1：孔心 (-3, +114, -88)，轴向 X ---
  {
    const b1 = ENVELOPE_MM.brackets.b1;
    const g = new T.Group();
    g.name = 'Bracket_B1_RearUpper';

    const hz = -b1.z; // +88
    const hy = b1.y;  // +114
    const bossR = 13.0;
    const plate = new T.Shape();
    plate.moveTo(54 * MM, 54 * MM);
    plate.lineTo(54 * MM, 88 * MM);
    plate.quadraticCurveTo(64 * MM, 98 * MM, (hz - 9.0) * MM, (hy + 9.2) * MM);
    plate.absarc(hz * MM, hy * MM, bossR * MM, Math.PI * 0.75, -Math.PI * 0.36, true);
    plate.lineTo(54 * MM, 54 * MM);

    const hole = new T.Path();
    hole.absarc(hz * MM, hy * MM, (b1.holeDia * 0.5) * MM, 0, Math.PI * 2, false);
    plate.holes.push(hole);

    const plateGeo = scaleExtrudeUvs(new T.ExtrudeGeometry(plate, {
      depth: 5.2 * MM,
      bevelEnabled: true,
      bevelThickness: 0.7 * MM,
      bevelSize: 0.6 * MM,
      bevelSegments: 1,
      curveSegments: 12,
    }));
    plateGeo.translate(0, 0, -2.6 * MM);
    plateGeo.rotateY(Math.PI / 2);
    const plateMesh = new T.Mesh(plateGeo, mats.tankHdpe);
    plateMesh.position.x = b1.x * MM;
    plateMesh.userData.manualRole = 'tank';
    g.add(plateMesh);

    // 精准收束在孔圆台后缘的上下斜加强筋（绝不突出圆耳外缘）
    const p1z = 56, p1y = 58, p2z = hz - 5, p2y = hy - 12.5;
    const lowerLen = Math.hypot(p2z - p1z, p2y - p1y);
    const lowerRib = new T.Mesh(new T.BoxGeometry(16.0 * MM, 3.8 * MM, lowerLen * MM), mats.tankHdpe);
    lowerRib.position.set((b1.x + 1.5) * MM, ((p1y + p2y) * 0.5) * MM, -((p1z + p2z) * 0.5) * MM);
    lowerRib.rotation.x = Math.atan2(p2y - p1y, p2z - p1z);
    lowerRib.userData.manualRole = 'tank';
    g.add(lowerRib);

    const t1z = 56, t1y = 87, t2z = hz - 7, t2y = hy + 9.5;
    const upperLen = Math.hypot(t2z - t1z, t2y - t1y);
    const upperRib = new T.Mesh(new T.BoxGeometry(15.0 * MM, 3.6 * MM, upperLen * MM), mats.tankHdpe);
    upperRib.position.set((b1.x + 1.5) * MM, ((t1y + t2y) * 0.5) * MM, -((t1z + t2z) * 0.5) * MM);
    upperRib.rotation.x = Math.atan2(t2y - t1y, t2z - t1z);
    upperRib.userData.manualRole = 'tank';
    g.add(upperRib);

    const bushing = buildBushingMesh(mats, b1.holeDia, 6.8);
    bushing.name = 'Bracket_B1_Bushing';
    bushing.rotation.z = Math.PI / 2;
    bushing.position.set(b1.x * MM, b1.y * MM, b1.z * MM);
    g.add(bushing);

    group.add(g);
  }

  // --- (2) 后下水平安装耳 B2：孔心 (-3, -31, -90)，轴向 X ---
  {
    const b2 = ENVELOPE_MM.brackets.b2;
    const g = new T.Group();
    g.name = 'Bracket_B2_RearLower';

    const hz = -b2.z; // +90
    const hy = b2.y;  // -31
    const bossR = 13.0;
    const plate = new T.Shape();
    plate.moveTo(56 * MM, (hy - 24) * MM);
    plate.lineTo(56 * MM, (hy + 17) * MM);
    plate.lineTo(hz * MM, (hy + bossR) * MM);
    plate.absarc(hz * MM, hy * MM, bossR * MM, Math.PI / 2, -Math.PI / 2, true);
    plate.lineTo(56 * MM, (hy - 24) * MM);

    const hole = new T.Path();
    hole.absarc(hz * MM, hy * MM, (b2.holeDia * 0.5) * MM, 0, Math.PI * 2, false);
    plate.holes.push(hole);

    const plateGeo = scaleExtrudeUvs(new T.ExtrudeGeometry(plate, {
      depth: 5.2 * MM,
      bevelEnabled: true,
      bevelThickness: 0.7 * MM,
      bevelSize: 0.6 * MM,
      bevelSegments: 1,
      curveSegments: 12,
    }));
    plateGeo.translate(0, 0, -2.6 * MM);
    plateGeo.rotateY(Math.PI / 2);
    const plateMesh = new T.Mesh(plateGeo, mats.tankHdpe);
    plateMesh.position.x = b2.x * MM;
    plateMesh.userData.manualRole = 'tank';
    g.add(plateMesh);

    // 上下水平外翻加强筋（严格收止在 z = -84mm 圆耳后切点，干净不外挑！）
    const topRib = new T.Mesh(new T.BoxGeometry(16.0 * MM, 3.8 * MM, 26.5 * MM), mats.tankHdpe);
    topRib.position.set((b2.x + 1.5) * MM, (hy + 14.5) * MM, -70.5 * MM);
    topRib.rotation.x = -0.14;
    topRib.userData.manualRole = 'tank';
    g.add(topRib);

    const botRib = new T.Mesh(new T.BoxGeometry(16.0 * MM, 3.8 * MM, 28.0 * MM), mats.tankHdpe);
    botRib.position.set((b2.x + 1.5) * MM, (hy - 17.0) * MM, -70.5 * MM);
    botRib.rotation.x = 0.34;
    botRib.userData.manualRole = 'tank';
    g.add(botRib);

    const bushing = buildBushingMesh(mats, b2.holeDia, 6.8);
    bushing.name = 'Bracket_B2_Bushing';
    bushing.rotation.z = Math.PI / 2;
    bushing.position.set(b2.x * MM, b2.y * MM, b2.z * MM);
    g.add(bushing);

    group.add(g);
  }

  // --- (3) 前上方弯折竖耳 A：孔心 (-13, +136, +41)，轴向 Z（严格还原 A01 正视图与右上角放大图！） ---
  {
    const ba = ENVELOPE_MM.brackets.a;
    const g = new T.Group();
    g.name = 'Bracket_A_FrontUpper';

    const wBot = 29.0;
    const wTop = 26.0;
    const y0 = 90.0;
    const yTop = 148.0;
    const plate = new T.Shape();
    plate.moveTo((ba.x - wBot * 0.5) * MM, y0 * MM);
    plate.lineTo((ba.x + wBot * 0.5) * MM, y0 * MM);
    plate.lineTo((ba.x + wTop * 0.5) * MM, (yTop - 5.0) * MM);
    plate.quadraticCurveTo((ba.x + wTop * 0.5) * MM, yTop * MM, (ba.x + wTop * 0.5 - 5.0) * MM, yTop * MM);
    plate.lineTo((ba.x - wTop * 0.5 + 5.0) * MM, yTop * MM);
    plate.quadraticCurveTo((ba.x - wTop * 0.5) * MM, yTop * MM, (ba.x - wTop * 0.5) * MM, (yTop - 5.0) * MM);
    plate.closePath();

    // 精确 Ø7 mm 圆通孔
    const hole = new T.Path();
    hole.absarc(ba.x * MM, ba.y * MM, (ba.holeDia * 0.5) * MM, 0, Math.PI * 2, false);
    plate.holes.push(hole);

    // 下部拱形减轻窗（还原 A01 放大图下部圆拱门洞）
    const lowerWindow = roundedRectPath((ba.x - 6.8) * MM, 98.5 * MM, 13.6 * MM, 14.0 * MM, 4.2 * MM);
    plate.holes.push(lowerWindow);

    const plateGeo = scaleExtrudeUvs(new T.ExtrudeGeometry(plate, {
      depth: 4.4 * MM,
      bevelEnabled: true,
      bevelThickness: 0.6 * MM,
      bevelSize: 0.5 * MM,
      bevelSegments: 1,
      curveSegments: 12,
    }));
    plateGeo.translate(0, 0, (ba.z - 2.2) * MM);
    const plateMesh = new T.Mesh(plateGeo, mats.tankHdpe);
    plateMesh.userData.manualRole = 'tank';
    g.add(plateMesh);

    // 两侧顺滑折边加强筋（向 +Z 前翻围成 U 形凹盒，并柔和弧形落座于壶顶，无尖锐倒刺！）
    // localX = -z => rotateY(+PI/2) => worldZ = -localX
    // z = +39..+50（上部围成 U 盒向前翻出 9mm），下部沿弧线平稳贴合壶顶 z = +29..+56
    const wingShape = new T.Shape();
    wingShape.moveTo(-47.5 * MM, 145.5 * MM);
    wingShape.lineTo(-39.0 * MM, 145.5 * MM);
    wingShape.quadraticCurveTo(-36.0 * MM, 118.0 * MM, -29.5 * MM, 92.0 * MM);
    wingShape.lineTo(-55.5 * MM, 89.0 * MM);
    wingShape.quadraticCurveTo(-51.0 * MM, 114.0 * MM, -47.5 * MM, 132.0 * MM);
    wingShape.closePath();

    const wingGeo = scaleExtrudeUvs(new T.ExtrudeGeometry(wingShape, {
      depth: 3.4 * MM,
      bevelEnabled: true,
      bevelThickness: 0.45 * MM,
      bevelSize: 0.4 * MM,
      bevelSegments: 1,
      curveSegments: 10,
    }));
    wingGeo.translate(0, 0, -1.7 * MM);
    wingGeo.rotateY(Math.PI / 2);

    for (const side of [-1, 1]) {
      const wing = new T.Mesh(wingGeo, mats.tankHdpe);
      wing.position.x = (ba.x + side * (wTop * 0.5 - 1.5)) * MM;
      wing.userData.manualRole = 'tank';
      g.add(wing);
    }

    // 顶部与中腰水平围边（围合出 A01 放大图经典的深凹盒结构，朝向 +Z 清晰可见！）
    const topLip = new T.Mesh(new T.BoxGeometry((wTop - 1.5) * MM, 3.4 * MM, 9.0 * MM), mats.tankHdpe);
    topLip.position.set(ba.x * MM, (yTop - 1.8) * MM, (ba.z + 2.4) * MM);
    topLip.userData.manualRole = 'tank';
    g.add(topLip);

    const midBridge = new T.Mesh(new T.BoxGeometry((wTop - 1.5) * MM, 4.0 * MM, 10.0 * MM), mats.tankHdpe);
    midBridge.position.set(ba.x * MM, 116.5 * MM, (ba.z + 2.6) * MM);
    midBridge.userData.manualRole = 'tank';
    g.add(midBridge);

    // 孔周圆台与正/背十字对角加强筋（正对 A01 放大图细节，无螺柱与紫螺母）
    const bossRingPts = [
      new T.Vector2(3.55 * MM, 0),
      new T.Vector2(7.2 * MM, 0),
      new T.Vector2(6.8 * MM, 3.6 * MM),
      new T.Vector2(3.55 * MM, 3.6 * MM),
    ];
    const bossRingGeo = new T.LatheGeometry(bossRingPts, 20);
    bossRingGeo.rotateX(Math.PI / 2);
    const bossRing = new T.Mesh(bossRingGeo, mats.tankHdpe);
    bossRing.position.set(ba.x * MM, ba.y * MM, (ba.z + 1.8) * MM);
    bossRing.userData.manualRole = 'tank';
    g.add(bossRing);

    for (const ang of [Math.PI / 4, -Math.PI / 4]) {
      for (const sgn of [-1, 1]) {
        const segLen = 5.8;
        const rMid = 6.5 + segLen * 0.5;
        const rib = new T.Mesh(new T.BoxGeometry(segLen * MM, 1.8 * MM, 3.4 * MM), mats.tankHdpe);
        rib.position.set(
          (ba.x + Math.cos(ang) * rMid * sgn) * MM,
          (ba.y + Math.sin(ang) * rMid * sgn) * MM,
          (ba.z + 3.2) * MM,
        );
        rib.rotation.z = ang;
        rib.userData.manualRole = 'tank';
        g.add(rib);
      }
    }

    group.add(g);
  }

  // --- (4) 前侧腰部下方外伸带长圆孔的小卡扣耳：中心 (-15, -11, +73)，带一体式水平承托根桥（彻底消除悬浮！） ---
  {
    const fe = ENVELOPE_MM.brackets.frontEar;
    const g = new T.Group();
    g.name = 'Bracket_FrontSlottedEar';

    const ear = roundedRectShape(-82.5 * MM, (fe.y - 10.5) * MM, 23.0 * MM, 21.0 * MM, 3.4 * MM);
    const slot = roundedRectPath(-77.2 * MM, (fe.y - 5.6) * MM, 5.2 * MM, 11.2 * MM, 2.5 * MM);
    ear.holes.push(slot);

    const earGeo = scaleExtrudeUvs(new T.ExtrudeGeometry(ear, {
      depth: 4.0 * MM,
      bevelEnabled: true,
      bevelThickness: 0.5 * MM,
      bevelSize: 0.45 * MM,
      bevelSegments: 1,
      curveSegments: 10,
    }));
    earGeo.translate(0, 0, -2.0 * MM);
    earGeo.rotateY(Math.PI / 2);

    const earMesh = new T.Mesh(earGeo, mats.tankHdpe);
    earMesh.position.x = fe.x * MM;
    earMesh.userData.manualRole = 'tank';
    g.add(earMesh);

    // 一体式水平根部承托壁（沿 X 从 x = -16.8mm 坚实连入壶体前壁 x = +8mm，彻底零悬浮！）
    const rootBridge = new T.Mesh(new T.BoxGeometry(24.8 * MM, 21.0 * MM, 6.2 * MM), mats.tankHdpe);
    rootBridge.name = 'FrontEar_RootBridge';
    rootBridge.position.set(-4.4 * MM, fe.y * MM, 62.2 * MM);
    rootBridge.userData.manualRole = 'tank';
    g.add(rootBridge);

    // 上下水平小加强三角肋，与前壁圆润过渡
    for (const dy of [-9.0, +9.0]) {
      const gusset = new T.Mesh(new T.BoxGeometry(22.0 * MM, 3.0 * MM, 10.0 * MM), mats.tankHdpe);
      gusset.position.set(-4.0 * MM, (fe.y + dy) * MM, 63.0 * MM);
      gusset.userData.manualRole = 'tank';
      g.add(gusset);
    }

    group.add(g);
  }

  // --- (5) 壶顶靠后偏外侧小定位凸耳（见 A01 加液口与蓝色细管之间的小耳） ---
  {
    const tab = roundedRectShape(-6.8 * MM, 0, 13.6 * MM, 13.5 * MM, 3.6 * MM);
    const hole = new T.Path();
    hole.absarc(0, 8.2 * MM, 2.4 * MM, 0, Math.PI * 2, false);
    tab.holes.push(hole);
    const tabGeo = scaleExtrudeUvs(new T.ExtrudeGeometry(tab, {
      depth: 3.4 * MM,
      bevelEnabled: true,
      bevelThickness: 0.45 * MM,
      bevelSize: 0.4 * MM,
      bevelSegments: 1,
      curveSegments: 10,
    }));
    tabGeo.translate(0, 0, -1.7 * MM);
    const tabMesh = new T.Mesh(tabGeo, mats.tankHdpe);
    tabMesh.name = 'Tank_TopLocatingTab';
    tabMesh.position.set(-18.0 * MM, 91.5 * MM, -22.0 * MM);
    tabMesh.userData.manualRole = 'tank';
    group.add(tabMesh);
  }

  return group;
}

// 5. 前下外角一体式 U 形镂空泵护框（顶高精准对齐 A01/A03 约 y = -43mm，饱满露出泵体上部与防呆插座）
function buildPumpCageGroup(mats) {
  const group = new T.Group();
  group.name = 'Tank_PumpCage';
  const c = ENVELOPE_MM.cage;
  const wallTopY = -43.5; // 精准对标 A01 / A02 / A03 护框半高围栏

  // (1) 底托板（顶面精确 y = -102.0 mm，承托洗涤泵底面）
  {
    const tray = new T.Shape();
    const x0 = c.xMin;
    const x1 = 2.0;
    const z0 = c.zMin;
    const z1 = c.zMax;
    const r = 6.5;
    tray.moveTo(x1 * MM, -z1 * MM);
    tray.lineTo((x0 + r) * MM, -z1 * MM);
    tray.quadraticCurveTo(x0 * MM, -z1 * MM, x0 * MM, -(z1 - r) * MM);
    tray.lineTo(x0 * MM, -(z0 + r + 3.0) * MM);
    tray.quadraticCurveTo(x0 * MM, -z0 * MM, (x0 + r + 3.0) * MM, -z0 * MM);
    tray.lineTo(x1 * MM, -z0 * MM);
    tray.closePath();

    const trayGeo = scaleExtrudeUvs(new T.ExtrudeGeometry(tray, {
      depth: 4.2 * MM,
      bevelEnabled: true,
      bevelThickness: 0.6 * MM,
      bevelSize: 0.55 * MM,
      bevelSegments: 1,
      curveSegments: 10,
    }));
    trayGeo.rotateX(-Math.PI / 2);
    trayGeo.translate(0, (-102.0 - 4.2 - 0.6) * MM, 0);
    const trayMesh = new T.Mesh(trayGeo, mats.tankHdpe);
    trayMesh.name = 'PumpCage_BottomTray';
    trayMesh.userData.manualRole = 'tank';
    group.add(trayMesh);
  }

  // (2) 前侧护墙（+Z 侧，带减轻窗）
  {
    const wall = new T.Shape();
    wall.moveTo(1.5 * MM, -104.5 * MM);
    wall.lineTo(c.xMin * MM, -104.5 * MM);
    wall.lineTo(c.xMin * MM, (wallTopY - 7.5) * MM);
    wall.quadraticCurveTo(c.xMin * MM, wallTopY * MM, (c.xMin + 7.5) * MM, wallTopY * MM);
    wall.lineTo(1.5 * MM, wallTopY * MM);
    wall.closePath();

    const win = roundedRectPath(-38.0 * MM, -88.0 * MM, 23.0 * MM, 30.0 * MM, 3.2 * MM);
    wall.holes.push(win);

    const wallGeo = scaleExtrudeUvs(new T.ExtrudeGeometry(wall, {
      depth: 3.4 * MM,
      bevelEnabled: true,
      bevelThickness: 0.42 * MM,
      bevelSize: 0.4 * MM,
      bevelSegments: 1,
      curveSegments: 10,
    }));
    wallGeo.translate(0, 0, (c.zMax - 3.82) * MM);
    const wallMesh = new T.Mesh(wallGeo, mats.tankHdpe);
    wallMesh.name = 'PumpCage_FrontWall';
    wallMesh.userData.manualRole = 'tank';
    group.add(wallMesh);
  }

  // (3) 后侧护墙（-Z 侧，底部开大拱形细管穿出缺口，确保 0 穿插）
  {
    const wall = new T.Shape();
    wall.moveTo(1.5 * MM, -104.5 * MM);
    wall.lineTo(-22.0 * MM, -104.5 * MM);
    wall.lineTo(-22.0 * MM, -86.5 * MM);
    wall.quadraticCurveTo(-22.0 * MM, -79.5 * MM, -29.0 * MM, -79.5 * MM);
    wall.lineTo(c.xMin * MM, -79.5 * MM);
    wall.lineTo(c.xMin * MM, (wallTopY - 7.5) * MM);
    wall.quadraticCurveTo(c.xMin * MM, wallTopY * MM, (c.xMin + 7.5) * MM, wallTopY * MM);
    wall.lineTo(1.5 * MM, wallTopY * MM);
    wall.closePath();

    const win = roundedRectPath(-38.0 * MM, -70.0 * MM, 22.0 * MM, 16.0 * MM, 2.8 * MM);
    wall.holes.push(win);

    const wallGeo = scaleExtrudeUvs(new T.ExtrudeGeometry(wall, {
      depth: 3.4 * MM,
      bevelEnabled: true,
      bevelThickness: 0.42 * MM,
      bevelSize: 0.4 * MM,
      bevelSegments: 1,
      curveSegments: 10,
    }));
    wallGeo.translate(0, 0, (c.zMin + 0.42) * MM);
    const wallMesh = new T.Mesh(wallGeo, mats.tankHdpe);
    wallMesh.name = 'PumpCage_RearWall';
    wallMesh.userData.manualRole = 'tank';
    group.add(wallMesh);
  }

  // (4) 外侧 (-X) 左右半高镂空围栏护翼（中央 z ∈ [+21.5, +48.5] 大方敞开露出泵体！）
  {
    // 左（后外）护翼：z ∈ [+7.0, +21.5]
    const leftWing = new T.Shape();
    leftWing.moveTo(-21.5 * MM, -104.5 * MM);
    leftWing.lineTo(-14.5 * MM, -104.5 * MM);
    leftWing.lineTo(-14.5 * MM, -84.5 * MM);
    leftWing.quadraticCurveTo(-14.5 * MM, -79.5 * MM, -9.5 * MM, -79.5 * MM);
    leftWing.lineTo(-7.0 * MM, -79.5 * MM);
    leftWing.lineTo(-7.0 * MM, (wallTopY - 6.0) * MM);
    leftWing.quadraticCurveTo(-7.0 * MM, wallTopY * MM, -13.0 * MM, wallTopY * MM);
    leftWing.lineTo(-18.5 * MM, wallTopY * MM);
    leftWing.quadraticCurveTo(-21.5 * MM, wallTopY * MM, -21.5 * MM, (wallTopY - 4.0) * MM);
    leftWing.closePath();

    const leftWin = roundedRectPath(-19.0 * MM, -69.0 * MM, 8.8 * MM, 17.5 * MM, 2.0 * MM);
    leftWing.holes.push(leftWin);

    const leftGeo = scaleExtrudeUvs(new T.ExtrudeGeometry(leftWing, {
      depth: 3.2 * MM,
      bevelEnabled: true,
      bevelThickness: 0.4 * MM,
      bevelSize: 0.38 * MM,
      bevelSegments: 1,
      curveSegments: 10,
    }));
    leftGeo.rotateY(Math.PI / 2);
    leftGeo.translate((c.xMin + 0.4) * MM, 0, 0);

    const leftMesh = new T.Mesh(leftGeo, mats.tankHdpe);
    leftMesh.name = 'PumpCage_OutboardLeftWing';
    leftMesh.userData.manualRole = 'tank';
    group.add(leftMesh);

    // 右（前外）护翼：z ∈ [+48.5, +63.2]
    const rightWing = new T.Shape();
    rightWing.moveTo(-63.2 * MM, -104.5 * MM);
    rightWing.lineTo(-48.5 * MM, -104.5 * MM);
    rightWing.lineTo(-48.5 * MM, (wallTopY - 4.0) * MM);
    rightWing.quadraticCurveTo(-48.5 * MM, wallTopY * MM, -52.0 * MM, wallTopY * MM);
    rightWing.lineTo(-57.0 * MM, wallTopY * MM);
    rightWing.quadraticCurveTo(-63.2 * MM, wallTopY * MM, -63.2 * MM, (wallTopY - 6.0) * MM);
    rightWing.closePath();

    const rightWin = roundedRectPath(-60.2 * MM, -69.0 * MM, 9.2 * MM, 17.5 * MM, 2.0 * MM);
    rightWing.holes.push(rightWin);

    const rightGeo = scaleExtrudeUvs(new T.ExtrudeGeometry(rightWing, {
      depth: 3.2 * MM,
      bevelEnabled: true,
      bevelThickness: 0.4 * MM,
      bevelSize: 0.38 * MM,
      bevelSegments: 1,
      curveSegments: 10,
    }));
    rightGeo.rotateY(Math.PI / 2);
    rightGeo.translate((c.xMin + 0.4) * MM, 0, 0);

    const rightMesh = new T.Mesh(rightGeo, mats.tankHdpe);
    rightMesh.name = 'PumpCage_OutboardRightWing';
    rightMesh.userData.manualRole = 'tank';
    group.add(rightMesh);
  }

  return group;
}

// 6. 壶身外侧 2 个一体成型弹性 C 形洗涤管固定卡爪（开口朝 -X，精准半抱 Ø7.6mm 细管）
function buildHoseClipsGroup(mats) {
  const group = new T.Group();
  group.name = 'Tank_HoseClips';

  const makeClip = (name, [cx, cy, cz]) => {
    const rIn = ENVELOPE_MM.hose.radius + 0.18;
    const wall = 2.15;
    const rOut = rIn + wall;
    const openHalfAng = 0.92;
    const aStart = -(Math.PI - openHalfAng);
    const aEnd = +(Math.PI - openHalfAng);
    const segs = 14;

    const ptsOut = [];
    const ptsIn = [];
    for (let i = 0; i <= segs; i++) {
      const a = lerp(aStart, aEnd, i / segs);
      ptsOut.push([cx + rOut * Math.cos(a), -cz + rOut * Math.sin(a)]);
      ptsIn.push([cx + rIn * Math.cos(a), -cz + rIn * Math.sin(a)]);
    }

    const cRing = new T.Shape();
    cRing.moveTo(ptsOut[0][0] * MM, ptsOut[0][1] * MM);
    for (let i = 1; i <= segs; i++) cRing.lineTo(ptsOut[i][0] * MM, ptsOut[i][1] * MM);
    cRing.lineTo((cx + (rIn + 0.8) * Math.cos(aEnd + 0.12)) * MM, (-cz + (rIn + 0.8) * Math.sin(aEnd + 0.12)) * MM);
    for (let i = segs; i >= 0; i--) cRing.lineTo(ptsIn[i][0] * MM, ptsIn[i][1] * MM);
    cRing.lineTo((cx + (rIn + 0.8) * Math.cos(aStart - 0.12)) * MM, (-cz + (rIn + 0.8) * Math.sin(aStart - 0.12)) * MM);
    cRing.closePath();

    const clipH = 8.4;
    const ringGeo = scaleExtrudeUvs(new T.ExtrudeGeometry(cRing, {
      depth: clipH * MM,
      bevelEnabled: true,
      bevelThickness: 0.4 * MM,
      bevelSize: 0.3 * MM,
      bevelSegments: 1,
    }));
    ringGeo.rotateX(-Math.PI / 2);
    ringGeo.translate(0, (cy - clipH * 0.5) * MM, 0);

    const clipGroup = new T.Group();
    clipGroup.name = name;
    const ringMesh = new T.Mesh(ringGeo, mats.tankHdpe);
    ringMesh.userData.manualRole = 'tank';
    clipGroup.add(ringMesh);

    const bridgeLen = Math.abs((cx + rIn + 0.6) - (-46.0));
    const bridge = new T.Mesh(new T.BoxGeometry(bridgeLen * MM, (clipH + 0.4) * MM, 7.2 * MM), mats.tankHdpe);
    bridge.position.set((-46.0 - bridgeLen * 0.5) * MM, cy * MM, cz * MM);
    bridge.userData.manualRole = 'tank';
    clipGroup.add(bridge);

    return clipGroup;
  };

  group.add(makeClip('HoseClip_Lower', ENVELOPE_MM.clips.lower));
  group.add(makeClip('HoseClip_Upper', ENVELOPE_MM.clips.upper));
  return group;
}

// 7. 合模筋外侧 2 处加厚搭块 / 导向小肋（对应 A01 / A02 / A03）
function buildWeldBossesGroup(mats) {
  const group = new T.Group();
  group.name = 'Tank_WeldPads';

  const pad1Shape = roundedRectShape(-5.5 * MM, -7.5 * MM, 11.0 * MM, 15.0 * MM, 1.6 * MM);
  const pad1Geo = scaleExtrudeUvs(new T.ExtrudeGeometry(pad1Shape, {
    depth: 6.2 * MM,
    bevelEnabled: true,
    bevelThickness: 0.55 * MM,
    bevelSize: 0.5 * MM,
    bevelSegments: 1,
    curveSegments: 8,
  }));
  pad1Geo.rotateY(Math.PI / 2);
  const pad1 = new T.Mesh(pad1Geo, mats.tankHdpe);
  pad1.name = 'WeldPad_RearOuter';
  pad1.position.set(-54.0 * MM, weldSeamYMm(-30) * MM, -30.0 * MM);
  pad1.userData.manualRole = 'tank';
  group.add(pad1);

  for (const [idx, zPos] of [[1, 5.0], [2, 12.0]]) {
    const rib = new T.Mesh(new T.BoxGeometry(5.8 * MM, 7.2 * MM, 2.4 * MM), mats.tankHdpe);
    rib.name = `WeldGuideRib_${idx}`;
    rib.position.set(-50.5 * MM, (weldSeamYMm(zPos) + 5.2) * MM, zPos * MM);
    rib.userData.manualRole = 'tank';
    group.add(rib);
  }

  return group;
}

export function buildWasherTankBody(mats) {
  const tankGroup = new T.Group();
  tankGroup.name = 'WasherTank_Body';

  const shellMesh = new T.Mesh(buildMainTankShellGeometry(), mats.tankHdpe);
  shellMesh.name = 'TankShell_Main';
  shellMesh.userData.manualRole = 'tank';
  tankGroup.add(shellMesh);

  const flangeMesh = new T.Mesh(buildWeldFlangeGeometry(), mats.tankHdpe);
  flangeMesh.name = 'Tank_WeldFlange';
  flangeMesh.userData.manualRole = 'tank';
  tankGroup.add(flangeMesh);

  tankGroup.add(buildWeldBossesGroup(mats));
  tankGroup.add(buildFillerNeckGroup(mats));
  tankGroup.add(buildBracketsGroup(mats));
  tankGroup.add(buildPumpCageGroup(mats));
  tankGroup.add(buildHoseClipsGroup(mats));

  tankGroup.traverse(obj => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return tankGroup;
}
