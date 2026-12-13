import * as T from 'three';
import { SCOUT_MANIFEST } from './assets/scout-manifest.js';
import { getScoutMeshBuffer } from './assets/scout-mesh-data.js';

let cachedBuffer = null;
const cachedGeometries = new Map();

function getBuffer() {
  if (!cachedBuffer) {
    cachedBuffer = getScoutMeshBuffer();
  }
  return cachedBuffer;
}

// 按语义零件名称创建或复用焊接索引后的 BufferGeometry（零重复内存拷贝）
export function getSemanticGeometry(partName) {
  if (cachedGeometries.has(partName)) {
    return cachedGeometries.get(partName);
  }
  const spec = SCOUT_MANIFEST.meshes[partName];
  if (!spec) {
    throw new Error(`未在 SCOUT_MANIFEST 中找到零件: ${partName}`);
  }
  const buf = getBuffer();
  const pos = new Float32Array(buf, spec.posOffset, spec.vertexCount * 3);
  const nrm = new Float32Array(buf, spec.nrmOffset, spec.vertexCount * 3);
  const uv = new Float32Array(buf, spec.uvOffset, spec.vertexCount * 2);
  const idx = new Uint16Array(buf, spec.idxOffset, spec.indexCount);

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new T.BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
  geo.setIndex(new T.BufferAttribute(idx, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  cachedGeometries.set(partName, geo);
  return geo;
}

export function addSemanticMesh(parent, partName, material, { cast = true, receive = true } = {}) {
  const mesh = new T.Mesh(getSemanticGeometry(partName), material);
  mesh.name = partName;
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}
