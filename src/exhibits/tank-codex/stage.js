import * as T from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mesh, box, rod, metal } from './geometry.js';

export function buildStage(scene) {
  const wall = metal('#302e30', 0.93, 0),
    joint = metal('#17171a', 0.95, 0);
  const base = metal('#373538'),
    iron = metal('#3d3b41');
  const corners = [
    [-3.315, 2.124],
    [2.07, 2.124],
    [2.72, 1.56],
    [3.32, 0.35],
    [3.32, -2.12],
    [-3.315, -2.12],
  ];
  const outline = new T.Shape();
  corners.forEach(([x, z], i) =>
    i ? outline.lineTo(x, -z) : outline.moveTo(x, -z),
  );
  outline.closePath();
  const platform = mesh(
    scene,
    new T.ExtrudeGeometry(outline, { depth: 0.74, bevelEnabled: false }),
    base,
  );
  platform.rotation.x = -Math.PI / 2;
  platform.position.y = -0.74;
  for (const [i, [x, z]] of corners.entries()) {
    const [ex, ez] = corners[(i + 1) % corners.length];
    const span = Math.hypot(ex - x, ez - z),
      count = Math.ceil(span / 0.77);
    for (const y of [0.018, 0.055, 0.145, 0.24]) {
      rod(scene, [x, y, z], [ex, y, ez], y === 0.018 ? 0.018 : 0.0095, iron);
    }
    for (let j = 0; j < count; j++) {
      const u = j / count,
        px = x + (ex - x) * u,
        pz = z + (ez - z) * u;
      rod(scene, [px, 0, pz], [px, 0.24, pz], 0.0105, iron);
      if (j % 3 === 0)
        rod(scene, [px, -0.74, pz], [px, -0.009, pz], 0.003, joint);
    }
  }
  box(scene, [130, 0.28, 130], [0, -0.89, 0], joint);
  const backdrop = new T.Group();
  scene.add(backdrop);
  backdrop.position.z = 2.0;
  const slab = box(backdrop, [65, 21, 0.12], [0, 7, -4.8], wall);
  const vertices = slab.geometry.getAttribute('position');
  const tones = [];
  for (let i = 0; i < vertices.count; i++) {
    const shade = vertices.getY(i) > 0 ? 1.2 : 0.37;
    tones.push(shade, shade, shade);
  }
  wall.vertexColors = true;
  slab.geometry.setAttribute('color', new T.Float32BufferAttribute(tones, 3));
  for (let i = -11; i <= 11; i++)
    box(backdrop, [0.009, 21, 0.007], [i * 2.12 + 0.53, 7, -4.734], joint);
  for (let i = -2; i <= 6; i++)
    box(backdrop, [65, 0.009, 0.007], [0, i * 2.5 + 0.7, -4.734], joint);
  return backdrop;
}

export function lightStage(scene, renderer) {
  const room = new RoomEnvironment();
  const baker = new T.PMREMGenerator(renderer);
  scene.environment = baker.fromScene(room, 0.12).texture;
  scene.environmentIntensity = 0.24;
  room.dispose();
  baker.dispose();
  scene.background = new T.Color('#3b393b');
  scene.add(new T.HemisphereLight('#eaf2ed', '#a3a7b0', .80));
  const key = new T.DirectionalLight('#fff4e3', 2.5);
  key.position.set(7.2, 5.8, 4.4);
  key.castShadow = true;
  Object.assign(key.shadow.camera, {
    left: -5.6,
    right: 5.6,
    bottom: -5.6,
    top: 5.6,
    near: 0.1,
    far: 30,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.intensity = .96;
  key.shadow.radius = 3.5;
  key.shadow.normalBias = .004;
  key.shadow.bias = -0.00015;
  scene.add(key);
  RectAreaLightUniformsLib.init();
  const strip = new T.RectAreaLight('#fff7ed', 1.10, 12, 2.8);
  strip.position.set(-.2,1.0,6.3);
  strip.lookAt(0,1.7,0);
  scene.add(strip);
  const bounce = new T.RectAreaLight('#d4e2e6', 1.50, 5, 4);
  bounce.position.set(-6.0,1.8,2.0);
  bounce.lookAt(-2.3,1.7,0);
  scene.add(bounce);
}
