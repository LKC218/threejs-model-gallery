import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { groundY } from '../content/flight.js';
import { buildLandingGear } from './landing-gear.js';
import { buildGearBays } from './gear-bays.js';
import { mechanismAt, sampleFlight } from './flight-motion.js';

function runway() {
  const group=new T.Group();
  const pieces=new Map();
  function block(color,x,y,z,w,h,d) {
    if (!pieces.has(color)) pieces.set(color,[]);
    pieces.get(color).push(new T.BoxGeometry(w,h,d).translate(x,y,z));
  }
  block(0x85957e,-800,-0.25,0,4200,0.35,1700);
  block(0x707678,-660,-0.065,0,1900,0.13,58);
  block(0x8b8b80,-660,-0.04,-62,1900,0.07,12);
  for (const x of [-1400,-960,-520,-80,150]) block(0x858783,x,-0.05,-44,13,0.08,35);
  for (const s of [-1,1]) {
    block(0xe8e8d9,-660,0.009,s*27.7,1900,0.015,0.22);
    for(let x=-1560;x<290;x+=36) block(0xf3e3bd,x,0.14,s*29,0.34,0.27,0.34);
    for(let i=0;i<5;i++) block(0xe9e7db,95,0.012,s*(3.2+i*4.25),24,0.018,1.45);
    for(const x of [-130,-270,-440]) block(0xdddccf,x,0.012,s*12,22,0.018,3.5);
  }
  for (let x=-1590;x<240;x+=30) block(0xe4e4d7,x,0.015,0,14,0.019,0.65);
  for(let i=0;i<23;i++) {
    const x=220-i*86, z=-155-(i%4)*18, h=4+(i*7%10);
    block(0xadb5b0,x,h/2,z,28+i%3*9,h,18);
    block(0x75898d,x,h*0.64,z+9.05,24+i%3*9,1.25,0.1);
    block(0x979f9c,x,h,z,30+i%3*9,0.48,20);
  }
  for(const [color,geos] of pieces) {
    const g=mergeGeometries(geos);
    const m=new T.Mesh(g,new T.MeshStandardMaterial({color,roughness:0.95}));
    m.receiveShadow=true;
    group.add(m);
    geos.forEach(item=>item.dispose());
  }
  for (const side of [-1,1]) {
    const points=[],faces=[];
    for(let i=0;i<=100;i++) {
      const x=-2600+i*42, z=side*(420+48*Math.sin(i*0.25));
      points.push(x,0,z,x,18+11*Math.sin(i*0.34)+8*Math.sin(i*0.17),z);
      if(i) {const k=i*2;faces.push(k-2,k-1,k+1,k-2,k+1,k);}
    }
    const ridge=new T.BufferGeometry();
    ridge.setAttribute('position',new T.Float32BufferAttribute(points,3)); ridge.setIndex(faces);
    group.add(new T.Mesh(ridge,new T.MeshBasicMaterial({color:0x9eaead,side:T.DoubleSide})));
  }
  group.position.y=groundY;
  return group;
}

const pivotX=39;
// 在离地前从轮胎接触面反求机身高度。离地后沿同一基准叠加爬升高度。
export function supportHeight(legs,sample) {
  let bottom=Infinity;
  for(const {station} of legs) {
    const nose=station.kind==='nose';
    const unload=nose?sample.noseUnload:sample.unload;
    const tilt=nose?0:sample.pitch*(1-unload)+(station.kind==='wing'?-0.42:-0.29)*unload;
    const axleY=groundY+station.radius-(nose?0.31:0.41)*unload;
    for(const d of nose?[0]:[-0.72,0.72]) {
      const x=station.x-pivotX+d*Math.cos(tilt);
      const y=axleY+d*Math.sin(tilt);
      bottom=Math.min(bottom,-Math.sin(sample.pitch)*x+Math.cos(sample.pitch)*y-station.radius);
    }
  }
  return groundY-bottom;
}

