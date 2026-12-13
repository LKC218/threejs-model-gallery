import * as T from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const SURFACE_MODES = ['albedo', 'normal', 'roughness', 'metalness', 'depth'];

/**
 * 适配户外场景的多通道表面诊断切换器（基于技能资产 surface-channels.mjs）。
 * 支持 beauty / clay / albedo / normal / roughness / ao / depth / wire，
 * 以及截取辅助模式 captureMode = 'blockout' | 'matte'。
 */
export function createSurfaceChannels(
  scene,
  subject,
  camera,
  {
    onModeChange,
    skyMesh = null,
    clayColor = 0xd9e0de,
    clayBackground = 0xe7eef0,
    inspectionBackground = 0x1d2629,
    matteBackground = 0x000000,
    hideTransparentInGeometric = true,
  } = {},
) {
  const mode = { value: -1 };
  const depthRange = { value: new T.Vector2(5, 160) };
  const surfaces = [];
  const clonedMaterials = new Map();

  const clayMaterial = new T.MeshStandardMaterial({
    name: '白模中性材质',
    color: clayColor,
    roughness: 0.82,
    metalness: 0.0,
    side: T.FrontSide,
  });
  const clayAlphaCache = new Map();
  function getClayMaterialFor(original) {
    if (original?.alphaTest > 0 && original.map) {
      if (!clayAlphaCache.has(original)) {
        const mat = new T.MeshStandardMaterial({
          name: '白模镂空叶簇材质',
          color: clayColor,
          map: original.map,
          alphaTest: original.alphaTest,
          roughness: 0.86,
          metalness: 0.0,
          side: T.DoubleSide,
        });
        // 双面卡片在白模模式下统一用朝上法线，避免背面变黑
        mat.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <normal_fragment_begin>',
            '#include <normal_fragment_begin>\nnormal = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );',
          );
        };
        mat.customProgramCacheKey = () => 'duskhead-clay-leaf';
        clayAlphaCache.set(original, mat);
      }
      return clayAlphaCache.get(original);
    }
    return clayMaterial;
  }
  const matteMaterial = new T.MeshBasicMaterial({
    name: '剪影遮罩材质',
    color: 0xffffff,
    toneMapped: false,
    side: T.DoubleSide,
  });

  subject.traverse(part => {
    if (part.isMesh) {
      surfaces.push({
        part,
        original: part.material,
        originalInstanceColor: part.isInstancedMesh ? part.instanceColor : null,
        hiddenByChannel: false,
      });
    }
  });

  const originalBackground = scene.background;
  const clayBg = new T.Color(clayBackground);
  const inspectionBg = new T.Color(inspectionBackground);
  const matteBg = new T.Color(matteBackground);
  const point = new T.Vector3();

  function cloneDiagnosticMaterial(original) {
    if (clonedMaterials.has(original)) return clonedMaterials.get(original);
    const material = new T.MeshStandardMaterial({
      name: `${original.name || '材质'} · 检视`,
      color: original.color ? original.color.clone() : new T.Color(0xffffff),
      map: original.map || null,
      vertexColors: Boolean(original.vertexColors),
      alphaTest: original.alphaTest || 0,
      side: original.side ?? T.FrontSide,
      roughness: original.roughness ?? 0.85,
      metalness: original.metalness ?? 0.0,
      toneMapped: false,
    });
    material.onBeforeCompile = shader => {
      shader.uniforms.refSceneMode = mode;
      shader.uniforms.refSceneDepthRange = depthRange;
      const preamble = 'uniform int refSceneMode;\nuniform vec2 refSceneDepthRange;\n';
      const splitToken = '#include <lights_physical_fragment>';
      if (!shader.fragmentShader.includes(splitToken)) return;
      const beforeLighting = shader.fragmentShader.split(splitToken)[0];
      shader.fragmentShader =
        preamble +
        beforeLighting +
        `
        vec3 value = diffuseColor.rgb;
        if (refSceneMode != 0) {
          vec3 data;
          if (refSceneMode == 1) data = normalize(normal) * 0.5 + 0.5;
          else if (refSceneMode == 2) data = vec3(roughnessFactor);
          else if (refSceneMode == 3) data = vec3(metalnessFactor);
          else data = vec3(1.0 - clamp((vViewPosition.z - refSceneDepthRange.x) /
                     max(0.001, refSceneDepthRange.y - refSceneDepthRange.x), 0.0, 1.0));
          value = sRGBTransferEOTF(vec4(data, 1.0)).rgb;
        }
        gl_FragColor = vec4(value, diffuseColor.a);
        #include <colorspace_fragment>
        #include <premultiplied_alpha_fragment>
      }`;
    };
    material.customProgramCacheKey = () => 'duskhead-surface-channels';
    clonedMaterials.set(original, material);
    return material;
  }

  function isTransparentMaterial(mat) {
    return Array.isArray(mat) ? mat.every(m => m.transparent) : Boolean(mat?.transparent);
  }

  function restoreVisibility(item) {
    if (item.hiddenByChannel) {
      item.part.visible = true;
      item.hiddenByChannel = false;
    }
  }

  function select(channel = 'beauty', captureMode = null) {
    const isMatte = captureMode === 'matte';
    const isClay = captureMode === 'blockout' || channel === 'clay';
    const isBeautyLike = !isMatte && !isClay && (channel === 'beauty' || channel === 'ao');

    if (skyMesh) {
      skyMesh.visible = isBeautyLike;
    }

    if (isMatte) {
      for (const item of surfaces) {
        if (item.part.isInstancedMesh) item.part.instanceColor = null;
        if (isTransparentMaterial(item.original) || item.part.name === 'Terrain_CoastalSea') {
          item.part.visible = false;
          item.hiddenByChannel = true;
        } else {
          item.part.material = matteMaterial;
          restoreVisibility(item);
        }
      }
      scene.background = matteBg;
      onModeChange?.('matte');
      return;
    }

    if (isClay) {
      for (const item of surfaces) {
        if (item.part.isInstancedMesh) item.part.instanceColor = null;
        if (isTransparentMaterial(item.original)) {
          item.part.visible = false;
          item.hiddenByChannel = true;
        } else {
          item.part.material = getClayMaterialFor(item.original);
          restoreVisibility(item);
        }
      }
      scene.background = clayBg;
      onModeChange?.('clay');
      return;
    }

    mode.value = SURFACE_MODES.indexOf(channel);
    const inspection = mode.value >= 0;
    const geometric = channel === 'normal' || channel === 'depth';
    for (const item of surfaces) {
      if (item.part.isInstancedMesh) {
        item.part.instanceColor = geometric ? null : item.originalInstanceColor;
      }
      item.part.material = inspection ? cloneDiagnosticMaterial(item.original) : item.original;
      if (hideTransparentInGeometric && geometric && isTransparentMaterial(item.original)) {
        if (item.part.visible) {
          item.part.visible = false;
          item.hiddenByChannel = true;
        }
      } else {
        restoreVisibility(item);
      }
    }
    scene.background = inspection ? inspectionBg : originalBackground;
    onModeChange?.(inspection || channel === 'wire' ? 'hidden' : channel === 'ao' ? 'ao' : 'beauty');
  }

  function updateDepth() {
    camera.updateMatrixWorld();
    // 按近景草坡到远景海角的有效视觉纵深归一化深度通道，让建筑前后层次极其分明
    const samplePoints = [
      [-16, 4, 14],
      [6, 4, 16],
      [-12, 8, -4],
      [7, 12, -37],
      [48, -6, -150],
    ];
    let near = Infinity;
    let far = -Infinity;
    for (const [x, y, z] of samplePoints) {
      const d = -point.set(x, y, z).applyMatrix4(camera.matrixWorldInverse).z;
      if (d > 1) {
        near = Math.min(near, d);
        far = Math.max(far, d);
      }
    }
    if (!Number.isFinite(near)) {
      near = 8;
      far = 160;
    }
    depthRange.value.set(Math.max(camera.near, near * 0.85), Math.max(near + 20, far * 1.05));
  }

  function dispose() {
    for (const item of surfaces) {
      item.part.material = item.original;
      restoreVisibility(item);
    }
    scene.background = originalBackground;
    clayMaterial.dispose();
    matteMaterial.dispose();
    for (const mat of clonedMaterials.values()) mat.dispose();
    clonedMaterials.clear();
  }

  return { select, updateDepth, dispose };
}

