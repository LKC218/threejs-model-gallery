import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { groundY } from '../../src/exhibits/vc25b/content/flight.js';
import { buildLandingGear } from '../../src/exhibits/vc25b/scene/landing-gear.js';
import { buildGearBays } from '../../src/exhibits/vc25b/scene/gear-bays.js';
import { buildExterior } from '../../src/exhibits/vc25b/scene/model.js';
import { sampleFlight } from '../../src/exhibits/vc25b/scene/flight-motion.js';
import { supportHeight } from '../../src/exhibits/vc25b/scene/flight-stage.js';

const gears=buildLandingGear(), airframe=buildExterior(), bays=buildGearBays(airframe);
function pose(t,mode='gear') {
  const s=sampleFlight(t,mode);
  gears.apply(s); bays.apply(s);
  gears.root.updateMatrixWorld(true); bays.root.updateMatrixWorld(true);
  return s;
}
const close=(a,b,eps=1e-7)=>assert.ok(Math.abs(a-b)<eps, a+' 与 '+b+' 的偏差过大');

test('五组十八轮的足迹与波音图纸标注一致，静态轮胎均接地',()=>{
  pose(0,'takeoff');
  assert.deepEqual(gears.legs.map(l=>l.wheels.length),[2,4,4,4,4]);
  const [nose,wing,body,otherWing]=gears.legs;
  const center=leg=>leg.truck.getWorldPosition(new T.Vector3());
  close(center(wing).x-center(nose).x,28.12);
  close(center(body).x-center(wing).x,3.07);
  close(center(wing).z-center(otherWing).z,11);
  close(nose.wheels[1].position.z-nose.wheels[0].position.z,0.91);
  close(wing.wheels[2].position.x-wing.wheels[0].position.x,1.44);
  for(const leg of gears.legs) for(const wheel of leg.wheels)
    close(wheel.getWorldPosition(new T.Vector3()).y-leg.station.radius,groundY);
});

test('抬头时前轮先离地、主轮仍接地，离地后转入连续的稳定航迹',()=>{
  for(let t=0;t<=36;t+=0.25) {
    const s=pose(t,'takeoff');
    const height=supportHeight(gears.legs,s)+s.altitude;
    const lowest=gears.legs.map(leg=>Math.min(...leg.wheels.map(w=>{
      const v=w.getWorldPosition(new T.Vector3());
      return -(v.x-39)*Math.sin(s.pitch)+v.y*Math.cos(s.pitch)+height-leg.station.radius-groundY;
    })));
    assert.ok(Math.min(...lowest)>-1e-6);
    if(t>10 && t<=12) {assert.ok(lowest[0]>0.1);close(Math.min(...lowest.slice(1)),0);}
    if(t>=14) assert.ok(Math.min(...lowest)>1);
  }
  const a=sampleFlight(33),b=sampleFlight(35);
  close((b.lateral-a.lateral)/(b.distance-a.distance),Math.tan(a.yaw));
  close(a.yaw,b.yaw);close(a.bank,0);
});

test('任意跳时、收放循环和蒙皮切换可精确复位',()=>{
  const original=airframe.halves.map(o=>o.geometry);
  bays.enable(true);
  airframe.halves.forEach((o,i)=>assert.notEqual(o.geometry,original[i]));
  function snapshot(t) {
    pose(t);
    const all=[];
    for(const root of [gears.root,bays.root]) root.traverse(o=>all.push(...o.matrixWorld.elements));
    return all;
  }
  const extended=snapshot(0), middle=snapshot(3.4);
  snapshot(11);assert.deepEqual(snapshot(3.4),middle);
  assert.deepEqual(snapshot(16),extended);
  bays.enable(false);
  assert.deepEqual(airframe.halves.map(o=>o.geometry),original);
});

test('作动筒两段同轴、刚性撑杆及扭力臂保持长度',()=>{
  pose(0);
  const names=['上撑杆','下撑杆','上扭力臂','下扭力臂'];
  const lengths=gears.legs.map(l=>names.map(n=>l.unit.getObjectByName(n).scale.y));
  for(let t=0;t<=16;t+=0.1) {
    pose(t);
    gears.legs.forEach((l,i)=>{
      names.forEach((name,j)=>close(l.unit.getObjectByName(name).scale.y,lengths[i][j],1e-5));
      const piston=l.unit.getObjectByName('减震活塞杆'), sleeve=l.unit.getObjectByName('承力外筒');
      close(piston.position.x,sleeve.position.x);
      const barrel=l.unit.getObjectByName('收放作动筒'), ram=l.unit.getObjectByName('收放作动杆');
      const top=barrel.localToWorld(new T.Vector3(0,0.5,0));
      const base=ram.localToWorld(new T.Vector3(0,-0.5,0));
      close(top.distanceTo(base),0);
    });
  }
});

// 把固定蒙皮按各组轮胎运动范围缩小到局部三角集合，再检测胎面环段与蒙皮、舱门的交点。
function candidates(geometry,limits) {
  const pos=geometry.attributes.position;
  const vertices=[], box=new T.Box3(), points=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
  for(let i=0;i<pos.count;i+=3) {
    for(let j=0;j<3;j++) points[j].fromBufferAttribute(pos,i+j);
    if(!box.setFromPoints(points).intersectsBox(limits)) continue;
    for(const p of points) vertices.push(p.x,p.y,p.z);
  }
  if(!vertices.length) return null;
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  return new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));
}
test('收起和放下时胎面分段采样检查舱门与固定蒙皮',()=>{
  bays.enable(true);
  const ray=new T.Raycaster(), start=new T.Vector3(), end=new T.Vector3();
  try {
    for(const leg of gears.legs) {
      const {id,radius}=leg.station;
      const bounds=new T.Box3();
      for(let t=0;t<=16;t+=0.25) {
        pose(t);
        for(const wheel of leg.wheels) bounds.expandByPoint(wheel.getWorldPosition(start));
      }
      bounds.expandByScalar(radius+0.25);
      const targets=bays.panels.flatMap(p=>p.door.children.filter(o=>o.isMesh));
      airframe.root.traverse(o=>{
        if(!['机身外壳','主翼','翼身整流罩'].includes(o.name)) return;
        const m=candidates(o.geometry,bounds);
        if(m){m.name='固定'+o.name;targets.push(m);}
      });
      for(let i=0;i<=80;i++) {
        pose(i/5);
        for(const wheel of leg.wheels) for(let j=0;j<16;j++) for(const z of [-0.19,0,0.19]) {
          const a=j*Math.PI/8, b=(j+1)*Math.PI/8;
          start.set(radius*Math.cos(a),radius*Math.sin(a),z).applyMatrix4(wheel.matrixWorld);
          end.set(radius*Math.cos(b),radius*Math.sin(b),z).applyMatrix4(wheel.matrixWorld);
          ray.far=end.distanceTo(start);
          ray.set(start,end.sub(start).normalize());
          const hit=ray.intersectObjects(targets,false)[0];
          assert.ok(!hit,id+' 在 '+i/5+' 秒与 '+hit?.object.name+' 相交 '+hit?.point.toArray().map(v=>v.toFixed(2)));
        }
      }
    }
  } finally {bays.enable(false);}
});
