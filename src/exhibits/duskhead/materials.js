import * as T from 'three';
import { getRoadFactor } from './specs.js';
import { createRng } from './geometry.js';

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function finalizeTexture(canvas, { repeatX = 1, repeatY = 1, srgb = true, clamp = false } = {}) {
  const tex = new T.CanvasTexture(canvas);
  tex.wrapS = clamp ? T.ClampToEdgeWrapping : T.RepeatWrapping;
  tex.wrapT = clamp ? T.ClampToEdgeWrapping : T.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function paintDryBrushStrokes(ctx, w, h, rng, { count, colors, minW, maxW, minH, maxH, alpha = 0.22, angleSpread = 0.25, baseAngle = 0 }) {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const bw = minW + rng() * (maxW - minW);
    const bh = minH + rng() * (maxH - minH);
    const ang = baseAngle + (rng() - 0.5) * angleSpread;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
    ctx.globalAlpha = alpha * (0.55 + rng() * 0.75);
    ctx.beginPath();
    ctx.roundRect(-bw * 0.5, -bh * 0.5, bw, bh, Math.min(bw, bh) * 0.25);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function createPlasterTextures(seed, baseHex, tones, bottomStainHex) {
  const size = 512;
  const rng = createRng(seed);
  const cColor = makeCanvas(size, size);
  const ctx = cColor.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  paintDryBrushStrokes(ctx, size, size, rng, {
    count: 580,
    colors: tones,
    minW: 26,
    maxW: 115,
    minH: 14,
    maxH: 52,
    alpha: 0.26,
    angleSpread: 0.9,
  });

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, 'rgba(18, 34, 38, 0.16)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(1, bottomStainHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  paintDryBrushStrokes(ctx, size, size, rng, {
    count: 260,
    colors: tones,
    minW: 8,
    maxW: 26,
    minH: 22,
    maxH: 85,
    alpha: 0.16,
    angleSpread: 0.25,
  });

  const cBump = makeCanvas(size, size);
  const bctx = cBump.getContext('2d');
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  paintDryBrushStrokes(bctx, size, size, rng, {
    count: 520,
    colors: ['#606060', '#787878', '#909090', '#a8a8a8'],
    minW: 18,
    maxW: 72,
    minH: 12,
    maxH: 40,
    alpha: 0.24,
    angleSpread: 1.2,
  });

  return {
    map: finalizeTexture(cColor, { repeatX: 1.35, repeatY: 1.35, srgb: true }),
    bumpMap: finalizeTexture(cBump, { repeatX: 1.35, repeatY: 1.35, srgb: false }),
  };
}

function createRoofTextures(seed, baseHex, tileTones) {
  const size = 512;
  const rng = createRng(seed);
  const cColor = makeCanvas(size, size);
  const ctx = cColor.getContext('2d');
  const cBump = makeCanvas(size, size);
  const bctx = cBump.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#555555';
  bctx.fillRect(0, 0, size, size);

  const rows = 18;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const cols = 12;
    const colW = size / cols;
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset + (rng() - 0.5) * 4;
      const w = colW - 2 + (rng() - 0.5) * 3;
      const h = rowH + 3 + (rng() - 0.5) * 3;
      ctx.fillStyle = tileTones[Math.floor(rng() * tileTones.length)];
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(7, 16, 22, 0.36)';
      ctx.fillRect(x, y + h - 2.5, w, 2.5);

      const bv = Math.floor(110 + rng() * 80);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x + 1, y + 1, w - 2, h - 3);
    }
  }

  paintDryBrushStrokes(ctx, size, size, rng, {
    count: 420,
    colors: [...tileTones, '#13222b', '#415760'],
    minW: 5,
    maxW: 16,
    minH: 40,
    maxH: 150,
    alpha: 0.24,
    angleSpread: 0.14,
  });

  return {
    map: finalizeTexture(cColor, { repeatX: 1.6, repeatY: 1.6, srgb: true }),
    bumpMap: finalizeTexture(cBump, { repeatX: 1.6, repeatY: 1.6, srgb: false }),
  };
}

