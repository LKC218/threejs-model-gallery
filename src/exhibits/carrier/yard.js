import * as T from 'three';
import { block,batchSurfaces } from './geometry.js';
import { bumpProfile,stopLine,axleStations,tourStop } from './motion.js';
import { bodyWidthScale,bodyZOffset } from './wheels.js';
import { buildDock } from './freight.js';

export function createYard(parent,m){
  const arrival=new T.Group(), crossing=new T.Group(),unloading=new T.Group();
  const rails=new T.Group(),kit={arrival,crossing,unloading,rails};
  for(const [name,g] of Object.entries(kit)){
    g.name='场站 '+name;g.position.z=bodyZOffset;g.scale.z=bodyWidthScale;g.visible=false;parent.add(g);
  }
  // 一道轴位识别线，一对用于车头停靠的地面角标。
  block(arrival,'车轴过线',[2.95,.007,0],[.105,.012,6.30],m.utilityPaint,.002);
  for(const sign of [-1,1]){
    block(arrival,'车头停靠线',[stopLine,.009,sign*2.35],[.13,.014,1.46],m.utilityPaint,.002);
    block(arrival,'停靠角标',[stopLine+.4,.009,sign*3.03],[.88,.014,.105],m.utilityPaint,.002);
  }
  const shape=new T.Shape();shape.moveTo(bumpProfile[0][0],-.012);
  for(const [x,y] of bumpProfile)shape.lineTo(x,y);
  shape.lineTo(bumpProfile.at(-1)[0],-.012);shape.closePath();
  const geometry=new T.ExtrudeGeometry(shape,{depth:6.4,bevelEnabled:false,steps:1});
  const bump=new T.Mesh(geometry,m.frame);bump.name='横向圆顶接缝';bump.position.z=-3.2;
  bump.castShadow=bump.receiveShadow=true;crossing.add(bump);
  // 端部标色沿真实路面截面铺设，横截面与接触求解使用同一数据。
  for(const z of [-3.06,-2.76,2.49,2.80]){
    const strip=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:.17,bevelEnabled:false}),m.panel);
    strip.position.set(0,.0015,z);crossing.add(strip);
  }
  buildDock(unloading,m);batchSurfaces(arrival);batchSurfaces(crossing);
  rails.position.x=tourStop;
  for(const x of [8.90,10.75,12.62]){
    block(rails,'横移台嵌地导轨',[x,.002,-2.85/bodyWidthScale],[.085,.008,5.7/bodyWidthScale+1.95],m.trim,.002);
  }
  batchSurfaces(rails);
  return kit;
}

export function poseCarrier(rig,yard,pose){
  const {root,body,gear,freight,materials}=rig;
  root.position.x=pose.x;
  body.rotation.z=pose.pitch;
  body.position.y=pose.heave-Math.sin(pose.pitch)*axleStations[2]/2;
  body.updateMatrix();gear.pose(pose,body.matrix);
  const tour=pose.clip==='tour';
  freight.crate.position.x=pose.loadX;freight.crate.visible=tour||pose.clip==='unloading';
  for(const [i,{door,lock,handle,sign}] of freight.doors.entries()){
    door.rotation.y=-sign*pose.doors[i];
    lock.rotation.y=-sign*.95*pose.latch;
    handle.rotation.x=-sign*.85*pose.handle;
  }
  materials.lamp.emissiveIntensity=4.4*pose.lamp;
  // 暗灯状态下的扩散罩仍保留玻璃本色。
  materials.lamp.color.setHex(0xfff9eb).multiplyScalar(.065+.935*pose.lamp);
  yard.arrival.position.x=tour?tourStop+5.2:0;
  yard.unloading.position.set(tour?tourStop:0,0,bodyZOffset+pose.dockOffsetZ);
  for(const [clip,g] of Object.entries(yard))g.visible=tour||pose.clip===clip;
}

