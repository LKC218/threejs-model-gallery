import * as T from 'three';
import { getTerrainHeight, CAMERAS, REPROJECTION_ANCHORS, REFERENCE_ASPECT, TAVERN_SPEC, GATEHOUSE_SPEC, localToWorld } from './specs.js';

function roundList(vec, digits = 4) {
  return [Number(vec.x.toFixed(digits)), Number(vec.y.toFixed(digits)), Number(vec.z.toFixed(digits))];
}

function isObjectVisible(obj, stopAt) {
  let current = obj;
  while (current) {
    if (!current.visible) return false;
    if (current === stopAt) break;
    current = current.parent;
  }
  return true;
}

/**
 * 零 DOM 依赖的通用三维场景几何审计。
 */
export function auditScene(
  root,
  {
    includeHidden = false,
    budget = null,
    safetyBounds = null,
    requiredNames = [],
    digits = 4,
  } = {},
) {
  root.updateWorldMatrix(true, true);

  let meshCount = 0;
  let totalTris = 0;
  let visibleTris = 0;
  let nanVertices = 0;
  const negativeScaleNames = [];
  const partTris = {};
  const bounds = new T.Box3();
  const localBox = new T.Box3();

  const countMesh = (obj, partKey) => {
    meshCount += 1;
    const geo = obj.geometry;
    const pos = geo?.getAttribute('position');
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
          nanVertices += 1;
        }
      }
    }
    const baseTris = geo?.index ? geo.index.count / 3 : pos ? pos.count / 3 : 0;
    const tris = obj.isInstancedMesh ? baseTris * obj.count : baseTris;
    const visible = isObjectVisible(obj, root);

    totalTris += tris;
    if (visible) visibleTris += tris;
    if (partKey) partTris[partKey] = (partTris[partKey] || 0) + tris;

    if (obj.matrixWorld.determinant() < 0) {
      negativeScaleNames.push(obj.name || '(未命名网格)');
    }

    if (includeHidden || visible) {
      const source = obj.isInstancedMesh ? obj : geo;
      if (source && !source.boundingBox) source.computeBoundingBox();
      if (source?.boundingBox) {
        bounds.union(localBox.copy(source.boundingBox).applyMatrix4(obj.matrixWorld));
      }
    }
  };

  if (root.children.length) {
    for (const child of root.children) {
      const key = child.name || 'unnamed';
      child.traverse(obj => {
        if (obj.isMesh) countMesh(obj, key);
      });
      if (partTris[key] !== undefined) partTris[key] = Math.round(partTris[key]);
    }
  } else if (root.isMesh) {
    countMesh(root, root.name || 'root');
  }

  const missingNames = requiredNames.filter(name => !root.getObjectByName(name));
  const targetTris = Math.round(includeHidden ? totalTris : visibleTris);
  const trisInBudget = !budget || (targetTris >= budget[0] && targetTris <= budget[1]);

  let safetyPass = true;
  if (safetyBounds && !bounds.isEmpty()) {
    if (safetyBounds.minX !== undefined && bounds.min.x < safetyBounds.minX) safetyPass = false;
    if (safetyBounds.maxX !== undefined && bounds.max.x > safetyBounds.maxX) safetyPass = false;
    if (safetyBounds.minY !== undefined && bounds.min.y < safetyBounds.minY) safetyPass = false;
    if (safetyBounds.maxY !== undefined && bounds.max.y > safetyBounds.maxY) safetyPass = false;
    if (safetyBounds.minZ !== undefined && bounds.min.z < safetyBounds.minZ) safetyPass = false;
    if (safetyBounds.maxZ !== undefined && bounds.max.z > safetyBounds.maxZ) safetyPass = false;
  }

  const size = bounds.isEmpty() ? new T.Vector3() : bounds.getSize(new T.Vector3());

  return {
    meshCount,
    totalTris: Math.round(totalTris),
    visibleTris: Math.round(visibleTris),
    partTris,
    nanVertices,
    negativeScaleMeshes: negativeScaleNames.length,
    negativeScaleNames,
    missingNames,
    trisInBudget,
    safetyPass,
    bbox: bounds.isEmpty()
      ? null
      : {
          min: roundList(bounds.min, digits),
          max: roundList(bounds.max, digits),
          size: roundList(size, digits),
        },
    allPass:
      nanVertices === 0 &&
      negativeScaleNames.length === 0 &&
      missingNames.length === 0 &&
      trisInBudget &&
      safetyPass,
  };
}