function createStoneMasonryTextures(seed, mortarHex, stoneTones, rowCount = 14) {
  const size = 512;
  const rng = createRng(seed);
  const cColor = makeCanvas(size, size);
  const ctx = cColor.getContext('2d');
  const cBump = makeCanvas(size, size);
  const bctx = cBump.getContext('2d');

  ctx.fillStyle = stoneTones[0];
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#686868';
  bctx.fillRect(0, 0, size, size);

  const rowH = size / rowCount;
  for (let r = 0; r < rowCount; r++) {
    const y = r * rowH;
    let x = -((r % 2) * 38);
    while (x < size) {
      const w = 54 + rng() * 76;
      const h = rowH - 2;
      ctx.fillStyle = stoneTones[Math.floor(rng() * stoneTones.length)];
      ctx.beginPath();
      ctx.roundRect(x + 1.5, y + 1.5, w - 3, h - 1.5, 5);
      ctx.fill();

      ctx.strokeStyle = mortarHex;
      ctx.globalAlpha = 0.26;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.globalAlpha = 1;

      const bv = Math.floor(130 + rng() * 65);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.beginPath();
      bctx.roundRect(x + 2, y + 2, w - 4, h - 2, 4);
      bctx.fill();

      x += w;
    }
  }

  paintDryBrushStrokes(ctx, size, size, rng, {
    count: 540,
    colors: [...stoneTones, '#4d6169', '#6e8188'],
    minW: 20,
    maxW: 90,
    minH: 14,
    maxH: 52,
    alpha: 0.28,
    angleSpread: 0.45,
  });

  return {
    map: finalizeTexture(cColor, { repeatX: 1, repeatY: 1, srgb: true }),
    bumpMap: finalizeTexture(cBump, { repeatX: 1, repeatY: 1, srgb: false }),
  };
}

function createTowerStoneTextures(seed) {
  const size = 512;
  const rng = createRng(seed);
  const cColor = makeCanvas(size, size);
  const ctx = cColor.getContext('2d');
  const cBump = makeCanvas(size, size);
  const bctx = cBump.getContext('2d');

  ctx.fillStyle = '#97a7a1';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  const tones = ['#8b9c97', '#a2b0a8', '#7f918e', '#aeb9ae', '#728584'];
  paintDryBrushStrokes(ctx, size, size, rng, {
    count: 720,
    colors: tones,
    minW: 24,
    maxW: 96,
    minH: 18,
    maxH: 72,
    alpha: 0.26,
    angleSpread: 0.85,
  });

  ctx.globalAlpha = 0.12;
  for (let r = 0; r < 18; r++) {
    ctx.fillStyle = '#4a5d60';
    ctx.fillRect(0, (r / 18) * size, size, 2);
  }
  ctx.globalAlpha = 1;

  const grad = ctx.createLinearGradient(0, size * 0.68, 0, size);
  grad.addColorStop(0, 'rgba(38, 56, 54, 0)');
  grad.addColorStop(1, 'rgba(34, 52, 48, 0.45)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, size * 0.68, size, size * 0.32);

  paintDryBrushStrokes(bctx, size, size, rng, {
    count: 420,
    colors: ['#666666', '#888888', '#a8a8a8'],
    minW: 20,
    maxW: 64,
    minH: 14,
    maxH: 52,
    alpha: 0.22,
    angleSpread: 0.9,
  });

  return {
    map: finalizeTexture(cColor, { repeatX: 1, repeatY: 1, srgb: true }),
    bumpMap: finalizeTexture(cBump, { repeatX: 1, repeatY: 1, srgb: false }),
  };
}

function createWoodTextures(seed, baseHex, grainTones) {
  const size = 256;
  const rng = createRng(seed);
  const cColor = makeCanvas(size, size);
  const ctx = cColor.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  paintDryBrushStrokes(ctx, size, size, rng, {
    count: 280,
    colors: grainTones,
    minW: 4,
    maxW: 12,
    minH: 48,
    maxH: 180,
    alpha: 0.34,
    angleSpread: 0.08,
  });

  ctx.fillStyle = 'rgba(5, 14, 18, 0.38)';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(i * (size / 6), 0, 2, size);
  }

  return finalizeTexture(cColor, { repeatX: 1.5, repeatY: 1.5, srgb: true });
}

