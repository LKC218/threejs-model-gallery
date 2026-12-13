import * as T from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/**
 * 各向异性 Kuwahara 水粉/油画笔触后处理通道（参考 Maxime Heckel《On Crafting Painterly Shaders》与 cortiz2894/stylized-components）。
 *
 * 原理：
 * 1. 先通过 3×3 Sobel 结构张量（Structure Tensor: Jxx, Jyy, Jxy）求出每像素的局部轮廓主切向角 theta 与各向异性度 A；
 * 2. 将 4 象限椭圆采样核旋转对齐局部轮廓切向（沿轮廓方向拉长、垂直方向收窄），计算 4 个扇区的均值与方差；
 * 3. 取方差最小的扇区均值作为笔触主色，实现“大块面水粉笔触合并 + 建筑屋脊与窗棂锐利不糊”的高级概念画质感！
 */
export class AnisotropicKuwaharaPass extends ShaderPass {
  constructor() {
    super({
      uniforms: {
        tDiffuse: { value: null },
        uResolution: { value: new T.Vector2(1440, 645) },
        uRadius: { value: 2.6 },
        uStrength: { value: 0.58 },
        uSharpness: { value: 8.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform vec2 uResolution;
        uniform float uRadius;
        uniform float uStrength;
        uniform float uSharpness;
        varying vec2 vUv;

        float luma(vec3 c) {
          return dot(c, vec3(0.299, 0.587, 0.114));
        }

        void main() {
          vec4 orig = texture2D(tDiffuse, vUv);
          if (uStrength <= 0.001) {
            gl_FragColor = orig;
            return;
          }

          vec2 texel = 1.0 / max(uResolution, vec2(1.0));

          // 1. 计算局部 3×3 Sobel 梯度与结构张量（Structure Tensor），确定轮廓切向与各向异性
          vec3 cTL = texture2D(tDiffuse, vUv + vec2(-texel.x,  texel.y)).rgb;
          vec3 cTC = texture2D(tDiffuse, vUv + vec2(     0.0,  texel.y)).rgb;
          vec3 cTR = texture2D(tDiffuse, vUv + vec2( texel.x,  texel.y)).rgb;
          vec3 cML = texture2D(tDiffuse, vUv + vec2(-texel.x,      0.0)).rgb;
          vec3 cMR = texture2D(tDiffuse, vUv + vec2( texel.x,      0.0)).rgb;
          vec3 cBL = texture2D(tDiffuse, vUv + vec2(-texel.x, -texel.y)).rgb;
          vec3 cBC = texture2D(tDiffuse, vUv + vec2(     0.0, -texel.y)).rgb;
          vec3 cBR = texture2D(tDiffuse, vUv + vec2( texel.x, -texel.y)).rgb;

          vec3 gx = (-cTL - 2.0 * cML - cBL + cTR + 2.0 * cMR + cBR) * 0.25;
          vec3 gy = (-cTL - 2.0 * cTC - cTR + cBL + 2.0 * cBC + cBR) * 0.25;

          float gxx = dot(gx, gx);
          float gyy = dot(gy, gy);
          float gxy = dot(gx, gy);

          float lambdaDiff = sqrt(max(0.0, (gxx - gyy) * (gxx - gyy) + 4.0 * gxy * gxy));
          float lambda1 = 0.5 * (gxx + gyy + lambdaDiff);
          float lambda2 = 0.5 * (gxx + gyy - lambdaDiff);
          float anisotropy = (lambda1 + lambda2 > 1e-5) ? (lambda1 - lambda2) / (lambda1 + lambda2) : 0.0;
          float angle = 0.5 * atan(2.0 * gxy, gxx - gyy) + 1.5707963;

          float cosA = cos(angle);
          float sinA = sin(angle);
          // 沿轮廓方向拉长笔触、垂直方向收紧（保证细窗框、旗杆与木构棱线锐利清晰）
          float stretchX = 1.0 + anisotropy * 0.85;
          float stretchY = 1.0 / (1.0 + anisotropy * 0.65);

          // 2. 四象限各向异性 Kuwahara 采样（4×4 高效扇区步进，兼顾流畅帧率与厚涂水粉笔触）
          vec3 mean[4];
          vec3 sqSum[4];
          float count[4];
          for (int k = 0; k < 4; k++) {
            mean[k] = vec3(0.0);
            sqSum[k] = vec3(0.0);
            count[k] = 0.0;
          }

          float stepScale = uRadius / 2.0;
          for (int sy = -2; sy <= 2; sy++) {
            for (int sx = -2; sx <= 2; sx++) {
              vec2 local = vec2(float(sx), float(sy)) * stepScale;
              vec2 scaled = vec2(local.x * stretchX, local.y * stretchY);
              vec2 rotated = vec2(
                scaled.x * cosA - scaled.y * sinA,
                scaled.x * sinA + scaled.y * cosA
              );
              vec3 sampleCol = texture2D(tDiffuse, vUv + rotated * texel).rgb;

              if (sx <= 0 && sy <= 0) { mean[0] += sampleCol; sqSum[0] += sampleCol * sampleCol; count[0] += 1.0; }
              if (sx >= 0 && sy <= 0) { mean[1] += sampleCol; sqSum[1] += sampleCol * sampleCol; count[1] += 1.0; }
              if (sx <= 0 && sy >= 0) { mean[2] += sampleCol; sqSum[2] += sampleCol * sampleCol; count[2] += 1.0; }
              if (sx >= 0 && sy >= 0) { mean[3] += sampleCol; sqSum[3] += sampleCol * sampleCol; count[3] += 1.0; }
            }
          }

          // 3. 软权重多项式混合（Polynomial Weighted Kuwahara，彻底消除传统硬切换噪点！）
          vec3 painted = vec3(0.0);
          float totalW = 0.0;
          for (int k = 0; k < 4; k++) {
            vec3 m = mean[k] / max(count[k], 1.0);
            vec3 v = max(vec3(0.0), sqSum[k] / max(count[k], 1.0) - m * m);
            float sigma2 = v.r + v.g + v.b;
            float w = 1.0 / (1.0 + pow(sigma2 * 450.0, uSharpness * 0.5));
            painted += m * w;
            totalW += w;
          }
          painted /= max(totalW, 1e-5);

          // 极高频细节区（例如酒馆窗棂、旗杆、海鸟）微幅收弱混合权重，防止细微线条丢失
          float edgeProtect = smoothstep(0.02, 0.22, lambda1) * 0.28;
          float mixAmount = clamp(uStrength * (1.0 - edgeProtect), 0.0, 1.0);

          gl_FragColor = vec4(mix(orig.rgb, painted, mixAmount), orig.a);
        }
      `,
    });
  }

  setSize(width, height) {
    this.uniforms.uResolution.value.set(Math.max(1, width), Math.max(1, height));
  }

  setPreset(mode = 'soft') {
    if (mode === 'off') {
      this.enabled = false;
      this.uniforms.uStrength.value = 0.0;
    } else if (mode === 'strong') {
      this.enabled = true;
      this.uniforms.uRadius.value = 3.8;
      this.uniforms.uStrength.value = 0.9;
      this.uniforms.uSharpness.value = 10.0;
    } else {
      // 'soft' — 推荐默认档：清晰建筑细节 + 浓郁水粉草坡/群山/天空厚涂感
      this.enabled = true;
      this.uniforms.uRadius.value = 2.6;
      this.uniforms.uStrength.value = 0.62;
      this.uniforms.uSharpness.value = 8.0;
    }
  }
}

/**
 * 水粉概念插画色彩分级与画纸质感后处理通道（Split-Toning + Gouache Paper Tooth + Soft Vignette）
 * 将场景暗部统一微抬至原画标志性的冷青灰绿，柔化对比度并赋予细微厚涂画纸肌理。
 */
export class PainterlyGradePass extends ShaderPass {
  constructor() {
    super({
      uniforms: {
        tDiffuse: { value: null },
        uResolution: { value: new T.Vector2(1440, 645) },
        uEnabled: { value: 1.0 },
        uPaperStrength: { value: 0.032 },
        uVignetteStrength: { value: 0.16 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform vec2 uResolution;
        uniform float uEnabled;
        uniform float uPaperStrength;
        uniform float uVignetteStrength;
        varying vec2 vUv;

        float hash21(vec2 p) {
          p = fract(p * vec2(234.34, 435.345));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        // 双尺度冷压水彩/水粉纸纹（粗布纹 + 细纤维齿）
        float paperGrain(vec2 uv, vec2 res) {
          vec2 px = uv * res;
          float coarse = hash21(floor(px * 0.35));
          float fine = hash21(floor(px * 0.85));
          float weave = sin(px.x * 0.62) * cos(px.y * 0.58) * 0.5 + 0.5;
          return (coarse * 0.45 + fine * 0.35 + weave * 0.2) - 0.5;
        }

        void main() {
          vec4 src = texture2D(tDiffuse, vUv);
          if (uEnabled < 0.5) {
            gl_FragColor = src;
            return;
          }

          vec3 col = src.rgb;
          float lum = dot(col, vec3(0.299, 0.587, 0.114));

          // 1. 水粉暗部柔抬（Lifted Matte Blacks）：杜绝数码黑死，暗部轻染冷青灰绿 (#142f34)
          vec3 shadowLift = vec3(0.015, 0.036, 0.042);
          float shadowMask = pow(1.0 - clamp(lum, 0.0, 1.0), 2.3);
          col += shadowLift * shadowMask * 0.85;

          // 2. 冷暖分离调色（Split-Toning）：中暗部微偏海岸青灰，高光微添通透天光暖意
          vec3 coolMid = vec3(0.95, 1.01, 1.04);
          vec3 warmHigh = vec3(1.02, 1.01, 0.99);
          col *= mix(coolMid, warmHigh, smoothstep(0.22, 0.78, lum));

          // 3. 柔和概念画 S-曲线与微降过高饱和（保留暖橘门口活力，让绿色植被更偏原画高级灰绿）
          float gray = dot(col, vec3(0.299, 0.587, 0.114));
          // 检测暖橙区（红远高于蓝），保护酒馆暖光高饱和；其余冷绿区微退灰增添高级插画质感
          float warmHue = smoothstep(0.08, 0.35, col.r - col.b);
          float satFactor = mix(0.92, 1.08, warmHue);
          col = mix(vec3(gray), col, satFactor);

          // 4. 细腻水粉画纸肌理叠加（在高光和中间调更自然可见）
          float grain = paperGrain(vUv, uResolution);
          col += grain * uPaperStrength * (0.45 + 0.55 * smoothstep(0.05, 0.85, lum));

          // 5. 柔和自然边角暗角（收束画幅四角，引导视觉聚焦酒馆暖门与瞭望塔）
          vec2 d = (vUv - vec2(0.48, 0.52)) * vec2(1.25, 1.05);
          float vig = 1.0 - dot(d, d) * uVignetteStrength;
          col *= clamp(vig, 0.78, 1.0);

          gl_FragColor = vec4(max(col, vec3(0.0)), src.a);
        }
      `,
    });
  }

  setSize(width, height) {
    this.uniforms.uResolution.value.set(Math.max(1, width), Math.max(1, height));
  }
}
