import * as T from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. 地面战术目标部署点定位投影环（青柠细环 + 方位十字 + 锁定收敛动画）
function createTargetReticle() {
  const geo = new T.PlaneGeometry(3.4, 3.4);
  geo.rotateX(-Math.PI / 2);
  const mat = new T.ShaderMaterial({
    name: '目标部署区战术投影环',
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uAlpha: { value: 0 },
      uLock: { value: 0 },
      uTime: { value: 0 },
      uColorLime: { value: new T.Color('#dcfb1a') },
      uColorOrange: { value: new T.Color('#ff7a12') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      uniform float uLock;
      uniform float uTime;
      uniform vec3 uColorLime;
      uniform vec3 uColorOrange;
      varying vec2 vUv;

      void main() {
        if (uAlpha <= 0.001) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float ang = atan(p.y, p.x);

        // 外圈精密虚线环（到达锚定时向内收敛并由虚转实）
        float outerR = mix(0.86, 0.74, uLock);
        float outerRing = smoothstep(0.014, 0.003, abs(r - outerR));
        float dash = smoothstep(-0.1, 0.2, sin(ang * 16.0 - uTime * 1.4));
        outerRing *= mix(0.35 + 0.65 * dash, 1.0, uLock);

        // 内圈旋转校准环
        float innerR = mix(0.56, 0.48, uLock);
        float innerRing = smoothstep(0.011, 0.0025, abs(r - innerR));
        float arcMask = smoothstep(-0.2, 0.15, sin(ang * 4.0 + uTime * 2.1));
        innerRing *= mix(0.25 + 0.75 * arcMask, 1.0, uLock);

        // 四个主方位战术刻度线
        float crossX = smoothstep(0.010, 0.002, abs(p.y)) * step(innerR + 0.04, abs(p.x)) * step(abs(p.x), outerR + 0.08);
        float crossY = smoothstep(0.010, 0.002, abs(p.x)) * step(innerR + 0.04, abs(p.y)) * step(abs(p.y), outerR + 0.08);
        float ticks = max(crossX, crossY);

        // 中心微柔定位光斑
        float core = exp(-r * r * 14.0) * (0.18 + 0.22 * uLock);

        float mask = clamp(outerRing * 0.95 + innerRing * 0.75 + ticks * 0.9 + core, 0.0, 1.35);
        vec3 col = mix(uColorLime, mix(uColorLime, uColorOrange, 0.35), uLock * 0.45 * (0.5 + 0.5 * sin(uTime * 14.0)));
        gl_FragColor = vec4(col * mask * uAlpha * 1.35, mask * uAlpha);
      }
    `,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = '目标部署定位环';
  mesh.visible = false;
  mesh.renderOrder = 4;
  return mesh;
}

// 2. 蓄能向心收缩磁场环（爆发前将电磁能量向机体核心收束的可视化力场）
function createChargeFieldRings() {
  const geo = new T.PlaneGeometry(7.2, 7.2);
  geo.rotateX(-Math.PI / 2);
  const mat = new T.ShaderMaterial({
    name: '电容蓄能向心磁场环',
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uCharge: { value: 0 },
      uPinch: { value: 0 },
      uTime: { value: 0 },
      uColorLime: { value: new T.Color('#dcfb1a') },
      uColorOrange: { value: new T.Color('#ff7a12') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uCharge;
      uniform float uPinch;
      uniform float uTime;
      uniform vec3 uColorLime;
      uniform vec3 uColorOrange;
      varying vec2 vUv;

      void main() {
        if (uCharge <= 0.005) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float ang = atan(p.y, p.x);

        // 3 道连续向心收缩的细锐电磁力环
        float rings = 0.0;
        for (int i = 0; i < 3; i++) {
          float phase = fract(1.0 - uTime * (0.85 + uCharge * 1.15) + float(i) * 0.333);
          float rr = mix(0.16, 0.94, phase) * (1.0 - uPinch * 0.42);
          float w = 0.012 + (1.0 - phase) * 0.010;
          float band = exp(-pow((r - rr) / w, 2.0));
          float fade = smoothstep(0.95, 0.72, phase) * smoothstep(0.0, 0.14, phase);
          float ripple = 0.75 + 0.25 * sin(ang * 12.0 + uTime * 9.0 + float(i) * 2.1);
          rings += band * fade * ripple;
        }

        // 机体正下方逐渐积聚的高压地光池
        float corePool = exp(-r * r * (6.5 + uPinch * 14.0)) * (0.35 + uCharge * 0.65 + uPinch * 1.1);
        vec3 col = mix(uColorLime, uColorOrange, smoothstep(0.55, 1.0, uCharge) * 0.38);
        col = mix(col, vec3(0.96, 1.0, 0.84), uPinch * 0.65);

        float alpha = clamp((rings * 0.95 + corePool * 0.65) * uCharge, 0.0, 1.0);
        gl_FragColor = vec4(col * (rings * 1.85 + corePool * 1.1) * uCharge, alpha);
      }
    `,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = '蓄能向心磁场环';
  mesh.visible = false;
  mesh.renderOrder = 5;
  return mesh;
}

// 3. 三维菲涅尔六边形干涉电磁球壳（带高速扩张 + 地面交线电离高亮，实时映入光滑地面倒影！）
function createEmpDome() {
  const geo = new T.SphereGeometry(1.0, 64, 36, 0, Math.PI * 2, 0, Math.PI * 0.515);
  const mat = new T.ShaderMaterial({
    name: 'EMP三维菲涅尔电磁球壳',
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uProgress: { value: 0 },
      uIntensity: { value: 0 },
      uTime: { value: 0 },
      uColorCore: { value: new T.Color('#f7ffdc') },
      uColorLime: { value: new T.Color('#dcfb1a') },
      uColorOrange: { value: new T.Color('#ff7a12') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform float uIntensity;
      uniform float uTime;
      uniform vec3 uColorCore;
      uniform vec3 uColorLime;
      uniform vec3 uColorOrange;
      varying vec3 vLocalPos;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;

      // 程序化六边形电磁晶格距离场
      float hexGrid(vec2 uv) {
        vec2 r = vec2(1.0, 1.7320508);
        vec2 h = r * 0.5;
        vec2 a = mod(uv, r) - h;
        vec2 b = mod(uv - h, r) - h;
        vec2 gv = dot(a, a) < dot(b, b) ? a : b;
        float d = max(abs(gv.x), dot(abs(gv), normalize(r)));
        return smoothstep(0.42, 0.49, d);
      }

      void main() {
        if (uIntensity <= 0.002) discard;
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(vViewDirW);
        float ndotv = abs(dot(N, V));

        // 锐利菲涅尔边缘壳光（中心保持通透，边缘形成强烈电磁力场壳体）
        float fresnel = pow(1.0 - ndotv, 2.5);
        float rimSharp = pow(1.0 - ndotv, 6.0);

        // 球面经纬坐标生成六边形电磁网格与高频干涉扫描波
        float phi = atan(vLocalPos.z, vLocalPos.x);
        float theta = acos(clamp(vLocalPos.y, -1.0, 1.0));
        vec2 gridUv = vec2(phi * 4.5, theta * 6.5 - uProgress * 4.0);
        float hex = hexGrid(gridUv);
        float scan = 0.5 + 0.5 * sin(vLocalPos.y * 42.0 - uTime * 28.0);

        // 球壳切过地面 y = 0 的锋利接地电离环
        float groundRim = exp(-pow(vLocalPos.y / 0.075, 2.0));

        float energy = (fresnel * (0.65 + hex * 0.95 + scan * 0.25) + rimSharp * 1.4 + groundRim * 1.85) * uIntensity;
        vec3 col = mix(uColorLime, uColorCore, clamp(rimSharp * 0.8 + groundRim * 0.65, 0.0, 1.0));
        col = mix(col, uColorOrange, smoothstep(0.35, 0.95, uProgress) * (1.0 - groundRim) * 0.42);

        float alpha = clamp(energy * 0.62, 0.0, 1.0);
        gl_FragColor = vec4(col * energy * 1.35, alpha);
      }
    `,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'EMP三维电磁球壳';
  mesh.visible = false;
  mesh.renderOrder = 6;
  return mesh;
}

// 4. 贴地主冲击波与次级谐波扫掠环（带有径向高频电离丝纹，映射进光滑摄影棚地面倒影）
function createGroundShockwave() {
  const geo = new T.PlaneGeometry(22, 22);
  geo.rotateX(-Math.PI / 2);
  const mat = new T.ShaderMaterial({
    name: 'EMP地面电离冲击波环',
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uRadius1: { value: 0 },
      uStrength1: { value: 0 },
      uRadius2: { value: 0 },
      uStrength2: { value: 0 },
      uTime: { value: 0 },
      uColorCore: { value: new T.Color('#fbffe4') },
      uColorLime: { value: new T.Color('#dcfb1a') },
      uColorOrange: { value: new T.Color('#ff7a12') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vWorldOffset;
      void main() {
        vWorldOffset = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uRadius1;
      uniform float uStrength1;
      uniform float uRadius2;
      uniform float uStrength2;
      uniform float uTime;
      uniform vec3 uColorCore;
      uniform vec3 uColorLime;
      uniform vec3 uColorOrange;
      varying vec2 vWorldOffset;

      void main() {
        if (uStrength1 <= 0.002 && uStrength2 <= 0.002) discard;
        float r = length(vWorldOffset);
        float ang = atan(vWorldOffset.y, vWorldOffset.x);

        // 径向精细电离丝状纹理
        float filaments = 0.72
          + 0.18 * sin(ang * 36.0 + r * 3.8 - uTime * 16.0)
          + 0.10 * sin(ang * 72.0 - r * 7.5 + uTime * 22.0);

        // 主电离扫掠波前（锋利紧凑，清晰展现径向电离丝纹而不把地面洗白）
        float d1 = r - uRadius1;
        float front1 = exp(-pow(d1 / (d1 > 0.0 ? 0.10 : 0.26), 2.0)) * uStrength1;
        float razor1 = exp(-pow(d1 / 0.042, 2.0)) * uStrength1;

        // 次级警示橙/青柠谐波细环
        float d2 = r - uRadius2;
        float front2 = exp(-pow(d2 / (d2 > 0.0 ? 0.09 : 0.20), 2.0)) * uStrength2;

        // 远景自然衰减，避免触及平面方边界
        float edgeFade = 1.0 - smoothstep(8.2, 10.6, r);

        vec3 col1 = mix(uColorLime, uColorCore, clamp(razor1 * 1.1, 0.0, 1.0)) * (front1 * 0.95 + razor1 * 1.35) * filaments;
        vec3 col2 = mix(uColorOrange, uColorLime, 0.32) * front2 * 1.15 * filaments;
        vec3 finalCol = (col1 + col2) * edgeFade;
        float alpha = clamp((front1 + razor1 + front2) * edgeFade * 0.85, 0.0, 1.0);
        if (alpha <= 0.002) discard;
        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'EMP地面扫掠波环';
  mesh.visible = false;
  mesh.renderOrder = 5;
  return mesh;
}

// 5. 机表瞬态电磁电弧网（10 条确定性程序化折线电弧，在青柠纵轨、膝鼓、充电座与壳体缝隙间跳跃！）
function createSurfaceArcs() {
  const boltCount = 10;
  const segsPerBolt = 11;
  const vertCount = boltCount * segsPerBolt * 2;
  const positions = new Float32Array(vertCount * 3);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));

  const matCore = new T.LineBasicMaterial({
    name: 'EMP机表电弧白芯',
    color: new T.Color('#f7ffdc'),
    transparent: true,
    opacity: 0,
    blending: T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  const group = new T.Group();
  group.name = 'EMP机表瞬态电弧';
  const lines = new T.LineSegments(geo, matCore);
  lines.frustumCulled = false;
  lines.renderOrder = 7;
  group.add(lines);
  group.visible = false;

  // 相对机体的真实硬件节点对（前充电座、古铜散热器、四足膝鼓、青柠三口座、侧壁分缝）
  const anchorPairs = [
    [[0.46, 0.56, 1.08], [0.84, 0.36, 0.84]],
    [[-0.46, 0.56, 1.08], [-0.84, 0.36, 0.84]],
    [[0.72, 0.72, -0.28], [0.84, 0.38, 0.80]],
    [[0.72, 0.72, -0.28], [0.58, 0.38, -1.56]],
    [[-0.72, 0.72, -0.28], [-0.58, 0.38, -1.56]],
    [[0.0, 0.76, 1.24], [0.64, 0.92, 0.68]],
    [[0.0, 0.76, 1.24], [-0.64, 0.92, 0.68]],
    [[0.68, 1.54, 0.70], [0.68, 1.54, -1.00]],
    [[0.0, 1.72, 0.68], [0.68, 1.08, -0.28]],
    [[0.0, 1.38, -1.42], [0.58, 0.42, -1.56]],
  ];

  let lastSeed = -1;
  function update(intensity, time, bodyPos, crouchY, outwardBurst = 0) {
    if (intensity <= 0.02) {
      group.visible = false;
      return;
    }
    group.visible = true;
    matCore.opacity = Math.min(1, intensity);

    const seed = Math.floor(time * 24) + 101;
    if (seed === lastSeed && outwardBurst <= 0.001) return;
    lastSeed = seed;

    const rand = mulberry32(seed);
    const posAttr = geo.getAttribute('position');
    let idx = 0;

    for (let b = 0; b < boltCount; b++) {
      const [a, c] = anchorPairs[b];
      const ax = bodyPos.x + a[0];
      const ay = Math.max(0.06, a[1] + crouchY);
      const az = bodyPos.z + a[2];
      // 爆发瞬间部分电弧向外甩出，增强电磁喷发张力
      const burstScale = 1 + outwardBurst * (0.45 + (b % 3) * 0.35);
      const cx = bodyPos.x + c[0] * burstScale;
      const cy = Math.max(0.06, c[1] + crouchY + outwardBurst * 0.25);
      const cz = bodyPos.z + c[2] * burstScale;

      let prevX = ax;
      let prevY = ay;
      let prevZ = az;

      for (let s = 1; s <= segsPerBolt; s++) {
        const u = s / segsPerBolt;
        const env = Math.sin(u * Math.PI);
        const jitter = (0.045 + intensity * 0.065 + outwardBurst * 0.14) * env;
        const nx = ax + (cx - ax) * u + (rand() - 0.5) * 2 * jitter;
        const ny = Math.max(0.04, ay + (cy - ay) * u + (rand() - 0.5) * 2 * jitter);
        const nz = az + (cz - az) * u + (rand() - 0.5) * 2 * jitter;

        posAttr.setXYZ(idx++, prevX, prevY, prevZ);
        posAttr.setXYZ(idx++, nx, ny, nz);
        prevX = nx;
        prevY = ny;
        prevZ = nz;
      }
    }
    posAttr.needsUpdate = true;
  }

  return { group, update };
}

export function createEmpEffects(scene) {
  const root = new T.Group();
  root.name = 'EMP电磁脉冲特效总成';
  scene.add(root);

  const reticle = createTargetReticle();
  const chargeRings = createChargeFieldRings();
  const dome = createEmpDome();
  const groundWave = createGroundShockwave();
  const arcs = createSurfaceArcs();

  root.add(reticle, chargeRings, dome, groundWave, arcs.group);

  let beautyEnabled = true;

  function setBeautyVisible(enabled) {
    beautyEnabled = enabled;
    root.visible = enabled;
  }

  function reset() {
    reticle.visible = false;
    chargeRings.visible = false;
    dome.visible = false;
    groundWave.visible = false;
    arcs.group.visible = false;
  }

  function update({
    time = 0,
    bodyPos = { x: 0, y: 0, z: 0 },
    targetZ = 1.56,
    reticleAlpha = 0,
    reticleLock = 0,
    chargeLevel = 0,
    pinch = 0,
    empAge = -1,
    arcIntensity = 0,
  } = {}) {
    if (!beautyEnabled) return;

    // 1. 目标点投影定位环
    if (reticleAlpha > 0.002) {
      reticle.visible = true;
      reticle.position.set(0, 0.005, targetZ);
      reticle.material.uniforms.uAlpha.value = reticleAlpha;
      reticle.material.uniforms.uLock.value = reticleLock;
      reticle.material.uniforms.uTime.value = time;
    } else {
      reticle.visible = false;
    }

    // 2. 蓄能向心收缩磁场环
    if (chargeLevel > 0.005) {
      chargeRings.visible = true;
      chargeRings.position.set(bodyPos.x, 0.008, bodyPos.z - 0.08);
      chargeRings.material.uniforms.uCharge.value = chargeLevel;
      chargeRings.material.uniforms.uPinch.value = pinch;
      chargeRings.material.uniforms.uTime.value = time;
    } else {
      chargeRings.visible = false;
    }

    // 3 & 4. EMP 3D 菲涅尔电磁球壳 + 地面电离扫掠波环（释放期 0 <= empAge <= 2.3s）
    if (empAge >= 0 && empAge <= 2.35) {
      const p1 = T.MathUtils.clamp(empAge / 1.75, 0, 1);
      // 爆发初段极速膨胀、后段自然减速（指数缓出模拟真实空气冲击波！）
      const ease1 = 1 - Math.pow(1 - p1, 2.75);
      const radius1 = 0.42 + ease1 * 9.0;
      const strength1 = Math.sin(Math.min(1, p1 * 5.0) * Math.PI * 0.5) * Math.pow(1 - p1, 1.35);

      dome.visible = strength1 > 0.005;
      dome.position.set(bodyPos.x, 0.0, bodyPos.z - 0.06);
      dome.scale.setScalar(radius1);
      dome.material.uniforms.uProgress.value = p1;
      dome.material.uniforms.uIntensity.value = strength1;
      dome.material.uniforms.uTime.value = time;

      // 次级警示橙/青柠谐波波环（滞后 0.28s 追击）
      const p2 = T.MathUtils.clamp((empAge - 0.28) / 1.85, 0, 1);
      const ease2 = 1 - Math.pow(1 - p2, 2.35);
      const radius2 = 0.38 + ease2 * 8.4;
      const strength2 = p2 > 0 ? Math.sin(Math.min(1, p2 * 4.5) * Math.PI * 0.5) * Math.pow(1 - p2, 1.45) * 0.88 : 0;

      groundWave.visible = strength1 > 0.004 || strength2 > 0.004;
      groundWave.position.set(bodyPos.x, 0.009, bodyPos.z - 0.06);
      groundWave.material.uniforms.uRadius1.value = radius1;
      groundWave.material.uniforms.uStrength1.value = strength1;
      groundWave.material.uniforms.uRadius2.value = radius2;
      groundWave.material.uniforms.uStrength2.value = strength2;
      groundWave.material.uniforms.uTime.value = time;
    } else {
      dome.visible = false;
      groundWave.visible = false;
    }

    // 5. 机表瞬态电弧
    const outwardBurst = empAge >= 0 && empAge < 0.55 ? (1 - empAge / 0.55) : 0;
    arcs.update(arcIntensity, time, bodyPos, bodyPos.y, outwardBurst);
  }

  return { root, setBeautyVisible, update, reset };
}