function createTerrainDetailTexture() {
  const size = 1024;
  const rng = createRng(51923);
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#dadede';
  ctx.fillRect(0, 0, size, size);

  paintDryBrushStrokes(ctx, size, size, rng, {
    count: 2800,
    colors: ['#c0cbc5', '#d2dad5', '#e4e9e4', '#b4c2bc', '#edf0ea'],
    minW: 16,
    maxW: 68,
    minH: 6,
    maxH: 22,
    alpha: 0.32,
    angleSpread: 0.78,
  });

  const xMin = -130, xMax = 130;
  const zMin = -190, zMax = 70;
  ctx.save();
  for (let i = 0; i < 3200; i++) {
    const u = rng();
    const v = rng();
    const wx = xMin + u * (xMax - xMin);
    const wz = zMin + v * (zMax - zMin);
    const rf = getRoadFactor(wx, wz);
    if (rf > 0.2) {
      const px = u * size;
      const py = (1 - v) * size;
      ctx.fillStyle = rng() > 0.42 ? 'rgba(255, 246, 224, 0.3)' : 'rgba(95, 93, 81, 0.26)';
      ctx.fillRect(px - 7, py - 2.5, 14, 5);
    }
  }
  ctx.restore();

  return finalizeTexture(canvas, { repeatX: 1, repeatY: 1, srgb: true, clamp: true });
}

