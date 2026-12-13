import * as T from 'three';
import { paintedTexture, randomStream } from './surfaces.js';

// 各片段中 4 枚导弹的发射时刻表（与 motion.js 动作严格对齐）
export const LAUNCH_SCHEDULES = {
  salvo: [
    { pod: 0, slot: 0, t: 12.2 },
    { pod: 1, slot: 0, t: 13.0 },
    { pod: 0, slot: 1, t: 13.9 },
    { pod: 1, slot: 1, t: 14.7 },
  ],
  fire: [
    { pod: 0, slot: 0, t: 0.9 },
    { pod: 1, slot: 0, t: 1.7 },
    { pod: 0, slot: 1, t: 2.6 },
    { pod: 1, slot: 1, t: 3.4 },
  ],
};

export const COLD_EJECT_DELAY = 0.18;

// 导弹确定性解析弹道：前 0.18s 冷弹射匀速出舱，0.18s 起主引擎点火加速并优雅向上爬升拉出弧线
export function evaluateMissileFlight(launchTime, seconds, origin, forward, side) {
  const flightAge = seconds - launchTime;
  if (flightAge < 0) return null;

  const coldV = 2.65; // 冷弹射初速度 m/s
  const fwd = forward.clone().normalize();
  const up = new T.Vector3(0, 1, 0);
  const right = new T.Vector3().crossVectors(fwd, up).normalize();

  const pos = origin.clone();
  const dir = fwd.clone();
  let flame = 0;

  if (flightAge <= COLD_EJECT_DELAY) {
    // 段 1：冷弹射出管 + 微幅重力下沉 + 尾翼展开准备
    pos.addScaledVector(fwd, coldV * flightAge);
    pos.y -= 0.45 * flightAge * flightAge;
    dir.y -= 0.04 * (flightAge / COLD_EJECT_DELAY);
    dir.normalize();
  } else {
    // 段 2：空中二级主引擎点火 -> 高加速并按仰角弧线爬升
    const coldEnd = origin.clone().addScaledVector(fwd, coldV * COLD_EJECT_DELAY);
    coldEnd.y -= 0.45 * COLD_EJECT_DELAY * COLD_EJECT_DELAY;

    const bt = flightAge - COLD_EJECT_DELAY;
    const accel = 22.0;
    const dist = coldV * bt + 0.5 * accel * bt * bt;
    const pitchLift = Math.min(0.62, bt * 0.44);
    const inwardSteer = -side * Math.min(0.10, bt * 0.08);

    // 积分弧线位移与切向方向
    pos.copy(coldEnd);
    pos.addScaledVector(fwd, dist);
    pos.y += 0.5 * 8.5 * bt * bt;
    pos.addScaledVector(right, inwardSteer * dist * 0.35);

    dir.copy(fwd).addScaledVector(up, pitchLift).addScaledVector(right, inwardSteer).normalize();
    flame = Math.min(1, bt / 0.06) * (bt < 1.35 ? 1 : Math.max(0, 1 - (bt - 1.35) / 0.25));
  }

  const finDeploy = Math.min(1, flightAge / 0.14);
  return { pos, dir, flame, finDeploy, flightAge };
}

