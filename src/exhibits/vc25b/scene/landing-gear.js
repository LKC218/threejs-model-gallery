import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gearStations, groundY } from '../content/flight.js';
import { group, material, mesh } from './model.js';
import { mechanismAt } from './flight-motion.js';

const vec = (x, y, z) => new T.Vector3(x, y, z);
const up = vec(0, 1, 0);
const unitRod = new T.CylinderGeometry(1, 1, 1, 14);
const unitBox = new T.BoxGeometry();
const paint = {
  casing: material(0xafb5ad, 0.44, 0.45), rod: material(0xbdcbd2, 0.18, 0.83),
  joint: material(0x515d60, 0.38, 0.53), hub: material(0xc3c8c2, 0.36, 0.56),
  dark: material(0x354248, 0.60, 0.21), rubber: material(0x202427, 0.89, 0.01),
};
function box(parent, name, xyz, size, finish) {
  const o = mesh(parent, name, unitBox, finish);
  o.position.set(...xyz);
  o.scale.set(...size);
  return o;
}
function fitRod(o, a, b, radius) {
  const axis = new T.Vector3().subVectors(b, a);
  const length = axis.length();
  o.position.copy(a).lerp(b, 0.5);
  o.quaternion.setFromUnitVectors(up, axis.multiplyScalar(1 / Math.max(length, 1e-7)));
  o.scale.set(radius, length, radius);
}
function rod(parent, name, a, b, radius, finish = paint.casing) {
  const o = mesh(parent, name, unitRod, finish);
  fitRod(o, a, b, radius);
  return o;
}

function wheelSurface(profile) {
  return new T.LatheGeometry(profile.map(([r, z]) => new T.Vector2(r, z)), 48).rotateX(Math.PI / 2);
}
function wheelSet(radius, width) {
  const w = width / 2, rim = 0.2794;
  const profile = [[rim, -0.85*w], [0.49, -w], [radius-0.09, -0.98*w], [radius-0.025, -0.81*w]];
  for (const t of [-0.56, -0.19, 0.19, 0.56]) {
    profile.push([radius, w*t-0.012], [radius-0.018, w*t-0.005],
      [radius-0.018, w*t+0.005], [radius, w*t+0.012]);
  }
  profile.push([radius-0.025, 0.81*w], [radius-0.09, 0.98*w], [0.49,w], [rim,0.85*w], [rim,-0.85*w]);
  const tire = wheelSurface(profile);
  const hub = wheelSurface([[0.001,-w],[0.085,-w],[0.11,-0.78*w],[0.235,-0.82*w],
    [0.25,-0.94*w],[0.29,-0.91*w],[0.29,0.91*w],[0.25,0.94*w],
    [0.235,0.82*w],[0.11,0.78*w],[0.085,w],[0.001,w]]);
  const ports = [], bolts = [];
  for (const side of [-1,1]) for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5;
    ports.push(new T.CylinderGeometry(0.038,0.038,0.015,10).rotateX(Math.PI/2)
      .translate(0.183*Math.cos(a),0.183*Math.sin(a),side*w*0.84));
    bolts.push(new T.CylinderGeometry(0.017,0.017,0.017,6).rotateX(Math.PI/2)
      .translate(0.115*Math.cos(a),0.115*Math.sin(a),side*w*0.89));
  }
  const features = [mergeGeometries(ports), mergeGeometries(bolts)];
  for (const g of [...ports,...bolts]) g.dispose();
  return [[tire,paint.rubber,'轮胎'],[hub,paint.hub,'轮毂'],[features[0],paint.dark,'轮毂通风孔'],
    [features[1],paint.rod,'轮毂螺帽']];
}

