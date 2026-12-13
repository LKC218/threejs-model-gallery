import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildExterior } from './model.js';
import { referenceLines } from '../content/reference.js';
import { createFlightStage } from './flight-stage.js';
import { sampleFlight } from './flight-motion.js';

const poses = {
  exterior: [-0.51, 0.43, 1],
  parts: [-0.34, 0.55, 1],
  side: [0, 0, 1],
  top: [0, 1, 0],
  front: [-1, 0, 0],
  main: [-0.09, 0.19, 1],
  upper: [-0.13, 0.25, 1],
  lounge: [-0.73, 0.63, 1],
};
export function createViewer(canvas, onChange = () => {}) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.localClippingEnabled = true;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  const scene = new T.Scene();
  const studio = new RoomEnvironment(),
    pmrem = new T.PMREMGenerator(renderer);
  const env = pmrem.fromScene(studio, 0.045);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.52;
  studio.dispose();
  pmrem.dispose();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const sky = new T.HemisphereLight(0xf5f9ff, 0xa5afba, 0.88);
  scene.add(sky);
  const key = new T.DirectionalLight(0xfff4e2, 1.65);
  key.position.set(-45, 70, 44);
  scene.add(key);
  const rim = new T.DirectionalLight(0xdfefff, 0.7);
  rim.position.set(28, 24, -44);
  scene.add(rim);
  const aircraft = buildExterior();
  const { assembly } = aircraft;
  const selectable = [...assembly.meshParts.keys()];
  const raycaster = new T.Raycaster(), anchor = new T.Vector3();
  let amount = 0;
  scene.add(aircraft.root);
  const exhibitCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0.05, 800);
  // 整机远景需要足够的深度精度，以区分舱门蒙皮和紧贴其后的内板。
  const flightCamera = new T.PerspectiveCamera(32,1,0.5,2400);
  let camera = exhibitCamera;
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minZoom = 0.5;
  controls.maxZoom = 5;
  controls.rotateSpeed = 0.75;
  controls.zoomSpeed = 0.9;
  controls.enableDamping = false;
  scene.add(key.target);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = 0.035;
  key.shadow.bias = -0.00022;
  const gray = new T.MeshStandardMaterial({ color: 0x8497a2, roughness: 0.82, side: T.DoubleSide });
  const lining = new T.Mesh(
    aircraft.halves[0].geometry,
    new T.MeshStandardMaterial({ color: 0xb9ad99, roughness: 0.85, side: T.BackSide }),
  );
  lining.name = '剖面内衬';
  lining.visible = false;
  aircraft.root.add(lining);
  const references = new T.Group();
  scene.add(references);
  const ink = new T.LineBasicMaterial({ color: 0xc33e1f, depthTest: false, depthWrite: false });
  for (const view of ['top', 'side', 'front']) {
    const g = new T.Group();
    g.name = view;
    references.add(g);
    for (const points of referenceLines(view)) {
      const line = new T.Line(
        new T.BufferGeometry().setFromPoints(points.map((p) => new T.Vector3(...p))),
        ink,
      );
      line.renderOrder = 10;
      g.add(line);
    }
  }
  const cutMaterials = new Map();
  function cutFinish(part, view) {
    if (cutMaterials.has(view)) return cutMaterials.get(view);
    const bounds = view === 'main' ? [6.45, 62.68, -0.88, 1.91] : [7.8, 28.55, 1.86, 5.0];
    const m = part.userData.finish.clone();
    m.clippingPlanes = [
      new T.Plane(new T.Vector3(-1, 0, 0), bounds[0]),
      new T.Plane(new T.Vector3(1, 0, 0), -bounds[1]),
      new T.Plane(new T.Vector3(0, -1, 0), bounds[2]),
      new T.Plane(new T.Vector3(0, 1, 0), -bounds[3]),
    ];
    m.clipIntersection = true;
    m.clipShadows = true;
    cutMaterials.set(view, m);
    return m;
  }
  let state = { view: 'exterior', zone: null, overlay: false },
    interior = null;
  let frame = 0,
    height = 52;
  function render() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      renderer.render(scene, camera);
      onChange(camera, state);
    });
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const aspect = w / h,
      half = Math.max(height / 2, framing.width / (2 * aspect));
    if(camera.isPerspectiveCamera) {
      camera.aspect=aspect;
      camera.fov=T.MathUtils.radToDeg(2*Math.atan(half/(focusGear?11:90)));
    } else {
      camera.top = half;
      camera.bottom = -half;
      camera.right = half * aspect;
      camera.left = -camera.right;
    }
    camera.updateProjectionMatrix();
    render();
  }
  const framing = { width: 90 };
  let flight, flightSample, flightMode = 'takeoff', focusGear = null;
  const flightFog = new T.Fog(0xbbcccb, 105, 690);
  function flightPose(reset) {
    const mechanicalClose=flightMode==='gear' && focusGear;
    const center=mechanicalClose ? flight.fixedFocus(focusGear) : flight.focus(focusGear,flightSample);
    if (reset) {
      const side=focusGear?.endsWith('-r') ? -1 : 1;
      const direction=focusGear ? new T.Vector3(flightMode==='gear'?-1.18:0.93,-0.48,side) : new T.Vector3(-0.31,0.055,1);
      framing.width=focusGear ? 10.5 : 99;
      height = mechanicalClose ? 9.9 : focusGear ? 8.3 : 45;
      camera.up.set(0,1,0);
      camera.zoom=1;
      camera.position.copy(center).addScaledVector(direction.normalize(),focusGear ? 11 : 90);
      controls.minDistance=focusGear?3:28;
      controls.maxDistance=focusGear?28:220;
      controls.enableRotate=true;
      camera.near=focusGear?0.08:0.5;
      camera.far=2400;
      resize();
    } else camera.position.add(center.clone().sub(controls.target));
    controls.target.copy(center);
    controls.update();
    key.target.position.copy(center);
    key.position.copy(center).add(new T.Vector3(-40,66,32));
    renderer.shadowMap.needsUpdate=true;
    render();
  }
  function pose() {
    const { view, zone } = state;
    if(view==='flight') { flightPose(true); return; }
    const formal = ['top', 'side', 'front'].includes(view);
    const focus = zone && interior?.rooms.get(zone);
    const dir = new T.Vector3(...poses[focus ? 'lounge' : view]).normalize();
    camera.up.set(0, view === 'top' ? 0 : 1, view === 'top' ? -1 : 0);
    const center = new T.Vector3(...(focus ? focus.userData.center : [37.5, 2, 0]));
    camera.position.copy(center).addScaledVector(dir, 150);
    camera.zoom = 1;
    camera.lookAt(center);
    camera.updateMatrixWorld();
    // 在相机平面测量当前可见的模型顶点，避开透视缩短及翼展造成的空边。
    const bounds = new T.Box2(),
      world = new T.Vector3(),
      inv = camera.matrixWorldInverse;
    function measure() {
      aircraft.root.updateMatrixWorld(true);
      (focus || aircraft.root).traverseVisible((o) => {
        if (!o.isMesh) return;
        const pos = o.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          world.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
          bounds.expandByPoint(world);
        }
      });
    }
    if (view === 'parts') {
      for (const extent of [0, 100]) {
        assembly.setAmount(extent);
        measure();
      }
      assembly.setAmount(amount);
      aircraft.root.updateMatrixWorld(true);
    } else measure();
    const mid = bounds.getCenter(new T.Vector2());
    if (!focus)
      center
        .addScaledVector(new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), mid.x)
        .addScaledVector(new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), mid.y);
    const padding = formal ? 1.22 : 1.16;
    framing.width = (bounds.max.x - bounds.min.x) * padding;
    height = (bounds.max.y - bounds.min.y) * (view === 'parts' ? 1.51 : view === 'top' ? 1.14 : 1.33);
    if (focus) {
      framing.width = zone === 'guest' || zone === 'upper' ? 12 : 8.4;
      height = zone === 'lounge' ? 5.3 : 5.4;
    }
    controls.target.copy(center);
    camera.position.copy(center).addScaledVector(dir, 150);
    controls.enableRotate = !formal;
    controls.update();
    resize();
  }
  function show(view, zone = null, overlay = false) {
    assembly.select(null);
    amount = 0;
    assembly.setAmount(amount);
    state = { view, zone, overlay };
    if(flight) flight.enable(false);
    camera=view==='flight'?flightCamera:exhibitCamera;
    controls.object=camera;
    if(view!=='flight') {
      controls.minDistance=0;
      controls.maxDistance=Infinity;
    }
    scene.fog=null;
    camera.far=800;
    const cut = view === 'main' || view === 'upper';
    const displayFinish = !cut && !overlay;
    sky.intensity = displayFinish ? 0.58 : 0.88;
    scene.environmentIntensity = displayFinish ? 0.42 : 0.52;
    renderer.toneMappingExposure = displayFinish ? 0.91 : 1.03;
    aircraft.halves.forEach((o) => (o.visible = !zone));
    aircraft.appendages.forEach((o, i) => (o.visible = !zone && (!cut || i === 0)));
    aircraft.tail.visible = !zone;
    lining.visible = cut && !zone;
    aircraft.halves.forEach((part) => {
      const finish = part.userData.finish || part.material;
      finish.side = T.FrontSide;
    });
    if (interior) {
      interior.root.visible = cut;
      for (const [id, g] of interior.rooms)
        g.visible = cut && (zone ? id === zone : g.userData.deck === view);
    }
    references.children.forEach((o) => (o.visible = overlay && o.name === view));
    const subject = zone && interior?.rooms.get(zone);
    const at = subject ? subject.userData.center : [37, 0, 0],
      reach = subject ? 13 : 52;
    key.target.position.set(...at);
    key.position.copy(key.target.position).add(new T.Vector3(-36, 67, displayFinish ? 6 : 42));
    Object.assign(key.shadow.camera, {
      left: -reach,
      right: reach,
      top: reach,
      bottom: -reach,
      near: 0.1,
      far: 175,
    });
    key.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
    aircraft.root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      if (!o.userData.finish) o.userData.finish = o.material;
      o.material = overlay ? gray : o.userData.finish;
    });
    if (cut && !zone) aircraft.halves[1].material = cutFinish(aircraft.halves[1], view);
    if(view==='flight') {
      flight ??= createFlightStage(scene,aircraft);
      flight.enable(true);
      flightMode='takeoff';
      focusGear=null;
      flightSample=sampleFlight(0);
      scene.fog=flightFog;
      flight.apply(flightSample,flightMode,false);
    }
    pose();
    render();
  }
  function zoom(factor) {
    camera.zoom = T.MathUtils.clamp(camera.zoom * factor, 0.5, 5);
    camera.updateProjectionMatrix();
    render();
  }
  function rotate(dx, dy) {
    if (!controls.enableRotate) return;
    const s = new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    s.theta += dx;
    s.phi = T.MathUtils.clamp(s.phi + dy, 0.04, Math.PI - 0.04);
    camera.position.copy(controls.target).add(new T.Vector3().setFromSpherical(s));
    controls.update();
  }
  function project(p) {
    const v = new T.Vector3(...p).project(camera);
    return [(v.x + 1) * 50, (1 - v.y) * 50];
  }
  controls.addEventListener('change', render);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  return {
    aircraft,
    get camera() {return camera;},
    controls,
    show,
    render,
    zoom,
    rotate,
    project,
    setFlight(sample, mode, selected) {
      if(state.view!=='flight') return;
      const reset=mode!==flightMode || selected!==focusGear;
      flightMode=mode; focusGear=selected; flightSample=sample;
      flight.apply(sample,mode,selected);
      scene.fog=mode==='takeoff' && !selected ? flightFog : null;
      flightPose(reset);
    },
    pickGear(x,y) {
      if(state.view!=='flight') return null;
      const box=canvas.getBoundingClientRect();
      raycaster.setFromCamera(new T.Vector2(2*(x-box.left)/box.width-1,1-2*(y-box.top)/box.height),camera);
      return flight.pick(raycaster);
    },
    gearProjection() {
      if(!focusGear || state.view!=='flight') return null;
      const point=flight.focus(focusGear,flightSample).project(camera);
      return [(1+point.x)*50,(1-point.y)*50];
    },
    inspect(percent, id) {
      if (state.view !== 'parts') return;
      if (amount !== percent) {
        amount = percent;
        assembly.setAmount(amount);
        renderer.shadowMap.needsUpdate = true;
      }
      assembly.select(id);
      render();
    },
    partProjection(id) {
      assembly.worldAnchor(id, anchor).project(camera);
      return [(anchor.x + 1) * 50, (1 - anchor.y) * 50];
    },
    partAt(clientX, clientY) {
      if (state.view !== 'parts') return null;
      const box = canvas.getBoundingClientRect();
      raycaster.setFromCamera(new T.Vector2(2 * (clientX - box.left) / box.width - 1,
        1 - 2 * (clientY - box.top) / box.height), camera);
      aircraft.root.updateMatrixWorld(true);
      const hit = raycaster.intersectObjects(selectable, false)[0];
      return hit ? assembly.meshParts.get(hit.object) : null;
    },
    reset: pose,
    setInterior(value) {
      interior = value;
      aircraft.root.add(value.root);
    },
    get state() {
      return state;
    },
    get framing() {
      return { width: framing.width, height };
    },
    dispose() {
      observer.disconnect();
      assembly.dispose();
      controls.dispose();
      env.dispose();
      renderer.dispose();
    },
  };
}