function createSmokeTexture() {
  const rand = randomStream(9505);
  const tex = paintedTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    // 多层超柔边错位不规则云团 + 中心约束，确保任何单个实例边界完全消融无圆珠感
    for (let i = 0; i < 22; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = w * (0.04 + rand() * 0.14);
      const cx = w * 0.5 + Math.cos(ang) * dist;
      const cy = h * 0.5 + Math.sin(ang) * dist;
      const r = w * (0.18 + rand() * 0.16);
      const g = ctx.createRadialGradient(cx, cy, r * 0.02, cx, cy, r);
      const shade = Math.round(195 + rand() * 55);
      g.addColorStop(0, `rgba(${shade},${shade},${shade},0.22)`);
      g.addColorStop(0.45, `rgba(${shade - 18},${shade - 18},${shade - 18},0.08)`);
      g.addColorStop(1, `rgba(${shade - 25},${shade - 25},${shade - 25},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  tex.needsUpdate = true;
  return tex;
}

function createSparkTexture() {
  const tex = paintedTexture(64, 16, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 1, w * 0.5, h * 0.5, w * 0.5);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,210,130,0.75)');
    g.addColorStop(1, 'rgba(255,120,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  tex.needsUpdate = true;
  return tex;
}

// 构建确定性火药烟雾、爆燃火球与高速火星粒子池（全量处于 Layer 1、零阴影开销）
export function createWalkerFx(scene) {
  const root = new T.Group();
  root.name = '火药特效组';
  root.layers.set(1);
  scene.add(root);

  // 1. 全场复用 1 盏无阴影瞬态点火闪光灯
  const flashLight = new T.PointLight(0xff7d28, 0, 10.5, 1.4);
  flashLight.name = '发射爆燃瞬态火光';
  flashLight.castShadow = false;
  root.add(flashLight);

  // 2. 4 个瞬态爆燃火球核（使用 AdditiveBlending 无需 Bloom 也能呈现出耀眼炽白→炽橙火光）
  const fireballTex = createSmokeTexture();
  const fireballMat = new T.MeshBasicMaterial({
    map: fireballTex,
    color: 0xffaa44,
    transparent: true,
    opacity: 0.92,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const fireballs = Array.from({ length: 4 }, (_, i) => {
    const m = new T.Mesh(new T.PlaneGeometry(1, 1), fireballMat.clone());
    m.name = `点火火球_${i}`;
    m.visible = false;
    m.layers.set(1);
    root.add(m);
    return m;
  });

  // 3. 高性能火药烟雾 InstancedMesh（支持逐实例 Alpha，单 Draw Call 绘制全部冷白气团+黑灰浓烟+尾烟弧+余烟）
  const MAX_SMOKE = 210;
  const smokeGeom = new T.PlaneGeometry(1, 1);
  const smokeAlphas = new Float32Array(MAX_SMOKE);
  const alphaAttr = new T.InstancedBufferAttribute(smokeAlphas, 1);
  alphaAttr.setUsage(T.DynamicDrawUsage);
  smokeGeom.setAttribute('aAlpha', alphaAttr);

  const smokeMat = new T.MeshBasicMaterial({
    map: fireballTex,
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  smokeMat.onBeforeCompile = shader => {
    shader.vertexShader =
      'attribute float aAlpha;\nvarying float vInstAlpha;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvInstAlpha = aAlpha;');
    shader.fragmentShader =
      'varying float vInstAlpha;\n' +
      shader.fragmentShader.replace('#include <opacity_fragment>', '#include <opacity_fragment>\ndiffuseColor.a *= vInstAlpha;');
  };
  smokeMat.customProgramCacheKey = () => 'walker-instanced-smoke';

  const smokeMesh = new T.InstancedMesh(smokeGeom, smokeMat, MAX_SMOKE);
  smokeMesh.name = '火药烟雾粒子池';
  smokeMesh.frustumCulled = false;
  smokeMesh.castShadow = false;
  smokeMesh.receiveShadow = false;
  smokeMesh.layers.set(1);
  root.add(smokeMesh);

  // 4. 高速火药火星 InstancedMesh（AdditiveBlending，单 Draw Call）
  const MAX_SPARKS = 96;
  const sparkGeom = new T.PlaneGeometry(0.11, 0.018);
  const sparkMat = new T.MeshBasicMaterial({
    map: createSparkTexture(),
    color: 0xffffff,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const sparkMesh = new T.InstancedMesh(sparkGeom, sparkMat, MAX_SPARKS);
  sparkMesh.name = '火药飞溅火星池';
  sparkMesh.frustumCulled = false;
  sparkMesh.castShadow = false;
  sparkMesh.receiveShadow = false;
  sparkMesh.layers.set(1);
  root.add(sparkMesh);

  // 预生成确定的随机种子流（确保任意时间拖动滑块粒子完全可复现、不跳帧）
  const rand = randomStream(2026);
  const coldSeeds = Array.from({ length: 4 }, () =>
    Array.from({ length: 6 }, () => ({
      rx: (rand() - 0.5) * 0.45,
      ry: (rand() - 0.35) * 0.45,
      rz: (rand() - 0.5) * 0.3,
      spin: (rand() - 0.5) * 2.5,
      scale: 0.24 + rand() * 0.14,
      life: 0.55 + rand() * 0.25,
    })),
  );
  const blastSeeds = Array.from({ length: 4 }, () =>
    Array.from({ length: 12 }, () => ({
      vx: (rand() - 0.5) * 2.2,
      vy: 0.35 + (rand() - 0.2) * 1.4,
      vz: (rand() - 0.4) * 1.8,
      spin: (rand() - 0.5) * 2.0,
      scale: 0.36 + rand() * 0.28,
      life: 2.2 + rand() * 0.9,
      darkness: 0.22 + rand() * 0.16,
    })),
  );
  const trailSeeds = Array.from({ length: 4 }, () =>
    Array.from({ length: 28 }, (_, j) => ({
      offsetT: j * 0.032,
      driftX: (rand() - 0.5) * 0.55,
      driftY: 0.35 + rand() * 0.45,
      driftZ: (rand() - 0.5) * 0.55,
      spin: (rand() - 0.5) * 1.8,
      scale: 0.32 + rand() * 0.24,
      life: 2.3 + rand() * 0.7,
    })),
  );
  const sparkSeeds = Array.from({ length: 4 }, () =>
    Array.from({ length: 24 }, () => ({
      vx: (rand() - 0.5) * 7.5,
      vy: (rand() - 0.25) * 6.5,
      vz: -2.0 + (rand() - 0.3) * 6.0,
      life: 0.38 + rand() * 0.42,
      len: 0.75 + rand() * 0.9,
    })),
  );
  const residualSeeds = Array.from({ length: 22 }, (_, i) => ({
    pod: i % 2,
    slot: (i >> 1) % 2,
    phase: (i / 22) * 1.6,
    vx: (rand() - 0.5) * 0.22,
    vy: 0.42 + rand() * 0.26,
    vz: 0.16 + rand() * 0.14,
    scale: 0.18 + rand() * 0.10,
    spin: (rand() - 0.5) * 1.4,
  }));

  const dummy = new T.Object3D();
  const tmpColor = new T.Color();
  const cWhite = new T.Color(0xe6efec);
  const cFlameOrange = new T.Color(0xff842b);
  const cCharcoal = new T.Color(0x3a3e3c);
  const cMidSmoke = new T.Color(0x6b706d);
  const cSparkHot = new T.Color(0xfff5c0);
  const cSparkMid = new T.Color(0xff6b1a);
  const cSparkCool = new T.Color(0x7c1808);
  const zeroMat = new T.Matrix4().makeScale(0, 0, 0);

  // 由静止槽锚点世界矩阵获取当前发射管口世界位置与朝向（不含导弹发射瞬间的翼舱后坐扰动，用固定部署基准方向稳稳出膛）
  const muzzlePos = new T.Vector3();
  const muzzleQuat = new T.Quaternion();
  const muzzleFwd = new T.Vector3();
  const camQuat = new T.Quaternion();
  const spinQuat = new T.Quaternion();
  const zAxis = new T.Vector3(0, 0, 1);

  function reset() {
    flashLight.intensity = 0;
    for (const fb of fireballs) fb.visible = false;
    for (let i = 0; i < MAX_SMOKE; i++) {
      smokeMesh.setMatrixAt(i, zeroMat);
      smokeAlphas[i] = 0;
    }
    for (let i = 0; i < MAX_SPARKS; i++) {
      sparkMesh.setMatrixAt(i, zeroMat);
    }
    smokeMesh.instanceMatrix.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    sparkMesh.instanceMatrix.needsUpdate = true;
  }

  reset();

  function update(rig, clip, seconds, camera) {
    if (!rig) return;
    const schedule = LAUNCH_SCHEDULES[clip];
    if (!schedule) {
      reset();
      return;
    }

    if (camera) camQuat.copy(camera.quaternion);
    else camQuat.identity();

    let smokeIdx = 0;
    let sparkIdx = 0;
    let maxFlash = 0;
    const flashPos = new T.Vector3();

    const pushSmoke = (pos, size, rotZ, color, alpha, aspect = 1.18) => {
      if (smokeIdx >= MAX_SMOKE || alpha <= 0.004 || size <= 0.005) return;
      dummy.position.copy(pos);
      spinQuat.setFromAxisAngle(zAxis, rotZ);
      dummy.quaternion.copy(camQuat).multiply(spinQuat);
      dummy.scale.set(size * aspect, size / aspect, size);
      dummy.updateMatrix();
      smokeMesh.setMatrixAt(smokeIdx, dummy.matrix);
      smokeMesh.setColorAt(smokeIdx, color);
      smokeAlphas[smokeIdx] = Math.min(1, Math.max(0, alpha));
      smokeIdx++;
    };

    const pushSpark = (pos, vel, lenScale, color) => {
      if (sparkIdx >= MAX_SPARKS) return;
      dummy.position.copy(pos);
      // 让细长火星片沿投影方向粗略朝向速度矢量并始终面向相机
      dummy.quaternion.copy(camQuat);
      const ang = Math.atan2(vel.y, vel.x + vel.z * 0.5);
      spinQuat.setFromAxisAngle(zAxis, ang);
      dummy.quaternion.multiply(spinQuat);
      dummy.scale.set(lenScale, 1, 1);
      dummy.updateMatrix();
      sparkMesh.setMatrixAt(sparkIdx, dummy.matrix);
      sparkMesh.setColorAt(sparkIdx, color);
      sparkIdx++;
    };

    const showAtOpen = clip === 'salvo' ? seconds >= 9.2 && seconds <= 21.8 : true;

    for (let idx = 0; idx < schedule.length; idx++) {
      const ev = schedule[idx];
      const podObj = rig.pods[ev.pod];
      const msl = podObj.missiles[ev.slot];
      if (!msl) continue;

      // 计算此发射管当前的管口世界原点和世界前向
      podObj.pod.updateMatrixWorld(true);
      muzzlePos.copy(msl.muzzleLocal).applyMatrix4(podObj.pod.matrixWorld);
      podObj.pod.getWorldQuaternion(muzzleQuat);
      muzzleFwd.set(0, 0, 1).applyQuaternion(muzzleQuat).normalize();

      const flight = evaluateMissileFlight(ev.t, seconds, muzzlePos, muzzleFwd, podObj.podPivot.position.x >= 0 ? 1 : -1);

      if (!flight) {
        // 尚在管内：随翼舱与发射槽运动，开舱后探出弹头待发
        if (showAtOpen) {
          msl.group.visible = true;
          msl.slotAnchor.getWorldPosition(msl.group.position);
          msl.slotAnchor.getWorldQuaternion(msl.group.quaternion);
          // 舱门展开期间微微前推 +0.05m 露头威慑
          const peek =
            clip === 'salvo'
              ? T.MathUtils.clamp((seconds - 10.0) / 1.0, 0, 1) * 0.055
              : 0.055;
          msl.group.position.addScaledVector(muzzleFwd, peek);
          for (const fin of msl.fins) fin.scale.y = 0.05;
          msl.flame.visible = false;
        } else {
          msl.group.visible = false;
        }
        fireballs[idx].visible = false;
        continue;
      }

      // 飞行中导弹定位与姿态
      msl.group.visible = flight.flightAge < 2.2;
      if (msl.group.visible) {
        msl.group.position.copy(flight.pos);
        msl.group.quaternion.setFromUnitVectors(zAxis, flight.dir);
        const finScale = 0.05 + 0.95 * flight.finDeploy;
        for (const fin of msl.fins) fin.scale.y = finScale;
        msl.flame.visible = flight.flame > 0.02;
        if (msl.flame.visible) {
          const jitter = 0.88 + 0.24 * Math.sin(seconds * 85 + idx * 2.1);
          msl.flame.scale.set(0.85 + 0.2 * flight.flame, 0.85 + 0.2 * flight.flame, flight.flame * jitter);
          msl.coreMat.opacity = 0.96 * flight.flame;
          msl.outerMat.opacity = 0.72 * flight.flame;
        }
      }

      // A. 冷弹射管口白气团 (flightAge >= 0)
      for (const s of coldSeeds[idx]) {
        const age = flight.flightAge;
        if (age < 0 || age > s.life) continue;
        const k = age / s.life;
        const p = muzzlePos
          .clone()
          .addScaledVector(muzzleFwd, 0.16 + age * 1.1 * (1 - k * 0.4))
          .add(new T.Vector3(s.rx * k, s.ry * k + age * 0.22, s.rz * k));
        pushSmoke(p, s.scale * (0.45 + k * 1.35), s.spin * age, cWhite, (1 - k) * (1 - k) * 0.38);
      }

      // B. 二级火药主点火特效 (igniteAge >= 0)
      const igniteAge = flight.flightAge - COLD_EJECT_DELAY;
      if (igniteAge < 0) {
        fireballs[idx].visible = false;
        continue;
      }

      const igniteOrigin = muzzlePos.clone().addScaledVector(muzzleFwd, 2.65 * COLD_EJECT_DELAY);
      igniteOrigin.y -= 0.45 * COLD_EJECT_DELAY * COLD_EJECT_DELAY;

      // B1. 爆燃火球与瞬态 PointLight
      const fb = fireballs[idx];
      if (igniteAge < 0.24) {
        const k = igniteAge / 0.24;
        fb.visible = true;
        fb.position.copy(igniteOrigin).addScaledVector(muzzleFwd, 0.08 * k);
        fb.quaternion.copy(camQuat);
        const fSize = 0.34 + Math.sin(k * Math.PI * 0.65) * 0.52;
        fb.scale.set(fSize, fSize, fSize);
        fb.material.color.copy(cSparkHot).lerp(cFlameOrange, Math.min(1, k * 1.6));
        fb.material.opacity = (1 - k) * (1 - k) * 0.95;

        const intensity = Math.pow(1 - k, 1.7) * 9.5;
        if (intensity > maxFlash) {
          maxFlash = intensity;
          flashPos.copy(igniteOrigin);
        }
      } else {
        fb.visible = false;
      }

      // B2. 管口/点火处反喷黑灰火药浓烟云
      for (const s of blastSeeds[idx]) {
        if (igniteAge > s.life) continue;
        const k = igniteAge / s.life;
        // 阻力指数减速位移，呈现爆燃瞬冲再缓缓上升翻涌
        const drag = 1 - Math.exp(-igniteAge * 3.4);
        const p = igniteOrigin.clone();
        p.x += s.vx * drag * 0.48;
        p.y += s.vy * drag * 0.40 + igniteAge * 0.24;
        p.z += s.vz * drag * 0.48;
        const glow = Math.max(0, 1 - igniteAge / 0.34);
        tmpColor.copy(cCharcoal).lerp(cMidSmoke, s.darkness).lerp(cFlameOrange, glow * 0.85);
        const alpha = Math.min(1, igniteAge / 0.06) * Math.pow(1 - k, 1.5) * 0.56;
        pushSmoke(p, s.scale * (0.65 + k * 2.5), s.spin * igniteAge, tmpColor, alpha, 1.24);
      }

      // B3. 导弹高速拉出的弧形浓密火药尾烟柱
      for (const s of trailSeeds[idx]) {
        const smokeAge = igniteAge - s.offsetT;
        if (smokeAge < 0 || smokeAge > s.life) continue;
        const spawnFlight = evaluateMissileFlight(ev.t, ev.t + COLD_EJECT_DELAY + s.offsetT, muzzlePos, muzzleFwd, podObj.podPivot.position.x >= 0 ? 1 : -1);
        if (!spawnFlight) continue;
        const k = smokeAge / s.life;
        const p = spawnFlight.pos.clone();
        p.x += s.driftX * k;
        p.y += s.driftY * smokeAge * 0.32;
        p.z += s.driftZ * k;
        const hot = Math.max(0, 1 - smokeAge / 0.28);
        tmpColor.copy(cMidSmoke).lerp(cCharcoal, k * 0.45).lerp(cFlameOrange, hot * 0.88);
        const alpha = Math.min(1, smokeAge / 0.04) * Math.pow(1 - k, 1.6) * 0.48;
        pushSmoke(p, s.scale * (0.55 + k * 2.7), s.spin * smokeAge, tmpColor, alpha, 1.28);
      }

      // B4. 飞溅高速火药火星
      for (const s of sparkSeeds[idx]) {
        if (igniteAge > s.life) continue;
        const k = igniteAge / s.life;
        const p = igniteOrigin.clone();
        const damp = (1 - Math.exp(-igniteAge * 2.8)) / 2.8;
        p.x += s.vx * damp;
        p.y += s.vy * damp - 2.6 * igniteAge * igniteAge;
        p.z += s.vz * damp;
        const vel = new T.Vector3(s.vx, s.vy - 5.2 * igniteAge, s.vz).multiplyScalar(Math.exp(-igniteAge * 2.8));
        tmpColor.copy(cSparkHot).lerp(cSparkMid, Math.min(1, k * 1.5)).lerp(cSparkCool, Math.max(0, (k - 0.4) / 0.6));
        tmpColor.multiplyScalar(1 - k * 0.88);
        pushSpark(p, vel, s.len * (1 - k * 0.55), tmpColor);
      }
    }

    // C. 齐射结束至合舱前的管口袅袅余烟（salvo 15.0s–20.2s，fire 3.8s–7.4s）
    const smokeWindow =
      clip === 'salvo'
        ? seconds >= 15.0 && seconds <= 20.2
          ? { start: 15.0, end: 20.2 }
          : null
        : clip === 'fire'
          ? seconds >= 3.8 && seconds <= 7.4
            ? { start: 3.8, end: 7.4 }
            : null
          : null;

    if (smokeWindow) {
      const fadeIn = Math.min(1, (seconds - smokeWindow.start) / 0.5);
      const fadeOut = Math.min(1, (smokeWindow.end - seconds) / 0.6);
      const envFade = Math.min(fadeIn, fadeOut);
      for (const r of residualSeeds) {
        const podObj = rig.pods[r.pod];
        const msl = podObj.missiles[r.slot];
        podObj.pod.updateMatrixWorld(true);
        muzzlePos.copy(msl.muzzleLocal).applyMatrix4(podObj.pod.matrixWorld);
        const age = ((seconds - smokeWindow.start + r.phase) % 1.6);
        const k = age / 1.6;
        const p = muzzlePos.clone();
        p.x += r.vx * age;
        p.y += r.vy * age;
        p.z += r.vz * age;
        const alpha = Math.sin(k * Math.PI) * 0.16 * envFade;
        pushSmoke(p, r.scale * (0.95 + k * 2.2), r.spin * age, cMidSmoke, alpha, 1.32);
      }
    }

    flashLight.intensity = maxFlash;
    if (maxFlash > 0) flashLight.position.copy(flashPos);

    for (let i = smokeIdx; i < MAX_SMOKE; i++) {
      smokeMesh.setMatrixAt(i, zeroMat);
      smokeAlphas[i] = 0;
    }
    for (let i = sparkIdx; i < MAX_SPARKS; i++) {
      sparkMesh.setMatrixAt(i, zeroMat);
    }

    smokeMesh.instanceMatrix.needsUpdate = true;
    if (smokeIdx > 0 && smokeMesh.instanceColor) smokeMesh.instanceColor.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    sparkMesh.instanceMatrix.needsUpdate = true;
    if (sparkIdx > 0 && sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
  }

  return { root, flashLight, update, reset };
}