export function buildLandingGear() {
  const root = new T.Group();
  root.name = '起落架机构';
  const noseWheel = wheelSet(0.635, 0.508), mainWheel = wheelSet(0.6604, 0.5334);
  const legs = gearStations.map(station => {
    const { id, title, kind, x, z, radius, track } = station;
    const nose = kind === 'nose', wing = kind === 'wing', side = Math.sign(z) || 1;
    const unit = group(root, title);
    unit.userData.gearId = id;
    const rake = nose ? -0.10 : wing ? 0.12 : 1.68;
    const pivotY = nose ? -1.61 : wing ? -1.56 : -1.35;
    const axis = wing ? vec(side*0.86,0,-0.52).normalize() : vec(0,0,-1);
    unit.position.set(x+rake, pivotY, z);
    const leg = group(unit,'收放支柱'), truck = group(leg,'轮架枢轴');
    const truckPitch = new T.Quaternion(), axleAxis = vec(0,0,1);
    const length = pivotY - (groundY + radius);
    const upperEnd = -length*0.64;
    const bore = nose ? 0.16 : 0.215;
    // 把上段偏置连接到枢轴，活塞与外筒始终共轴滑动。
    const shoulder=-length*0.24;
    rod(leg,'上部支座',vec(0,0,0),vec(-rake,shoulder,0),bore*(wing ? 0.57 : 1.08));
    for(const flank of [-1,1]) {
      const seat = box(unit,'枢轴支座',axis.clone().multiplyScalar(flank*0.28).toArray(),
        [bore*2.1,wing?0.23:0.32,0.095],paint.joint);
      seat.quaternion.setFromUnitVectors(vec(0,0,1),axis);
      rod(leg,'筒身油管',vec(-rake,shoulder,flank*(bore+0.016)),
        vec(-rake,upperEnd+0.14,flank*(bore+0.016)),0.021,paint.dark);
    }
    for(const f of [0.27,0.48]) {
      rod(leg,'筒身卡箍',vec(-rake,-length*f,0),vec(-rake,-length*f-0.07,0),bore*1.10,paint.joint);
    }
    rod(leg,'承力外筒',vec(-rake,shoulder,0),vec(-rake,upperEnd,0),bore);
    rod(leg,'导向套',vec(-rake,upperEnd+0.13,0),vec(-rake,upperEnd-0.12,0),bore*1.19,paint.joint);
    rod(leg,'枢轴',axis.clone().multiplyScalar(-0.34),axis.clone().multiplyScalar(0.34),bore*(wing?0.53:0.8),paint.joint);
    const piston = rod(leg,'减震活塞杆',vec(0,0,0),vec(0,-1,0),bore*0.71,paint.rod);
    const axles = nose ? [0] : [-0.72,0.72];
    const wheels = [];
    if (!nose) {
      box(truck,'轮架承力梁',[0,0.04,0],[1.68,0.25,0.31],paint.casing);
      for (const k of [-1,1]) {
        rod(truck,'制动拉杆',vec(-0.71,-0.13,k*0.24),vec(0.71,-0.13,k*0.24),0.045,paint.joint);
      }
    }
    for (const axle of axles) {
      rod(truck,'横轴',vec(axle,0,-track/2),vec(axle,0,track/2),0.11,paint.joint);
      for (const flank of [-1,1]) {
        const wheel = group(truck,'车轮');
        wheel.position.set(axle,0,flank*track/2);
        for (const [geo,mat,name] of nose ? noseWheel : mainWheel) mesh(wheel,name,geo,mat);
        wheels.push(wheel);
        if (!nose) {
          const brakeZ = flank*(track/2-0.27);
          rod(truck,'制动盘组',vec(axle,0,brakeZ-0.07),vec(axle,0,brakeZ+0.07),0.245,paint.dark);
        }
      }
    }
    const a = vec(-rake+0.12,upperEnd+0.14,0);
    const scissorTop = mesh(leg,'上扭力臂',unitRod,paint.casing);
    const scissorBottom = mesh(leg,'下扭力臂',unitRod,paint.casing);
    const kneePin = mesh(leg,'扭力臂销轴',unitRod,paint.joint);
    const mount = wing ? vec(-0.65,-0.015,-side*0.95) : vec(-1.15,0.18,side*0.24);
    const lug = vec(-rake,-length*0.45,side*0.17);
    const barrel = mesh(unit,'收放作动筒',unitRod,paint.casing);
    const ram = mesh(unit,'收放作动杆',unitRod,paint.rod);
    const stayA=mesh(unit,'上撑杆',unitRod,paint.casing), stayB=mesh(unit,'下撑杆',unitRod,paint.casing);
    const stayPin=mesh(unit,'撑杆铰销',unitRod,paint.joint);
    const fixedStay=wing?vec(0.24,-0.045,-side*0.85):vec(-1.1,0.04,-side*0.24);
    const movingStay=vec(-rake,-length*0.57,-side*0.13);
    const stayLength=fixedStay.distanceTo(movingStay)*0.525;
    const fixedBarrel = 0.83;
    function apply(sample) {
      const {fold} = mechanismAt(sample.progress,sample.lowering,kind);
      const unload = nose ? sample.noseUnload : sample.unload;
      const travel = nose ? 0.31 : 0.41;
      const extension = unload*travel*(1-fold) + (wing ? 0.64 : nose ? 0 : -0.28)*fold;
      leg.quaternion.setFromAxisAngle(axis,fold*(wing ? 1.52 : nose ? 1.78 : 1.41));
      truck.position.set(-rake,-length-extension,0);
      const tilt = wing ? -0.42 : -0.29;
      const pitch = nose ? 0 : sample.pitch*(1-unload) + tilt*unload*(1-fold) + (wing ? 0 : 0.64*fold);
      truckPitch.setFromAxisAngle(axleAxis,pitch);
      // 轮架的调平关节让四只主轮以较低的垂直包络进入机身。
      truck.quaternion.setFromAxisAngle(axis,wing ? -1.52*fold : 0).multiply(truckPitch);
      for (const w of wheels) w.rotation.z = (nose ? sample.noseTravel : sample.tireTravel)/radius;
      fitRod(piston,vec(-rake,upperEnd+0.09,0),truck.position,bore*0.71);
      // 两根等长扭力臂的肘点取两端连线的垂直平分线，让活塞伸长时自然张开。
      const b = truck.position.clone().add(vec(0.12,0.26,0));
      const delta = b.clone().sub(a), span = delta.length(), arm = (length+travel+upperEnd)*0.56;
      const height = Math.sqrt(Math.max(0,arm*arm-span*span/4));
      const knee = a.clone().lerp(b,0.5).addScaledVector(vec(-delta.y,delta.x,0).normalize(),height);
      fitRod(scissorTop,a,knee,0.064);
      fitRod(scissorBottom,knee,b,0.057);
      fitRod(kneePin,knee.clone().add(vec(0,0,-0.105)),knee.clone().add(vec(0,0,0.105)),0.075);
      const end = lug.clone().applyQuaternion(leg.quaternion);
      const axisToEnd = end.clone().sub(mount).normalize();
      const sleeveEnd = mount.clone().addScaledVector(axisToEnd,fixedBarrel);
      fitRod(barrel,mount,sleeveEnd,0.108);
      fitRod(ram,sleeveEnd,end,0.068);
      const endStay=movingStay.clone().applyQuaternion(leg.quaternion);
      const reach=endStay.clone().sub(fixedStay);
      // 翼架撑杆向前折入翼根，肘点扫过的平面与局部蒙皮近似平行。
      const perpendicular = wing ? vec(-1,0,0) : vec(reach.y,-reach.x,0);
      if(wing) perpendicular.addScaledVector(reach,-perpendicular.dot(reach)/reach.lengthSq());
      perpendicular.normalize();
      const elbow=fixedStay.clone().lerp(endStay,0.5).addScaledVector(perpendicular,
        Math.sqrt(Math.max(0,stayLength**2-reach.lengthSq()/4)));
      fitRod(stayA,fixedStay,elbow,0.095);
      fitRod(stayB,elbow,endStay,0.074);
      fitRod(stayPin,elbow.clone().add(vec(0,0,-0.115)),elbow.clone().add(vec(0,0,0.115)),0.105);
    }
    return { station, unit, leg, truck, wheels, apply };
  });
  return {root, legs, apply(sample) { for (const gear of legs) gear.apply(sample); }};
}