function syncTrianglePositions(source, target) {
  const srcPos = source.getAttribute('position');
  const dstPos = target.getAttribute('position');
  const index = source.index;
  if (index) {
    const idxArr = index.array;
    for (let i = 0; i < idxArr.length; i++) {
      const vi = idxArr[i];
      dstPos.setXYZ(i, srcPos.getX(vi), srcPos.getY(vi), srcPos.getZ(vi));
    }
  } else {
    dstPos.array.set(srcPos.array);
  }
  dstPos.needsUpdate = true;
}

function triangleGeometry(source) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', source.getAttribute('position'));
  geometry.setIndex(source.index);
  const triangles = source.index ? geometry.toNonIndexed() : geometry.clone();
  const count = triangles.getAttribute('position').count;
  const barycentric = new Uint8Array(count * 3);
  for (let i = 0; i < count; i++) barycentric[i * 3 + (i % 3)] = 1;
  triangles.setAttribute('barycentric', new T.BufferAttribute(barycentric, 3));
  return triangles;
}

/**
 * 屏幕空间重心坐标线框后处理通道（支持深度遮挡、InstancedMesh 与动态顶点如飘旗）。
 */
export class WireOverlay extends ShaderPass {
  constructor(
    subject,
    camera,
    {
      wireOnlyBg = [0.065, 0.095, 0.115],
      lightInk = [0.68, 0.96, 0.96],
      darkInk = [0.04, 0.11, 0.14],
      overlayOpacity = 0.68,
      skipTransparent = true,
      filter = null,
    } = {},
  ) {
    super({
      uniforms: {
        tDiffuse: { value: null },
        wireMask: { value: null },
        wireOnly: { value: false },
        wireOnlyBg: { value: new T.Vector3(...wireOnlyBg) },
        lightInk: { value: new T.Vector3(...lightInk) },
        darkInk: { value: new T.Vector3(...darkInk) },
        overlayOpacity: { value: overlayOpacity },
      },
      vertexShader: `varying vec2 screenUv;
        void main() { screenUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D tDiffuse, wireMask;
        uniform bool wireOnly;
        uniform vec3 wireOnlyBg, lightInk, darkInk;
        uniform float overlayOpacity;
        varying vec2 screenUv;
        void main() {
          vec3 base = wireOnly ? wireOnlyBg : texture2D(tDiffuse, screenUv).rgb;
          float lightness = dot(base, vec3(0.2126, 0.7152, 0.0722));
          vec3 ink = mix(lightInk, darkInk, smoothstep(0.28, 0.72, lightness));
          float edge = texture2D(wireMask, screenUv).r;
          gl_FragColor = vec4(mix(base, ink, edge * (wireOnly ? 1.0 : overlayOpacity)), 1.0);
        }`,
    });
    this.subject = subject;
    this.camera = camera;
    this.skipTransparent = skipTransparent;
    this.filter = filter;
    this.enabled = false;
    this.mask = new T.WebGLRenderTarget(1, 1, { generateMipmaps: false });
    this.uniforms.wireMask.value = this.mask.texture;
    this.clearColor = new T.Color();
    this.proxyGeometries = new Set();
  }