export function createFlightStage(scene, aircraft) {
  const gear=buildLandingGear(), bays=buildGearBays(aircraft), strip=runway();
  const motion=new T.Group();
  motion.rotation.order='YXZ';
  scene.add(motion,strip);
  const routePoints=[];
  for(let t=23;t<=42;t+=0.25) {
    const s=sampleFlight(Math.min(t,36)), extra=Math.max(0,t-36);
    routePoints.push(new T.Vector3(pivotX-s.distance-43.2*extra,
      s.altitude+supportHeight(gear.legs,s)+1+5.4*extra,s.lateral+9*extra));
  }
  const route=new T.Line(new T.BufferGeometry().setFromPoints(routePoints),
    new T.LineDashedMaterial({color:0x9d6541,dashSize:2.6,gapSize:2.4,transparent:true,opacity:0.78}));
  route.computeLineDistances(); scene.add(route);
  aircraft.root.add(gear.root,bays.root);
  const surfaceAndGear=[];
  for(const o of [gear.root,bays.root]) o.traverse(part=>{
    if(part.isMesh) {part.castShadow=true;part.receiveShadow=true;}
  });
  aircraft.root.traverse(o=>{if(o.isMesh) surfaceAndGear.push(o);});
  let active=false;
  const exterior=[...aircraft.halves,...aircraft.appendages,aircraft.tail];
  function enable(value) {
    if(active===value) return;
    active=value;
    bays.enable(value);
    gear.root.visible=value;
    strip.visible=value;
    route.visible=false;
    if(value) {
      motion.add(aircraft.root);
      aircraft.root.position.set(-pivotX,0,0);
    } else {
      scene.add(aircraft.root);
      aircraft.root.position.set(0,0,0);
      motion.rotation.set(0,0,0);
      motion.position.set(0,0,0);
    }
  }
  function apply(sample,mode,selected) {
    gear.apply(sample); bays.apply(sample);
    const airborne = mode==='takeoff';
    const isolated=mode==='gear' && selected;
    for(const o of exterior) o.visible=!isolated;
    for(const unit of gear.legs) unit.unit.visible=!isolated || unit.station.id===selected;
    for(const o of bays.root.children) o.visible=!isolated || o.userData.gearId===selected;
    strip.visible=airborne && !selected;
    route.visible=strip.visible && sample.altitude>20;
    motion.position.set(pivotX-sample.distance,airborne?supportHeight(gear.legs,sample)+sample.altitude:0,sample.lateral);
    motion.quaternion.setFromEuler(new T.Euler(sample.bank,sample.yaw,-sample.pitch,'YZX'));
    motion.updateMatrixWorld(true);
  }
  function focus(id,sample) {
    const selected=gear.legs.find(g=>g.station.id===id);
    if(!selected) return aircraft.root.localToWorld(new T.Vector3(36,1,0));
    const {fold}=mechanismAt(sample.progress,sample.lowering,selected.station.kind);
    const at=selected.truck.getWorldPosition(new T.Vector3());
    const mount=selected.unit.getWorldPosition(new T.Vector3());
    // 完全收入时将注视点落在舱门外侧，便于观察闭合轮廓。
    const closed=aircraft.root.localToWorld(new T.Vector3(selected.station.x,-3,selected.station.z));
    return at.lerp(mount,0.40).lerp(closed,fold);
  }
  function pick(raycaster) {
    const hit=raycaster.intersectObjects(surfaceAndGear.filter(o=>{
      for(let n=o;n;n=n.parent) if(!n.visible) return false;
      return true;
    }),false)[0];
    for(let n=hit?.object;n;n=n.parent) if(n.userData.gearId) return n.userData.gearId;
    return null;
  }
  function fixedFocus(id) {
    const { x, z, kind } = gear.legs.find(({ station }) => station.id === id).station;
    // 按整段收放的外形取景，兼顾最低胎面、展开舱门和轮舱内衬。
    const height = { nose: -1.95, wing: -2.75, body: -2.20 }[kind];
    const inset = kind === 'wing' ? Math.sign(z) * 1.6 : 0;
    return aircraft.root.localToWorld(new T.Vector3(x - (kind === 'nose' ? 1.5 : 0.65), height, z - inset));
  }
  return {enable,apply,focus,pick,fixedFocus};
}
