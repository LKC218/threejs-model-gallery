import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { block,cylinder,mesh,batchSurfaces } from './geometry.js';
import { decal } from './surfaces.js';

import { axleStations,wheelRadius } from './motion.js';
export { axleStations };
export const tireCenterZ=1.91;
export const bodyWidthScale=1.23;
export const bodyZOffset=2.35*(1-bodyWidthScale);
const centerHeight=wheelRadius;

function turned(parent,name,profile,mat,segments=88) {
  const g=new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),segments);
  g.rotateX(Math.PI/2);
  return mesh(parent,name,g,mat);
}

function treadGeometry() {
  const outline=[[-.071,-.118],[.038,-.118],[.078,-.073],[.078,-.030],[.048,-.015],
    [.027,-.034],[.015,-.025],[.041,.010],[.074,.008],[.065,.096],[.045,.111],
    [-.049,.111],[-.085,.061],[-.081,.010],[-.058,.004],[-.083,-.035]];
  const shape=new T.Shape(outline.map(p=>new T.Vector2(...p)));
  return new T.ExtrudeGeometry(shape,{depth:.062,bevelEnabled:true,bevelSegments:1,bevelSize:.008,bevelThickness:.007,steps:1});
}

function shoulderLug() {
  // 截面从胎冠沿胎肩下折至胎侧，根部埋入胎体。
  const profile=[[.186,.963],[.193,1.010],[.287,1.002],[.366,.963],
    [.425,.904],[.450,.853],[.446,.836],[.418,.836],[.386,.876],[.298,.922]];
  const shape=new T.Shape(profile.map(p=>new T.Vector2(...p)));
  const g=new T.ExtrudeGeometry(shape,{depth:.125,bevelEnabled:true,bevelSegments:1,
    bevelSize:.006,bevelThickness:.006,steps:1});
  g.applyMatrix4(new T.Matrix4().makeShear(0,.23,0,0,0,0));
  g.translate(0,0,-.132);
  return g.rotateY(Math.PI/2);
}

function addTread(wheel,mat) {
  const count=33,step=2*Math.PI/count;
  const crown=treadGeometry(),shoulder=shoulderLug();
  const sector=[];
  for(const sign of [-1,1]){
    const inner=crown.clone();
    inner.scale(.99,1.04,1);
    inner.rotateZ(-sign*.38);
    inner.rotateX(-Math.PI/2-sign*.04);
    inner.translate(0,.947,sign*.105);
    inner.rotateZ(-step*(sign<0?.30:.80));
    const outer=shoulder.clone();
    if(sign>0)outer.rotateY(Math.PI);
    outer.rotateZ(-step*(sign<0?0:.52));
    sector.push(inner,outer);
  }
  // 每个节距同时包含两块中央花纹和两块胎肩，接地检查读取同一实例几何。
  const tread=new T.InstancedMesh(mergeGeometries(sector),mat,count);
  for(const geometry of [crown,shoulder,...sector])geometry.dispose();
  tread.name='交错咬合胎块'; tread.castShadow=tread.receiveShadow=true;
  const rotation=new T.Matrix4();
  for(let i=0;i<count;i++)tread.setMatrixAt(i,rotation.makeRotationZ(-i*step));
  wheel.add(tread);
}

