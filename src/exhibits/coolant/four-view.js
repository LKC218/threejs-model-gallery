import * as THREE from 'three';

// 复用技能标准单体四视图正交检视模板：正面(+Z)、右视(+X)、背面(-Z)、俯视(+Y) 共用统一比例与中心。
const views = [
  ['front', '正面 (+Z)', [0, 0, 1]],
  ['side', '右视 (+X)', [1, 0, 0]],
  ['back', '背面 (-Z)', [0, 0, -1]],
  ['top', '俯视 (+Y)', [0, 1, 0]],
];

function numbers(value, count) {
  return Array.isArray(value) && value.length === count && value.every(Number.isFinite);
}

function measure(part) {
  const bounds = new THREE.Box3().setFromObject(part.object, true);
  const center = part.center ? new THREE.Vector3(...part.center) : bounds.getCenter(new THREE.Vector3());
  const extent = bounds.max.clone().sub(center).max(center.clone().sub(bounds.min));
  const radius = extent.length();
  if (!(radius > 0 && Number.isFinite(radius)) || bounds.isEmpty()) {
    throw new Error('请提供具有有效尺寸的单体模型');
  }
  return { center, distance: radius * 2.2, span: part.span ?? 2.3 * Math.max(extent.x, extent.y, extent.z) };
}

function makeSelect(label, choices) {
  const select = document.createElement('select');
  select.setAttribute('aria-label', label);
  for (const [id, name] of choices) select.add(new Option(name, id));
  return select;
}

export function mountFourViewReview(host, { parts, background = 0xf2f5f4, initialPart } = {}) {
  if (!parts?.length) throw new Error('请提供至少一个单体');
  const byId = new Map();
  const frames = new Map();
  for (const part of parts) {
    if (!part.id || !part.label || byId.has(part.id) || !part.object?.isObject3D || part.object.parent) {
      throw new Error('请检查四视图部件标识与独立实例');
    }
    byId.set(part.id, part);
    frames.set(part.id, measure(part));
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xc9d2ce, 1.8));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
  keyLight.position.set(-1.5, 3.0, 2.2);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xeaf4ff, 0.9);
  fillLight.position.set(2.0, 1.2, -1.6);
  scene.add(fillLight);

  const camera = new THREE.OrthographicCamera();
  const panel = document.createElement('section');
  panel.className = 'four-view-panel';

  const toolbar = document.createElement('div');
  toolbar.className = 'four-view-bar';
  const partSelect = makeSelect('四视图部件', parts.map(p => [p.id, p.label]));
  if (initialPart && byId.has(initialPart)) partSelect.value = initialPart;
  const viewSelect = makeSelect('查看方向', [['all', '四格总览'], ...views.map(([k, l]) => [k, l])]);
  const scaleInfo = document.createElement('span');
  scaleInfo.className = 'four-view-scale';
  toolbar.append(partSelect, viewSelect, scaleInfo);

  const grid = document.createElement('div');
  grid.className = 'four-view-grid';
  panel.append(toolbar, grid);

  const tiles = views.map(([key, label, direction]) => {
    const tile = document.createElement('figure');
    const title = document.createElement('figcaption');
    title.textContent = label;
    const square = document.createElement('div');
    square.className = 'four-view-square';
    const model = document.createElement('canvas');
    square.append(model);
    tile.append(title, square);
    grid.append(tile);
    return { key, label, dir: new THREE.Vector3(...direction), tile, square, title, model };
  });

  let part = byId.get(partSelect.value) || parts[0];
  let pending = 0;
  let disposed = false;
  scene.add(part.object);

  function schedule() {
    if (!disposed && !pending) pending = requestAnimationFrame(draw);
  }

  function draw() {
    pending = 0;
    const { center, span, distance } = frames.get(part.id);
    scaleInfo.textContent = `统一正交画幅 ${(span * 1000).toFixed(0)} mm`;
    camera.left = camera.bottom = -span / 2;
    camera.right = camera.top = span / 2;
    camera.near = distance * 0.05;
    camera.far = distance * 3;
    camera.updateProjectionMatrix();

    for (const tile of tiles) {
      if (tile.tile.hidden) continue;
      const width = tile.square.getBoundingClientRect().width;
      if (!width) continue;
      const pixels = Math.max(1, Math.round(width * Math.min(window.devicePixelRatio || 1, 2)));
      if (renderer.domElement.width !== pixels || renderer.domElement.height !== pixels) {
        renderer.setSize(pixels, pixels, false);
      }
      const sign = tile.key === 'side' && part.side === 'left' ? -1 : 1;
      camera.position.copy(center).addScaledVector(tile.dir, distance * sign);
      camera.up.set(0, tile.key === 'top' ? 0 : 1, tile.key === 'top' ? -1 : 0);
      camera.lookAt(center);
      renderer.render(scene, camera);
      tile.model.width = tile.model.height = pixels;
      tile.model.getContext('2d').drawImage(renderer.domElement, 0, 0);
    }
  }

  function showViews() {
    const key = viewSelect.value;
    grid.style.gridTemplateColumns = key === 'all' ? 'repeat(2,minmax(0,1fr))' : 'minmax(0,1fr)';
    for (const tile of tiles) tile.tile.hidden = key !== 'all' && key !== tile.key;
    schedule();
  }

  const events = new AbortController();
  partSelect.addEventListener('change', () => {
    scene.remove(part.object);
    part = byId.get(partSelect.value);
    scene.add(part.object);
    showViews();
  }, { signal: events.signal });
  viewSelect.addEventListener('change', showViews, { signal: events.signal });

  host.append(panel);
  const resize = new ResizeObserver(schedule);
  resize.observe(grid);
  showViews();

  return {
    selectPart(id) {
      if (byId.has(id) && part.id !== id) {
        partSelect.value = id;
        scene.remove(part.object);
        part = byId.get(id);
        scene.add(part.object);
        showViews();
      }
    },
    redraw: schedule,
    dispose() {
      if (disposed) return;
      disposed = true;
      events.abort();
      resize.disconnect();
      cancelAnimationFrame(pending);
      scene.remove(part.object);
      panel.remove();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