/**
 * 校验斜坡建筑基座：建筑网格的真实最低顶点须低于所在采样点地形，杜绝斜坡悬空。
 */
export function verifySlopeFoundation(object, samplePointsXZ) {
  object.updateWorldMatrix(true, true);
  let minY = Infinity;
  const v = new T.Vector3();
  object.traverseVisible(obj => {
    if (!obj.isMesh) return;
    const pos = obj.geometry?.getAttribute('position');
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
      if (v.y < minY) minY = v.y;
    }
  });
  let maxTerrainGap = -Infinity;
  for (const [x, z] of samplePointsXZ) {
    const ty = getTerrainHeight(x, z);
    const gap = minY - ty;
    if (gap > maxTerrainGap) maxTerrainGap = gap;
  }
  return {
    pass: maxTerrainGap <= 0.05,
    minY: Number(minY.toFixed(3)),
    maxGapAboveTerrain: Number(maxTerrainGap.toFixed(3)),
  };
}

/**
 * 校验廊桥下通行净空：采样拱洞中心区域不应有任何桥体顶点侵入通行净空盒。
 */
export function verifyBridgeArchClearance(gatehouseRoot, { xMin = 0.35, xMax = 3.85, zMin = -39.0, zMax = -35.8, clearHeight = 2.65 } = {}) {
  gatehouseRoot.updateWorldMatrix(true, true);
  const roadY = getTerrainHeight((xMin + xMax) * 0.5, (zMin + zMax) * 0.5);
  const ceilingMinY = roadY + clearHeight;
  let intrudingVertices = 0;
  let lowestBridgeYInLane = Infinity;
  const v = new T.Vector3();

  gatehouseRoot.traverseVisible(obj => {
    if (!obj.isMesh) return;
    const pos = obj.geometry?.getAttribute('position');
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
      if (v.x >= xMin && v.x <= xMax && v.z >= zMin && v.z <= zMax) {
        if (v.y > roadY + 0.15 && v.y < lowestBridgeYInLane) lowestBridgeYInLane = v.y;
        if (v.y > roadY + 0.15 && v.y < ceilingMinY) intrudingVertices += 1;
      }
    }
  });

  const measuredClearance = Number.isFinite(lowestBridgeYInLane) ? lowestBridgeYInLane - roadY : Infinity;
  return {
    pass: intrudingVertices === 0 && measuredClearance >= clearHeight,
    roadY: Number(roadY.toFixed(3)),
    measuredClearance: Number(measuredClearance.toFixed(3)),
    intrudingVertices,
  };
}

/**
 * 防透视畸变专项审计：校验所有建筑单体的铅垂同轴度、屋顶对称度、屋脊水平度及移轴平视相机。
 */