  createMeshes() {
    this.meshes = new T.Scene();
    this.proxies = new Map();
    this.depthMaterial = new T.MeshBasicMaterial({ colorWrite: false });
    this.edgeMaterial = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      vertexShader: `attribute vec3 barycentric; varying vec3 bary;
        void main() {
          bary = barycentric;
          #include <begin_vertex>
          #include <project_vertex>
        }`,
      fragmentShader: `varying vec3 bary;
        void main() {
          vec3 gradient = max(fwidth(bary), vec3(0.00001));
          vec3 distancePx = bary / gradient;
          vec3 edges = (1.0 - smoothstep(vec3(0.06), vec3(0.94), distancePx)) / (1.0 + 1.65 * gradient);
          float edge = max(edges.x, max(edges.y, edges.z));
          if (edge < 0.018) discard;
          gl_FragColor = vec4(1.0, 1.0, 1.0, edge);
        }`,
    });

    const geometries = new Map();
    this.subject.updateWorldMatrix(true, true);
    this.subject.traverse(part => {
      if (!part.isMesh || part.userData?.skipWireframe) return;
      if (this.skipTransparent && !Array.isArray(part.material) && part.material?.transparent) return;
      let geometry = part.userData?.dynamicGeometry ? null : geometries.get(part.geometry);
      if (!geometry) {
        geometry = triangleGeometry(part.geometry);
        this.proxyGeometries.add(geometry);
        if (!part.userData?.dynamicGeometry) geometries.set(part.geometry, geometry);
      }
      let proxy;
      if (part.isInstancedMesh) {
        proxy = new T.InstancedMesh(geometry, this.edgeMaterial, part.count);
        proxy.instanceMatrix = part.instanceMatrix;
      } else {
        proxy = new T.Mesh(geometry, this.edgeMaterial);
      }
      proxy.matrixAutoUpdate = false;
      proxy.matrix.copy(part.matrixWorld);
      this.proxies.set(part, proxy);
      this.meshes.add(proxy);
    });
  }

  setSize(width, height) {
    this.mask.setSize(width, height);
  }

  render(renderer, writeBuffer, readBuffer, delta, stencil) {
    if (!this.meshes) this.createMeshes();
    this.subject.updateWorldMatrix(true, true);
    for (const proxy of this.proxies.values()) proxy.visible = false;
    const visibleParts = [];
    this.subject.traverseVisible(part => {
      const proxy = this.proxies.get(part);
      if (!proxy) return;
      proxy.visible = true;
      proxy.matrix.copy(part.matrixWorld);
      proxy.matrixWorldNeedsUpdate = true;
      if (part.userData?.dynamicGeometry) {
        syncTrianglePositions(part.geometry, proxy.geometry);
      }
      visibleParts.push([part, proxy]);
    });

    const autoClear = renderer.autoClear;
    const clearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    try {
      renderer.autoClear = false;
      renderer.setRenderTarget(this.mask);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();

      this.meshes.overrideMaterial = this.depthMaterial;
      renderer.render(this.meshes, this.camera);

      if (this.filter) {
        for (const [part, proxy] of visibleParts) {
          proxy.visible = Boolean(this.filter(part));
        }
      }
      this.meshes.overrideMaterial = null;
      renderer.render(this.meshes, this.camera);
    } finally {
      this.meshes.overrideMaterial = null;
      renderer.autoClear = autoClear;
      renderer.setClearColor(this.clearColor, clearAlpha);
    }
    super.render(renderer, writeBuffer, readBuffer, delta, stencil);
  }

  dispose() {
    this.mask.dispose();
    this.depthMaterial?.dispose();
    this.edgeMaterial?.dispose();
    for (const geo of this.proxyGeometries) geo.dispose();
    this.proxyGeometries.clear();
    super.dispose();
  }
}
