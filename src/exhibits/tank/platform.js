import * as T from 'three';
import { STAGE } from './specs.js';

const UP = new T.Vector3(0, 1, 0);

function rail(a, b, radius, material) {
  const dir = new T.Vector3().subVectors(b, a);
  const mesh = new T.Mesh(new T.CylinderGeometry(radius, radius, dir.length(), 10), material);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// 平台箱体与三边矮栅，顶面为 y = 0；平台整体沿 Z 后移，使前缘落在参考机位画面 92% 处
export function buildPlatform(materials) {
  const p = STAGE.platform, r = STAGE.rail;
  const root = new T.Group();
  root.name = '平台与栏杆';

  const deck = new T.Mesh(new T.BoxGeometry(p.length, p.height, p.depth), materials.platform);
  deck.name = '平台';
  deck.position.set(0, -p.height / 2, p.offsetZ);
  deck.castShadow = deck.receiveShadow = true;
  root.add(deck);

  // 前立面竖向分缝
  const seams = Math.round(p.length / STAGE.wall.panelX);
  for (let i = 1; i < seams; i++) {
    const x = -p.length / 2 + p.length * i / seams;
    const seam = new T.Mesh(new T.BoxGeometry(0.015, p.height - 0.06, 0.012), materials.ground);
    seam.position.set(x, -p.height / 2, p.offsetZ + p.depth / 2 + 0.004);
    seam.name = '立面分缝';
    root.add(seam);
  }

  // 矮栅：前缘与左右两侧，后缘靠墙不设
  const half = p.length / 2, front = p.offsetZ + p.depth / 2, back = p.offsetZ - p.depth / 2;
  const levels = Array.from({ length: r.levels }, (_, i) => r.height * (i + 1) / r.levels);
  const posts = [];
  const n = Math.round(p.length / r.postGap);
  for (let i = 0; i <= n; i++) posts.push([-half + p.length * i / n, front]);
  const m = Math.round(p.depth / r.postGap);
  for (const x of [-half, half]) {
    for (let i = 1; i <= m; i++) posts.push([x, front - p.depth * i / m]);
  }
  for (const [x, z] of posts) {
    const post = rail(new T.Vector3(x, 0, z), new T.Vector3(x, r.height, z), r.post, materials.platformRail);
    post.name = '矮栅立柱';
    root.add(post);
  }
  for (const y of levels) {
    root.add(rail(new T.Vector3(-half, y, front), new T.Vector3(half, y, front), r.tube, materials.platformRail));
    for (const x of [-half, half]) {
      root.add(rail(new T.Vector3(x, y, front), new T.Vector3(x, y, back), r.tube, materials.platformRail));
    }
  }
  return root;
}