function createLeafCardTexture() {
  const size = 256;
  const rng = createRng(88211);
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  for (let i = 0; i < 34; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = Math.pow(rng(), 0.65) * 82;
    const cx = 128 + Math.cos(ang) * dist;
    const cy = 128 + Math.sin(ang) * dist * 1.05;
    const rx = 18 + rng() * 34;
    const ry = 14 + rng() * 30;
    const shade = Math.floor(185 + rng() * 68);
    ctx.fillStyle = `rgb(${shade - 10}, ${shade + 2}, ${shade - 8})`;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((rng() - 0.5) * 1.6);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (let i = 0; i < 44; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 62 + rng() * 52;
    const cx = 128 + Math.cos(ang) * dist;
    const cy = 128 + Math.sin(ang) * dist;
    ctx.fillStyle = rng() > 0.4 ? '#dce8df' : '#a8bcaE';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 8 + rng() * 14, 6 + rng() * 11, rng() * 3, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(canvas, { clamp: true, srgb: true });
}

function createSmokePuffTexture() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 120);
  grad.addColorStop(0, 'rgba(116, 152, 170, 0.52)');
  grad.addColorStop(0.45, 'rgba(138, 174, 192, 0.28)');
  grad.addColorStop(0.78, 'rgba(165, 200, 218, 0.09)');
  grad.addColorStop(1, 'rgba(185, 218, 235, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return finalizeTexture(canvas, { clamp: true, srgb: true });
}

/**
 * 水平柔拉伸 3D 山腰/山谷流云雾带贴图（四周严格椭圆零透明羽化，100% 杜绝矩形边框可见！）
 */
function createMistRibbonTexture() {
  const w = 512, h = 256;
  const rng = createRng(66192);
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // 仅在安全中心椭圆区绘制柔和雾团，留足边缘安全边距
  for (let i = 0; i < 20; i++) {
    const cx = w * (0.28 + rng() * 0.44);
    const cy = h * (0.34 + rng() * 0.32);
    const rx = 55 + rng() * 82;
    const ry = 24 + rng() * 38;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
    grad.addColorStop(0, 'rgba(216, 242, 253, 0.24)');
    grad.addColorStop(0.5, 'rgba(202, 234, 248, 0.10)');
    grad.addColorStop(1, 'rgba(192, 228, 245, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 严格像素级椭圆羽化遮罩：距中心 > 78% 强制归零，彻底杜绝任何平面边界线
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    const ny = (y / (h - 1)) * 2 - 1;
    for (let x = 0; x < w; x++) {
      const nx = (x / (w - 1)) * 2 - 1;
      const r = Math.hypot(nx, ny);
      const mask = r >= 0.88 ? 0 : Math.pow(Math.max(0, 1 - r / 0.88), 1.8);
      const idx = (y * w + x) * 4 + 3;
      d[idx] = Math.round(d[idx] * mask);
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, { clamp: true, srgb: true });
}

function createDoorLightPoolTexture() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 6, 128, 128, 122);
  grad.addColorStop(0, 'rgba(255, 178, 72, 0.62)');
  grad.addColorStop(0.4, 'rgba(242, 142, 48, 0.30)');
  grad.addColorStop(0.75, 'rgba(220, 120, 40, 0.08)');
  grad.addColorStop(1, 'rgba(220, 120, 40, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return finalizeTexture(canvas, { clamp: true, srgb: true });
}

function createFlagTexture() {
  const w = 512, h = 128;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#7eb0c4';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#48768b';
  ctx.fillRect(0, 0, w, 18);
  ctx.fillRect(0, h - 18, w, 18);
  ctx.fillStyle = '#cce6f1';
  ctx.fillRect(0, 38, w, 52);

  ctx.strokeStyle = '#2d5568';
  ctx.lineWidth = 10;
  for (const ox of [32, 68]) {
    ctx.beginPath();
    ctx.moveTo(ox, 26);
    ctx.lineTo(ox + 26, h * 0.5);
    ctx.lineTo(ox, h - 26);
    ctx.stroke();
  }
  return finalizeTexture(canvas, { clamp: true, srgb: true });
}

/**
 * 海岸空气透视、冷青暗部倾向、柔和植被法线及 GPU 风吹草浪着色增强
 */
export function applyCoastalAtmosphere(
  material,
  {
    fogBoost = 1.0,
    maxFog = 0.68,
    shadowTint = 0.24,
    softFoliageNormal = false,
    windSway = 0.0,
    grassTipGradient = false,
    sharedTimeUniform = null,
  } = {},
) {
  const prevCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile?.(shader, renderer);
    shader.uniforms.uCoastFogColor = { value: new T.Color('#bce8fb') };
    shader.uniforms.uValleyMistColor = { value: new T.Color('#abd9ea') };
    shader.uniforms.uShadowTintColor = { value: new T.Color('#1d444d') };
    shader.uniforms.uCoastFogBoost = { value: fogBoost };
    shader.uniforms.uMaxFog = { value: maxFog };
    shader.uniforms.uShadowTint = { value: shadowTint };
    shader.uniforms.uWindTime = sharedTimeUniform || { value: 0 };
    shader.uniforms.uWindSway = { value: windSway };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vDuskWorldPos;
        varying float vBladeHeight;
        varying float vWindWave;
        uniform float uWindTime;
        uniform float uWindSway;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBladeHeight = uv.y;
        vWindWave = 0.0;
        if (uWindSway > 0.001) {
          vec4 instWorld = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          #ifdef USE_INSTANCING
            instWorld = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          #endif
          // 沿海风斜向滚过山坡的大尺度风浪（参照 Ghibli / Ghost of Tsushima 草浪算法）
          float phase = instWorld.x * 0.22 + instWorld.z * 0.16 - uWindTime * 2.05;
          float primaryWave = sin(phase) * 0.65 + sin(phase * 2.15 + 1.4) * 0.35;
          float gust = sin(instWorld.x * 0.07 - instWorld.z * 0.09 - uWindTime * 0.85) * 0.5 + 0.5;
          float bend = uv.y * uv.y * uWindSway * (0.55 + gust * 0.85);
          transformed.x -= (0.35 + primaryWave * 0.65) * bend;
          transformed.z += primaryWave * 0.35 * bend;
          vWindWave = clamp(primaryWave * 0.5 + 0.5, 0.0, 1.0) * gust;
        }`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 duskWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          duskWp = instanceMatrix * duskWp;
        #endif
        vDuskWorldPos = (modelMatrix * duskWp).xyz;`,
      );

    if (softFoliageNormal) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.25, 0.92, 0.28, 0.0)).xyz);',
      );
    }

    const grassColorSnippet = grassTipGradient
      ? `
        // 草根暗沉贴地融合地形、草尖柔和泛亮并随风波泛起微光
        float rootToTip = mix(0.76, 1.24, smoothstep(0.0, 0.95, vBladeHeight));
        gl_FragColor.rgb *= rootToTip;
        gl_FragColor.rgb += vec3(0.035, 0.06, 0.03) * vWindWave * vBladeHeight;
      `
      : '';

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vDuskWorldPos;
        varying float vBladeHeight;
        varying float vWindWave;
        uniform vec3 uCoastFogColor;
        uniform vec3 uValleyMistColor;
        uniform vec3 uShadowTintColor;
        uniform float uCoastFogBoost;
        uniform float uMaxFog;
        uniform float uShadowTint;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
        ${grassColorSnippet}
        float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
        float darkWeight = (1.0 - smoothstep(0.04, 0.28, lum)) * uShadowTint;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, max(gl_FragColor.rgb, uShadowTintColor * 0.58), darkWeight);

        // 高空俯视穿过薄海雾层的光程更短（主视角平视 y=5.4m 100% 保持原雾度，等轴测/俯瞰更清透翠绿！）
        float aerialClear = mix(1.0, 0.44, smoothstep(13.0, 28.0, cameraPosition.y));
        float camDist = distance(cameraPosition, vDuskWorldPos);
        float distFactor = 1.0 - exp(-pow(max(0.0, camDist - 38.0) * 0.0044 * uCoastFogBoost * aerialClear, 1.26));
        float heightMist = (1.0 - smoothstep(1.2, 6.8, vDuskWorldPos.y)) * smoothstep(32.0, 74.0, camDist) * 0.21 * uCoastFogBoost * aerialClear;
        float totalFog = clamp(distFactor + heightMist * (1.0 - distFactor), 0.0, uMaxFog);
        vec3 fogTint = mix(uValleyMistColor, uCoastFogColor, smoothstep(65.0, 190.0, camDist));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogTint, totalFog);

        #include <dithering_fragment>
        `,
      );
  };
  material.customProgramCacheKey = () =>
    `duskhead-v2-${fogBoost.toFixed(2)}-${maxFog.toFixed(2)}-${shadowTint.toFixed(2)}-${softFoliageNormal ? 1 : 0}-${windSway.toFixed(2)}-${grassTipGradient ? 1 : 0}`;
  return material;
}

function createPaintedSeaMaterial(sharedTimeUniform) {
  return new T.ShaderMaterial({
    name: '海岸水粉海面',
    uniforms: {
      uNearSea: { value: new T.Color('#5a92a8') },
      uMidSea: { value: new T.Color('#80b9ce') },
      uHorizonSea: { value: new T.Color('#c8eefc') },
      uSheen: { value: new T.Color('#eafaff') },
      uTime: sharedTimeUniform,
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      uniform vec3 uNearSea, uMidSea, uHorizonSea, uSheen;
      uniform float uTime;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }

      void main() {
        float dist = distance(cameraPosition, vWorldPos);
        float drift = uTime * 0.14;
        float wave = noise(vec2(vWorldPos.x * 0.032 - drift, vWorldPos.z * 0.17 + drift * 0.4));
        float fineWave = noise(vec2(vWorldPos.x * 0.085 + 3.1 + drift * 0.8, vWorldPos.z * 0.40));

        vec3 col = mix(uNearSea, uMidSea, smoothstep(55.0, 185.0, dist));
        col = mix(col, uHorizonSea, smoothstep(140.0, 440.0, dist));
        float band = smoothstep(0.52, 0.85, wave * 0.65 + fineWave * 0.35) * (1.0 - smoothstep(180.0, 460.0, dist));
        col = mix(col, uSheen, band * 0.3);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createDuskheadMaterials() {
  const sharedTimeUniform = { value: 0 };

  const plasterCoolTex = createPlasterTextures(
    1011,
    '#617a78',
    ['#526a6a', '#708682', '#7e9088', '#486062'],
    'rgba(18, 38, 40, 0.34)',
  );
  const plasterWarmTex = createPlasterTextures(
    1022,
    '#948973',
    ['#867d69', '#a5987f', '#757063', '#b3a589'],
    'rgba(28, 40, 38, 0.24)',
  );
  const roofDarkTex = createRoofTextures(2033, '#263e4a', ['#1f3440', '#2d4754', '#344f5b', '#1b2f3a', '#3d5762']);
  const roofMidTex = createRoofTextures(2044, '#364e5a', ['#2e4450', '#3f5763', '#49616d', '#283d48']);
  const towerSpireTex = createRoofTextures(2055, '#64626d', ['#595863', '#6e6c76', '#78757d', '#504f5b']);
  const chimneyStoneTex = createStoneMasonryTextures(3066, '#30434c', ['#5d7279', '#6c8289', '#51676f', '#778b90', '#4a5f67'], 14);
  const towerStoneTex = createTowerStoneTextures(3077);
  const timberDarkMap = createWoodTextures(4088, '#23373f', ['#1a2b33', '#2d4249', '#364d54', '#16252c']);
  const timberWarmMap = createWoodTextures(4099, '#574f43', ['#474036', '#675d4f', '#756a5a', '#3e3931']);
  const timberWallDarkMap = createWoodTextures(4111, '#2b444c', ['#223840', '#354f57', '#3f5a61', '#1c3138']);
  const terrainDetailMap = createTerrainDetailTexture();
  const leafCardMap = createLeafCardTexture();
  const smokePuffMap = createSmokePuffTexture();
  const mistRibbonMap = createMistRibbonTexture();
  const doorLightPoolMap = createDoorLightPoolTexture();
  const flagMap = createFlagTexture();

  const mats = {
    terrain: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '山坡草地与弯曲土路',
        map: terrainDetailMap,
        vertexColors: true,
        roughness: 0.94,
        metalness: 0.0,
      }),
      { fogBoost: 0.95, maxFog: 0.65, shadowTint: 0.22 },
    ),
    mountainNear: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '近层海岸棱脊山体',
        vertexColors: true,
        roughness: 0.95,
        metalness: 0.0,
      }),
      { fogBoost: 1.05, maxFog: 0.62, shadowTint: 0.14 },
    ),
    mountainMid: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '中层左上雾缠峻峰群山',
        vertexColors: true,
        roughness: 0.96,
        metalness: 0.0,
      }),
      { fogBoost: 1.32, maxFog: 0.80, shadowTint: 0.08 },
    ),
    distantLand: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '远层环湾雾山脊',
        vertexColors: true,
        roughness: 0.97,
        metalness: 0.0,
      }),
      { fogBoost: 1.65, maxFog: 0.90, shadowTint: 0.05 },
    ),
    headland: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '远景主海岸半岛',
        color: '#638f9b',
        roughness: 0.95,
        metalness: 0.0,
      }),
      { fogBoost: 1.02, maxFog: 0.72, shadowTint: 0.05 },
    ),
    headlandFar: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '远海淡雾岛岬群',
        color: '#7da8b6',
        roughness: 0.96,
        metalness: 0.0,
      }),
      { fogBoost: 1.25, maxFog: 0.84, shadowTint: 0.04 },
    ),
    sea: createPaintedSeaMaterial(sharedTimeUniform),
    rock: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '悬崖深灰岩块',
        map: chimneyStoneTex.map,
        bumpMap: chimneyStoneTex.bumpMap,
        bumpScale: 0.12,
        color: '#738487',
        roughness: 0.92,
        metalness: 0.0,
      }),
      { fogBoost: 0.85, maxFog: 0.55, shadowTint: 0.2 },
    ),
    rockLight: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '瞭望塔浅岩礁',
        map: towerStoneTex.map,
        bumpMap: towerStoneTex.bumpMap,
        bumpScale: 0.1,
        color: '#93a5a2',
        roughness: 0.9,
        metalness: 0.0,
      }),
      { fogBoost: 0.85, maxFog: 0.48, shadowTint: 0.15 },
    ),
    plasterCool: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '风化冷灰泥基墙',
        map: plasterCoolTex.map,
        bumpMap: plasterCoolTex.bumpMap,
        bumpScale: 0.07,
        roughness: 0.92,
        metalness: 0.0,
      }),
      { fogBoost: 0.78, maxFog: 0.42, shadowTint: 0.25 },
    ),
    plasterWarm: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '风化暖赭半木灰泥墙',
        map: plasterWarmTex.map,
        bumpMap: plasterWarmTex.bumpMap,
        bumpScale: 0.07,
        roughness: 0.9,
        metalness: 0.0,
      }),
      { fogBoost: 0.82, maxFog: 0.44, shadowTint: 0.18 },
    ),
    roofDark: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '酒馆深石板瓦顶',
        map: roofDarkTex.map,
        bumpMap: roofDarkTex.bumpMap,
        bumpScale: 0.13,
        roughness: 0.88,
        metalness: 0.02,
      }),
      { fogBoost: 0.75, maxFog: 0.4, shadowTint: 0.24 },
    ),
    roofMid: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '廊桥与后屋瓦顶',
        map: roofMidTex.map,
        bumpMap: roofMidTex.bumpMap,
        bumpScale: 0.11,
        roughness: 0.88,
        metalness: 0.02,
      }),
      { fogBoost: 0.82, maxFog: 0.42, shadowTint: 0.18 },
    ),
    towerSpire: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '瞭望塔紫灰尖锥瓦顶',
        map: towerSpireTex.map,
        bumpMap: towerSpireTex.bumpMap,
        bumpScale: 0.1,
        roughness: 0.86,
        metalness: 0.02,
      }),
      { fogBoost: 0.72, maxFog: 0.36, shadowTint: 0.16 },
    ),
    timberDark: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '深橡木构架梁柱',
        map: timberDarkMap,
        roughness: 0.9,
        metalness: 0.0,
      }),
      { fogBoost: 0.78, maxFog: 0.4, shadowTint: 0.24 },
    ),
    timberWarm: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '向阳旧橡木构架',
        map: timberWarmMap,
        roughness: 0.88,
        metalness: 0.0,
      }),
      { fogBoost: 0.78, maxFog: 0.4, shadowTint: 0.18 },
    ),
    timberWallDark: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '深木板山墙',
        map: timberWallDarkMap,
        roughness: 0.92,
        metalness: 0.0,
      }),
      { fogBoost: 0.78, maxFog: 0.4, shadowTint: 0.24 },
    ),
    hoardingWood: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '瞭望塔挑廊护墙木板',
        map: timberWarmMap,
        color: '#808b8c',
        roughness: 0.88,
        metalness: 0.0,
      }),
      { fogBoost: 0.78, maxFog: 0.4, shadowTint: 0.16 },
    ),
    chimneyStone: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '块石烟囱砌体',
        map: chimneyStoneTex.map,
        bumpMap: chimneyStoneTex.bumpMap,
        bumpScale: 0.11,
        roughness: 0.91,
        metalness: 0.0,
      }),
      { fogBoost: 0.78, maxFog: 0.42, shadowTint: 0.2 },
    ),
    towerStone: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '瞭望塔淡灰石灰石墙',
        map: towerStoneTex.map,
        bumpMap: towerStoneTex.bumpMap,
        bumpScale: 0.07,
        color: '#dde4d8',
        emissive: new T.Color('#394745'),
        emissiveIntensity: 0.24,
        roughness: 0.88,
        metalness: 0.0,
      }),
      { fogBoost: 0.65, maxFog: 0.34, shadowTint: 0.1 },
    ),
    darkInterior: new T.MeshStandardMaterial({
      name: '暗凹洞口内腔',
      color: '#0c181d',
      roughness: 0.98,
      metalness: 0.0,
    }),
    hearthCore: new T.MeshStandardMaterial({
      name: '酒馆炉火核心暖光',
      color: '#ffba48',
      emissive: new T.Color('#ef7b18'),
      emissiveIntensity: 1.58,
      roughness: 0.55,
      metalness: 0.0,
    }),
    hearthGlow: new T.MeshStandardMaterial({
      name: '酒馆门口暖橙反光壁',
      color: '#e88b2a',
      emissive: new T.Color('#cf5f10'),
      emissiveIntensity: 1.15,
      roughness: 0.72,
      metalness: 0.0,
      side: T.DoubleSide,
    }),
    windowGlow: new T.MeshStandardMaterial({
      name: '酒馆暖琥珀窗光',
      color: '#f29b36',
      emissive: new T.Color('#e06e14'),
      emissiveIntensity: 1.48,
      roughness: 0.45,
      metalness: 0.0,
    }),
    doorLightPool: new T.MeshBasicMaterial({
      name: '门口地面暖橙溢光',
      map: doorLightPoolMap,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      opacity: 0.72,
    }),
    flag: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '瞭望塔蓝白燕尾旗',
        map: flagMap,
        roughness: 0.85,
        metalness: 0.0,
        side: T.DoubleSide,
      }),
      { fogBoost: 0.65, maxFog: 0.34, shadowTint: 0.1 },
    ),
    shrubWood: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '海岸灌木深棕枝干',
        color: '#2e2923',
        roughness: 0.95,
        metalness: 0.0,
      }),
      { fogBoost: 0.82, maxFog: 0.42, shadowTint: 0.2 },
    ),
    bushCore: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '厚涂灌木暗核',
        color: '#1b3a2c',
        emissive: new T.Color('#0c1f17'),
        emissiveIntensity: 0.32,
        roughness: 0.96,
        metalness: 0.0,
      }),
      { fogBoost: 0.85, maxFog: 0.45, shadowTint: 0.2 },
    ),
    bushLeaf: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '手绘笔触叶簇',
        map: leafCardMap,
        alphaTest: 0.28,
        emissive: new T.Color('#142c22'),
        emissiveIntensity: 0.28,
        side: T.DoubleSide,
        roughness: 0.94,
        metalness: 0.0,
      }),
      { fogBoost: 0.82, maxFog: 0.42, shadowTint: 0.14, softFoliageNormal: true, windSway: 0.055, sharedTimeUniform },
    ),
    grassBlade: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: 'GPU 风吹草海草叶',
        color: '#ffffff',
        side: T.DoubleSide,
        roughness: 0.92,
        metalness: 0.0,
      }),
      {
        fogBoost: 0.85,
        maxFog: 0.46,
        shadowTint: 0.18,
        softFoliageNormal: true,
        windSway: 0.16,
        grassTipGradient: true,
        sharedTimeUniform,
      },
    ),
    coastalReed: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '海岸细茎野草苇草',
        color: '#ffffff',
        side: T.DoubleSide,
        roughness: 0.9,
        metalness: 0.0,
      }),
      {
        fogBoost: 0.82,
        maxFog: 0.44,
        shadowTint: 0.16,
        softFoliageNormal: true,
        windSway: 0.28,
        grassTipGradient: true,
        sharedTimeUniform,
      },
    ),
    birdBody: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '海岸银鸥躯干羽色',
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.8,
        metalness: 0.0,
      }),
      { fogBoost: 0.46, maxFog: 0.36, shadowTint: 0.16 },
    ),
    birdWing: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '海岸银鸥渐变翼羽',
        color: '#ffffff',
        vertexColors: true,
        side: T.DoubleSide,
        roughness: 0.82,
        metalness: 0.0,
      }),
      { fogBoost: 0.46, maxFog: 0.36, shadowTint: 0.18 },
    ),
    birdBeak: applyCoastalAtmosphere(
      new T.MeshStandardMaterial({
        name: '海岸银鸥喙部',
        color: '#cfa04c',
        roughness: 0.62,
        metalness: 0.0,
      }),
      { fogBoost: 0.42, maxFog: 0.32, shadowTint: 0.1 },
    ),
    birdInk: new T.MeshBasicMaterial({
      name: '远空海鸟剪影',
      color: '#486875',
      side: T.DoubleSide,
    }),
    smokePuff: new T.MeshBasicMaterial({
      name: '烟囱柔和炊烟',
      map: smokePuffMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.68,
      side: T.DoubleSide,
    }),
    mistRibbon: new T.MeshBasicMaterial({
      name: '山腰与山谷流动海雾',
      map: mistRibbonMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.44,
      side: T.DoubleSide,
    }),
  };

  function setTime(seconds) {
    sharedTimeUniform.value = seconds;
  }

  function dispose() {
    const textures = new Set();
    for (const mat of Object.values(mats)) {
      for (const key of ['map', 'bumpMap', 'roughnessMap', 'alphaMap']) {
        if (mat[key]) textures.add(mat[key]);
      }
      mat.dispose();
    }
    for (const tex of textures) tex.dispose();
  }

  return { mats, setTime, dispose };
}
