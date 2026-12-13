import * as T from 'three';
import { TEXTURE_DATA_URLS } from './assets/scout-textures.js';

function loadDataTexture(dataUrl, { srgb = false } = {}) {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return { texture: null, promise: Promise.resolve() };
  }
  const img = new Image();
  const tex = new T.Texture(img);
  tex.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = T.ClampToEdgeWrapping;
  tex.wrapT = T.ClampToEdgeWrapping;

  const promise = new Promise((resolve, reject) => {
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') await img.decode();
      } catch {
        // 兼容部分无头环境
      }
      tex.needsUpdate = true;
      resolve();
    };
    img.onerror = () => reject(new Error('WebP 贴图解码失败'));
    img.src = dataUrl;
  });

  return { texture: tex, promise };
}

// 恢复原始 FBX 丢失的完整五通道 PBR 材质（Albedo / Normal / Roughness / Metallic / Emissive）
export function createScoutMaterials() {
  const albedo = loadDataTexture(TEXTURE_DATA_URLS.albedo, { srgb: true });
  const normal = loadDataTexture(TEXTURE_DATA_URLS.normal, { srgb: false });
  const roughness = loadDataTexture(TEXTURE_DATA_URLS.roughness, { srgb: false });
  const metallic = loadDataTexture(TEXTURE_DATA_URLS.metallic, { srgb: false });
  const emissive = loadDataTexture(TEXTURE_DATA_URLS.emissive, { srgb: true });

  const bodyPbr = new T.MeshStandardMaterial({
    name: 'ReconBot_Body_PBR',
    color: 0xffffff,
    map: albedo.texture,
    normalMap: normal.texture,
    normalScale: new T.Vector2(0.78, 0.78),
    roughnessMap: roughness.texture,
    roughness: 1.0,
    metalnessMap: metallic.texture,
    metalness: 1.0,
    emissive: new T.Color(0xffffff),
    emissiveMap: emissive.texture,
    emissiveIntensity: 1.15,
    side: T.DoubleSide,
  });

  // 独眼光学镜头专用高透清漆折射材质（可独立动态脉动亮度）
  const eyePbr = new T.MeshPhysicalMaterial({
    name: 'ReconBot_OpticEye_PBR',
    color: 0xffffff,
    map: albedo.texture,
    normalMap: normal.texture,
    normalScale: new T.Vector2(0.75, 0.75),
    roughnessMap: roughness.texture,
    roughness: 0.24,
    metalness: 0.04,
    clearcoat: 0.92,
    clearcoatRoughness: 0.06,
    emissive: new T.Color(0xffffff),
    emissiveMap: emissive.texture,
    emissiveIntensity: 1.65,
    side: T.DoubleSide,
  });

  function setVisualState({ eyeIntensity = 1.65, ledIntensity = 1.15 } = {}) {
    eyePbr.emissiveIntensity = eyeIntensity;
    bodyPbr.emissiveIntensity = ledIntensity;
  }

  const ready = Promise.all([
    albedo.promise,
    normal.promise,
    roughness.promise,
    metallic.promise,
    emissive.promise,
  ]);

  return {
    bodyPbr,
    eyePbr,
    setVisualState,
    ready,
  };
}