export function verifyArchitecturalPlumbAndSymmetry(root) {
  root.updateWorldMatrix(true, true);
  const issues = [];

  // 1. 规格级硬约束：严禁非零偏心倾斜与屋脊偏置
  if (GATEHOUSE_SPEC.watchtower.leanX !== 0) issues.push('瞭望塔 leanX 不为零');
  if (TAVERN_SPEC.mainChimney.leanX !== 0) issues.push('主烟囱 leanX 不为零');
  if (TAVERN_SPEC.wingA.ridgeOffsetX !== 0) issues.push('酒馆前厅屋脊不对称');
  if (TAVERN_SPEC.wingB.ridgeX !== 0) issues.push('酒馆后主厅屋脊不对称');
  if (Math.abs(CAMERAS.hero.position[1] - CAMERAS.hero.target[1]) > 1e-4) {
    issues.push('主相机未保持水平平视（将引入三点透视倒楼畸变）');
  }

  // 2. 瞭望塔塔身与尖顶实测同轴旋转对称性
  const checkCoaxial = (meshName, tol = 0.08) => {
    const mesh = root.getObjectByName(meshName);
    if (!mesh?.geometry) {
      issues.push(`未找到 ${meshName}`);
      return;
    }
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox;
    const cx = (box.min.x + box.max.x) * 0.5;
    const cz = (box.min.z + box.max.z) * 0.5;
    if (Math.abs(cx) > tol || Math.abs(cz) > tol) {
      issues.push(`${meshName} 偏离中心轴: cx=${cx.toFixed(3)}, cz=${cz.toFixed(3)}`);
    }
  };
  checkCoaxial('Watchtower_Shaft', 0.08);
  checkCoaxial('Watchtower_Spire', 0.05);

  // 3. 酒馆双屋顶局部 X 轴对称性
  for (const roofName of ['Tavern_WingA_Roof', 'Tavern_WingB_Roof']) {
    const mesh = root.getObjectByName(roofName);
    if (!mesh?.geometry) {
      issues.push(`未找到 ${roofName}`);
      continue;
    }
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox;
    const symErr = Math.abs(box.min.x + box.max.x);
    if (symErr > 0.08) {
      issues.push(`${roofName} 左右屋坡不对称: err=${symErr.toFixed(3)}m`);
    }
  }

  // 4. 后屋两跨屋脊水平度检验（最高点带沿 X 轴无斜向扭曲）
  for (const roofName of ['Gatehouse_MainHall_Roof', 'Gatehouse_WestAnnex_Roof']) {
    const mesh = root.getObjectByName(roofName);
    if (!mesh?.geometry) {
      issues.push(`未找到 ${roofName}`);
      continue;
    }
    const pos = mesh.geometry.getAttribute('position');
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y > maxY) maxY = y;
    }
    // 检验两端屋脊端点高度差（两端 zStart / zEnd 应严格等高，容差 0.14m 仅允许轻微中段垂弧）
    let nearEndMaxY = -Infinity;
    let farEndMaxY = -Infinity;
    mesh.geometry.computeBoundingBox();
    const zMin = mesh.geometry.boundingBox.min.z;
    const zMax = mesh.geometry.boundingBox.max.z;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      const y = pos.getY(i);
      if (z > zMax - 0.35 && y > nearEndMaxY) nearEndMaxY = y;
      if (z < zMin + 0.35 && y > farEndMaxY) farEndMaxY = y;
    }
    if (Math.abs(nearEndMaxY - farEndMaxY) > 0.14) {
      issues.push(`${roofName} 两端屋脊不等高: delta=${Math.abs(nearEndMaxY - farEndMaxY).toFixed(3)}m`);
    }
  }

  return { pass: issues.length === 0, issues };
}

/**
 * 校验单视角主相机（含建筑移轴 setViewOffset）下 5 项纯建筑锚点重投影误差。
 */
export function verifyHeroAnchorReprojection() {
  const camSpec = CAMERAS.hero;
  const W = 1920;
  const H = 860;
  const camera = new T.PerspectiveCamera(camSpec.fov, REFERENCE_ASPECT, 0.5, 1100);
  camera.position.set(...camSpec.position);
  camera.lookAt(...camSpec.target);
  if (camSpec.shiftY) {
    camera.setViewOffset(W, H, 0, camSpec.shiftY * H, W, H);
  }
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  const results = [];
  let maxErr = 0;
  let allPass = true;

  for (const anchor of REPROJECTION_ANCHORS) {
    const p = new T.Vector3(...anchor.world).project(camera);
    const u = (p.x * 0.5 + 0.5) * W;
    const v = (-p.y * 0.5 + 0.5) * H;
    const err = Math.hypot(u - anchor.refPixel[0], v - anchor.refPixel[1]);
    const pass = err <= anchor.tolerancePx;
    if (!pass) allPass = false;
    if (err > maxErr) maxErr = err;
    results.push({
      name: anchor.name,
      projected: [Number(u.toFixed(1)), Number(v.toFixed(1))],
      ref: anchor.refPixel,
      errorPx: Number(err.toFixed(1)),
      pass,
    });
  }

  return { allPass, maxErrorPx: Number(maxErr.toFixed(1)), anchors: results };
}