function createWheel(m,marks) {
  const wheel=new T.Group();
  turned(wheel,'轮胎胎体',[[.62,-.395],[.77,-.409],[.87,-.38],[.93,-.31],[.958,-.20],
    [.965,-.12],[.968,.12],[.958,.22],[.931,.32],[.884,.388],[.8,.418],[.744,.435],[.676,.429],[.62,.395],[.62,-.395]],m.rubber);
  for(const [r,z] of [[.756,.429],[.837,.406],[.865,.397],[.694,.429]]) {
    turned(wheel,'胎侧环线',[[r+.008,z-.004],[r+.006,z+.002],[r,z+.007],[r-.006,z+.003],[r-.008,z-.004]],m.tread);
  }
  const rim=new T.Group();
  rim.name='内凹轮圈与轮心';
  turned(rim,'内凹钢轮毂',[[.02,-.355],[.65,-.355],[.704,-.32],[.704,.402],[.691,.441],
    [.668,.450],[.64,.430],[.627,.392],[.614,.310],[.585,.235],[.512,.170],
    [.352,.162],[.293,.207],[.270,.283],[.02,.283]],m.cast);
  turned(rim,'轮圈抛边',[[.716,.413],[.715,.447],[.700,.46],[.679,.462],[.662,.450],
    [.652,.425],[.635,.402],[.611,.385],[.593,.380]],m.rim);
  turned(rim,'轮缘精车亮线',[[.704,.452],[.702,.462],[.696,.465],[.690,.456]],m.steel);
  turned(rim,'轮圈内折边',[[.610,.356],[.606,.363],[.595,.358],[.581,.306],[.552,.256]],m.trim);
  for(let i=0;i<4;i++) {
    const a=i*Math.PI/2;
    const slot=block(rim,'轮缘浅分槽',[.645*Math.cos(a),.645*Math.sin(a),.437],[.063,.009,.012],m.cast,.002);
    slot.rotation.z=a;
  }
  turned(rim,'轮心外罩',[[.018,.27],[.262,.27],[.289,.291],[.286,.333],[.244,.354],[.018,.354]],m.frame);
  turned(rim,'轮心色环',[[.213,.345],[.210,.360],[.197,.373],[.14,.370],[.133,.352]],m.bodyPaint);
  cylinder(rim,'轴心盖',[0,0,.336],[0,0,.379],.135,m.cast,32);
  turned(rim,'轴心护唇',[[.134,.372],[.13,.388],[.112,.390],[.104,.378]],m.trim,44);
  block(rim,'轴心盖压筋',[0,0,.381],[.041,.141,.013],m.frame,.01);
  for(let i=0;i<10;i++) {
    const a=i*Math.PI/5,x=Math.cos(a)*.428,y=Math.sin(a)*.428;
    cylinder(rim,'轮辋沉孔',[x,y,.159],[x,y,.177],.044,m.inset,14);
    cylinder(rim,'轮毂螺栓',[x,y,.172],[x,y,.193],.025,m.trim,6);
  }
  batchSurfaces(rim);
  rim.scale.set(.92,.92,1);
  wheel.add(rim);
  // 外侧印字只覆盖透明字符，胎壁曲面沿半径略微收窄。
  decal(wheel,marks.sidewall,[0,0,.435],1.90,1.90);
  addTread(wheel,m.tread);
  batchSurfaces(wheel);
  return wheel;
}

export function runningGear(root,m,marks) {
  const wheel=createWheel(m,marks);
  const wheels=[],axles=[],struts=[];
  for(const x of axleStations) {
    const frame=new T.Group(); frame.name='车桥 '+(axles.length+1);
    cylinder(frame,'车桥',[x,centerHeight,-1.83],[x,centerHeight,1.83],.135,m.frame,20);
    block(frame,'桥包',[x,.99,0],[.49,.45,.54],m.cast,.10);
    for(const sign of [-1,1]) {
      const tire=wheel.clone();
      tire.scale.z=.86;
      tire.position.set(x,centerHeight,sign*(tireCenterZ+.06));
      tire.rotation.y=sign>0?0:Math.PI;
      tire.name=(sign>0?'近侧':'远侧')+'第'+(axleStations.indexOf(x)+1)+'轮';
      root.add(tire);
      wheels.push({tire,sign,axle:axles.length});
      const upper=new T.Vector3(x-.47,1.54,sign*1.25),lower=new T.Vector3(x+.15,1.03,sign*1.47);
      const rod=cylinder(root,'减震活塞杆',[0,-.5,0],[0,.5,0],.079,m.trim);
      const sleeve=cylinder(root,'固定长度套筒',[0,-.5,0],[0,.5,0],.11,m.frame);
      struts.push({upper,lower,rod,sleeve,axle:axles.length});
      block(frame,'板簧',[x,1.24,sign*1.26],[1.2,.11,.18],m.cast);
    }
    batchSurfaces(frame);root.add(frame);axles.push(frame);
  }
  const top=new T.Vector3(),bottom=new T.Vector3(),axis=new T.Vector3(),up=new T.Vector3(0,1,0);
  function pose(state,bodyMatrix){
    for(const {tire,sign,axle} of wheels){
      tire.position.y=centerHeight+state.heights[axle];
      tire.rotation.z=sign*state.angles[axle];
    }
    axles.forEach((group,i)=>{group.position.y=state.heights[i];});
    for(const {upper,lower,rod,sleeve,axle} of struts){
      top.copy(upper).applyMatrix4(bodyMatrix);bottom.copy(lower);bottom.y+=state.heights[axle];
      axis.subVectors(bottom,top);const length=axis.length();axis.normalize();
      rod.quaternion.setFromUnitVectors(up,axis);sleeve.quaternion.copy(rod.quaternion);
      rod.position.copy(top).lerp(bottom,.5);rod.scale.y=length;
      sleeve.scale.y=.337;sleeve.position.copy(top).addScaledVector(axis,.337/2);
    }
  }
  return {pose,axles,wheels,struts};
}