/**
 * 校验海岸海鸟双关节结构、大尺度 3D 样条轨迹动力学（压坡滚转、振翅-滑翔切换）及全航程建筑/地形避障净空。
 */
export function verifyBirdFlightTrajectories(root) {
  const birdsGroup = root.getObjectByName('Story_Birds');
  if (!birdsGroup || typeof birdsGroup.userData?.sampleAllBirdsAt !== 'function') {
    return { pass: false, issues: ['未找到 Story_Birds 或缺少 sampleAllBirdsAt 动力学采样器'] };
  }

  const issues = [];
  const birdCount = birdsGroup.userData.birdCount || 0;
  const heroBirdCount = birdsGroup.userData.heroBirdCount || 0;
  if (birdCount < 8) issues.push(`海鸟总数不足: ${birdCount} < 8`);
  if (heroBirdCount !== 3) issues.push(`主角巡航海鸟数量应为 3: 实测 ${heroBirdCount}`);

  // 校验双关节拟真解剖结构完整存在
  for (let i = 1; i <= birdCount; i++) {
    const prefix = `Story_Bird_${i}`;
    for (const part of ['Body', 'Beak', 'TailPivot', 'LeftShoulder', 'LeftWrist', 'RightShoulder', 'RightWrist']) {
      if (!birdsGroup.getObjectByName(`${prefix}_${part}`)) {
        issues.push(`缺少海鸟拟真组件: ${prefix}_${part}`);
      }
    }
  }

  const tw = GATEHOUSE_SPEC.watchtower;
  const towerSpireTopY = tw.center[1] + tw.shaftHeight + tw.hoardingHeight + tw.spireHeight;
  const mainChimneyWorld = localToWorld(
    [TAVERN_SPEC.mainChimney.localPos[0], TAVERN_SPEC.mainChimney.localPos[1], TAVERN_SPEC.mainChimney.localPos[2]],
    TAVERN_SPEC.origin,
    TAVERN_SPEC.yawDeg,
  );
  const mainChimneyTopY = mainChimneyWorld[1] + TAVERN_SPEC.mainChimney.height;

  let minTowerClearance = Infinity;
  let minChimneyClearance = Infinity;
  let minTerrainClearance = Infinity;
  let maxAbsBankDeg = 0;
  let minFlapActivity = Infinity;
  let maxFlapActivity = -Infinity;
  let heroMinX = Infinity, heroMaxX = -Infinity;
  let heroMinZ = Infinity, heroMaxZ = -Infinity;

  for (let t = 0; t <= 32.0; t += 0.25) {
    const samples = birdsGroup.userData.sampleAllBirdsAt(t);
    for (const s of samples) {
      const p = s.position;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) {
        issues.push(`${s.name} 在 t=${t} 出现非有限坐标`);
        continue;
      }

      if (s.role === 'hero') {
        if (p.x < heroMinX) heroMinX = p.x;
        if (p.x > heroMaxX) heroMaxX = p.x;
        if (p.z < heroMinZ) heroMinZ = p.z;
        if (p.z > heroMaxZ) heroMaxZ = p.z;
      }

      maxAbsBankDeg = Math.max(maxAbsBankDeg, Math.abs(s.bankDeg));
      minFlapActivity = Math.min(minFlapActivity, s.flapActivity);
      maxFlapActivity = Math.max(maxFlapActivity, s.flapActivity);

      // 1. 距瞭望塔实体包络净空（精确考虑塔身柱体与圆锥尖顶实际半径）
      const dxTw = p.x - tw.center[0];
      const dzTw = p.z - tw.center[2];
      const horizTw = Math.hypot(dxTw, dzTw);
      const spireBaseY = tw.center[1] + tw.shaftHeight + tw.hoardingHeight;
      let towerRadiusAtY = 0.25;
      if (p.y <= spireBaseY) {
        towerRadiusAtY = tw.baseRadius;
      } else if (p.y <= towerSpireTopY) {
        const tCone = (p.y - spireBaseY) / tw.spireHeight;
        towerRadiusAtY = tw.spireBaseRadius * (1 - tCone);
      }
      const dyTw = Math.max(0, p.y - (towerSpireTopY + 2.2));
      const towerClear = Math.hypot(Math.max(0, horizTw - towerRadiusAtY), dyTw);
      if (towerClear < minTowerClearance) minTowerClearance = towerClear;

      // 2. 距主烟囱包络净空
      const horizCh = Math.hypot(p.x - mainChimneyWorld[0], p.z - mainChimneyWorld[2]);
      const dyCh = Math.max(0, p.y - mainChimneyTopY);
      const chimneyClear = Math.hypot(Math.max(0, horizCh - 1.6), dyCh);
      if (chimneyClear < minChimneyClearance) minChimneyClearance = chimneyClear;

      // 3. 距地形高度净空
      const terrainClear = p.y - getTerrainHeight(p.x, p.z);
      if (terrainClear < minTerrainClearance) minTerrainClearance = terrainClear;
    }
  }

  // 采样结束后复位至 t = 0
  birdsGroup.userData.sampleAllBirdsAt(0);

  const heroSpanX = heroMaxX - heroMinX;
  const heroSpanZ = heroMaxZ - heroMinZ;

  if (heroSpanX < 30 || heroSpanZ < 30) {
    issues.push(`主角海鸟飞行空间跨度偏小: spanX=${heroSpanX.toFixed(1)}m, spanZ=${heroSpanZ.toFixed(1)}m`);
  }
  if (maxAbsBankDeg < 8 || maxAbsBankDeg > 42) {
    issues.push(`海鸟转弯压坡角超出合理物理区间: maxAbsBankDeg=${maxAbsBankDeg.toFixed(1)}°`);
  }
  if (minFlapActivity > 0.2 || maxFlapActivity < 0.8) {
    issues.push(`海鸟缺少真实的振翅-滑翔节律切换: activity ∈ [${minFlapActivity.toFixed(2)}, ${maxFlapActivity.toFixed(2)}]`);
  }
  if (minTowerClearance < 2.2) {
    issues.push(`海鸟飞行轨迹与瞭望塔净空不足: ${minTowerClearance.toFixed(2)}m < 2.2m`);
  }
  if (minChimneyClearance < 3.0) {
    issues.push(`海鸟飞行轨迹与主烟囱净空不足: ${minChimneyClearance.toFixed(2)}m < 3.0m`);
  }
  if (minTerrainClearance < 4.0) {
    issues.push(`海鸟飞行轨迹离地高度不足: ${minTerrainClearance.toFixed(2)}m < 4.0m`);
  }

  return {
    pass: issues.length === 0,
    birdCount,
    heroBirdCount,
    heroSpanX: Number(heroSpanX.toFixed(1)),
    heroSpanZ: Number(heroSpanZ.toFixed(1)),
    maxAbsBankDeg: Number(maxAbsBankDeg.toFixed(1)),
    flapRange: [Number(minFlapActivity.toFixed(2)), Number(maxFlapActivity.toFixed(2))],
    minTowerClearance: Number(minTowerClearance.toFixed(2)),
    minChimneyClearance: Number(minChimneyClearance.toFixed(2)),
    minTerrainClearance: Number(minTerrainClearance.toFixed(2)),
    issues,
  };
}
