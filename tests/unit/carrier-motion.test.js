import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { axleStations,bumpProfile,clips,floorLevel,sampleMotion,stopLine,supportAt,wheelRadius } from '../../src/exhibits/carrier/motion.js';
import { createCarrier } from '../../src/exhibits/carrier/model.js';
import { createYard,poseCarrier } from '../../src/exhibits/carrier/yard.js';
import { sampleTourCamera } from '../../src/exhibits/carrier/camera-motion.js';

// 几何验收使用正式建模函数，只替换依赖浏览器画布的贴花材质。
const palette=new Proxy({}, {get:(target,key)=>target[key]??=(new T.MeshStandardMaterial({name:key}))});
const marks=new Proxy({}, {get:()=>new T.MeshStandardMaterial({transparent:true})});
const rig=createCarrier(palette,marks),scene=new T.Group();scene.add(rig.root);
const yard=createYard(scene,palette);
function pose(id,t){
  const state=sampleMotion(id,t);poseCarrier(rig,yard,state);scene.updateMatrixWorld(true);return state;
}
function near(a,b,epsilon=.00001){assert.ok(Math.abs(a-b)<epsilon,a+' 与 '+b);}
function world(object,local){return local.clone().applyMatrix4(object.matrixWorld);}
const point=new T.Vector3();
function bounds(object){return new T.Box3().setFromObject(object,true);}

test('两道接缝从侧壁延续到下折面，两侧截面镜像对齐',()=>{
  pose('static',0);
  const joint=rig.root.getObjectByName('双连接护带');
  for(const x of [2.125,2.46])for(const y of [2.42,2.84,3.42,4.02]){
    const depths=[];
    for(const side of [-1,1]){
      const outwardDepth=station=>{
        const ray=new T.Raycaster(new T.Vector3(station,y,side*4),new T.Vector3(0,0,-side));
        const hit=ray.intersectObject(joint,true)[0];
        assert.ok(hit,'接缝内必须有连续衬层');
        return hit.point.z*side;
      };
      const groove=outwardDepth(x),left=outwardDepth(x-.05),right=outwardDepth(x+.05);
      near(left,right);assert.ok(left-groove>.015,'接缝应落在两侧覆板之间');
      depths.push(groove);
    }
    near(depths[0],depths[1]);
  }
});

test('进站行程、两侧转向、三轴过线顺序及停车角标',()=>{
  const crossings=[];
  for(let i=0;i<=288;i++){
    const state=pose('arrival',i/24);
    for(const [k,x] of axleStations.entries())if(crossings[k]===undefined && state.x+x<=2.95)crossings[k]=i/24;
    for(const {tire,sign} of rig.gear.wheels){
      near(sign*tire.rotation.z*wheelRadius,state.distance);
      const rotation=tire.getWorldQuaternion(new T.Quaternion());
      // 正负侧局部轮轴变换到世界后给出同向的角速度。
      near(new T.Vector3(0,0,sign).applyQuaternion(rotation).z,1);
    }
  }
  assert.ok(crossings[0]<crossings[1] && crossings[1]<crossings[2]);
  near(sampleMotion('arrival',11).distance,sampleMotion('arrival',12).distance);
  const guard=rig.root.getObjectByName('护栏与车顶附件');
  near(bounds(guard).min.x,stopLine,.045);
  near(sampleMotion('arrival',1).distance,0);
});

function roadHeight(x){
  for(let i=1;i<bumpProfile.length;i++){
    const [a,y]=bumpProfile[i-1],[b,z]=bumpProfile[i];
    if(x>=a && x<=b)return y+(z-y)*(x-a)/(b-a);
  }
  return 0;
}
// 每个胎块顶点按极角分桶只留最外缘，独立于圆轮包络公式检查悬空和穿地。
function treadOutline(){
  const tread=rig.gear.wheels[1].tire.children.find(p=>p.isInstancedMesh);
  const pos=tread.geometry.getAttribute('position'),m=new T.Matrix4(),bins=new Map();
  for(let i=0;i<tread.count;i++){
    tread.getMatrixAt(i,m);
    for(let j=0;j<pos.count;j++){
      point.fromBufferAttribute(pos,j).applyMatrix4(m);
      const idx=Math.round(Math.atan2(point.y,point.x)*720/Math.PI);
      const radius=Math.hypot(point.x,point.y);
      if(radius>(bins.get(idx)?.r??0))bins.set(idx,{r:radius,x:point.x,y:point.y});
    }
  }
  return [...bins.values()];
}
test('越障全段的实际胎块接地、随轴轮眉净空和减震机构端点',context=>{
  const outline=treadOutline(),peaks=[0,0,0],peakTime=[0,0,0];
  let minGap=Infinity,maxGap=-Infinity;
  for(let i=0;i<=14*40;i++){
    const s=pose('crossing',i/40);
    for(const [idx,x] of axleStations.entries()){
      let gap=Infinity;
      const a=s.angles[idx],c=Math.cos(a),k=Math.sin(a);
      for(const p of outline){
        const wx=s.x+x+c*p.x-k*p.y,wy=wheelRadius+s.heights[idx]+k*p.x+c*p.y;
        gap=Math.min(gap,wy-roadHeight(wx));
      }
      minGap=Math.min(minGap,gap);maxGap=Math.max(maxGap,gap);
      if(s.heights[idx]>peaks[idx]){peaks[idx]=s.heights[idx];peakTime[idx]=s.t;}
      near(rig.gear.axles[idx].position.y,s.heights[idx]);
      // 向正上方射线，读取该轮实际轮眉下缘，与旋转中最高胎块比较。
      if(i%5===0){
        const ray=new T.Raycaster(new T.Vector3(s.x+x,wheelRadius+s.heights[idx],2.22),new T.Vector3(0,1,0));
        const hits=ray.intersectObject(rig.gear.axles[idx],true);
        assert.ok(hits.length && hits[0].distance>Math.max(...outline.map(p=>k*p.x+c*p.y))-.001);
      }
    }
    for(const link of rig.gear.struts){
      const fixed=world(rig.body,link.upper),moving=world(rig.root,link.lower).add(new T.Vector3(0,s.heights[link.axle],0));
      near(world(link.rod,new T.Vector3(0,-.5,0)).distanceTo(fixed),0);
      near(world(link.rod,new T.Vector3(0,.5,0)).distanceTo(moving),0);
      near(world(link.sleeve,new T.Vector3(0,-.5,0)).distanceTo(fixed),0);
    }
  }
  assert.ok(minGap>-.009 && maxGap<.012,'实测胎面净空 '+minGap+' 至 '+maxGap);
  context.diagnostic('实际胎块与障碍表面间隙 '+minGap.toFixed(5)+' 至 '+maxGap.toFixed(5)+' 模型单位；三轴峰值时刻 '+peakTime.join('、')+' 秒');
  for(const h of peaks)near(h,.255,.001);
  assert.ok(peakTime[1]-peakTime[0]>peakTime[2]-peakTime[1]);
  assert.equal(supportAt(3),0);
  near(sampleMotion('crossing',14).heave,0);near(sampleMotion('crossing',14).pitch,0);
});

test('尾壳真实开口、固定铰心、箱体支承与门扇扫掠净空',()=>{
  pose('unloading',0);
  const outer=rig.root.getObjectByName('运输货舱');
  const ray=new T.Raycaster(new T.Vector3(14,3.24,.16),new T.Vector3(-1,0,0));
  assert.ok(!ray.intersectObject(outer,true).some(hit=>hit.point.x>8),'门洞被尾壳封堵');
  const hinge=rig.freight.doors.map(p=>p.door.getWorldPosition(new T.Vector3()));
  const dockSurface=[];
  for(let k=0;k<25;k++)dockSurface.push(8.62+k*.174);
  for(let i=0;i<=18*24;i++){
    const s=pose('unloading',i/24),box=bounds(rig.freight.crate);
    near(box.min.y,floorLevel);
    assert.ok(box.max.y<3.90 && box.max.z<1.58 && box.min.z> -1.58);
    const supported=dockSurface.filter(x=>x>=box.min.x && x<=box.max.x);
    if(box.min.x<=8.525)supported.push(box.min.x,Math.min(8.525,box.max.x));
    assert.ok(Math.min(...supported)<=s.loadX && Math.max(...supported)>=s.loadX,'箱底失去承托');
    for(const [j,{door}] of rig.freight.doors.entries()){
      const leaf=bounds(door);
      near(door.getWorldPosition(point).distanceTo(hinge[j]),0);
      assert.ok(leaf.min.y>floorLevel,'门扇扫到滚筒台');
      assert.ok(!leaf.intersectsBox(box),'箱体接触门扇 '+s.t);
      if(s.doors[j]>.001)near(s.latch,1);
    }
  }
  const end=pose('unloading',18);
  near(end.latch,0);near(end.handle,0);near(end.loadX,11.68);
  near(end.doors[0]+end.doors[1],0);
});
test('各片段乱序拖动、片段切换和返回静态产生确定的世界矩阵',()=>{
  const parts=[rig.body,...rig.gear.wheels.map(w=>w.tire),rig.freight.crate,...rig.freight.doors.map(d=>d.handle),...Object.values(yard)];
  for(const id of Object.keys(clips)){
    const t=clips[id].duration*.52;pose(id,t);
    const matrices=parts.map(p=>p.matrixWorld.toArray());pose('tour',23.5);pose('arrival',9);pose('unloading',13);pose('crossing',4.3);pose(id,t);
    assert.deepEqual(parts.map(p=>p.matrixWorld.toArray()),matrices);
    assert.equal(rig.freight.crate.visible,id==='unloading'||id==='tour');
    for(const [name,g] of Object.entries(yard))assert.equal(g.visible,id===name||id==='tour');
  }
});

test('长镜头三轴逐次越障，停车后接货台横移对接，货箱连续移出',()=>{
  const peaks=axleStations.map(()=>({height:0,t:0}));
  let previous=sampleMotion('tour',0);
  for(let frame=0;frame<=clips.tour.duration*24;frame++){
    const s=sampleMotion('tour',frame/24);
    assert.ok(s.x<=previous.x && previous.x-s.x<.06);
    s.heights.forEach((h,i)=>{if(h>peaks[i].height)peaks[i]={height:h,t:s.t};});
    s.angles.forEach((a,i)=>assert.ok(a>=previous.angles[i] && a-previous.angles[i]<.07));
    if(s.t<22)near(s.dockOffsetZ,-5.7);
    if(s.t>=22)near(s.x,-14.7);
    if(s.t>=25.6)near(s.dockOffsetZ,0);
    if(s.t<26){near(s.handle,0);near(s.doors[0]+s.doors[1],0);}
    const cargo=sampleMotion('unloading',Math.max(0,s.t-26));
    assert.deepEqual(s.doors,cargo.doors);near(s.loadX,cargo.loadX);
    previous=s;
  }
  peaks.forEach(({height,t},i)=>{near(height,.255,.001);near(t,[10.08,13.23,15.04][i],.04);});
  pose('tour',13.2);
  const dock=bounds(yard.unloading);
  assert.ok(dock.max.z<bounds(rig.root).min.z,'车辆经过时接货台须避开车辆');
  pose('tour',36.0);
  const crate=bounds(rig.freight.crate),deck=bounds(yard.unloading);
  near(crate.min.y,deck.max.y,.001);
  assert.ok(crate.max.x<deck.max.x && crate.min.x>deck.min.x);
});

test('长镜头位置和注视点可乱序复现，整个轨迹及首尾速度连续',()=>{
  const sample=t=>{const shot=sampleTourCamera(sampleMotion('tour',t));return [...shot.eye,...shot.target];};
  let previous=sample(0),lastVelocity=previous.map(()=>0),peakAcceleration=0;
  const rate=120;
  for(let frame=1;frame<=clips.tour.duration*rate;frame++){
    const a=sample(frame/rate);
    const v=a.map((n,i)=>(n-previous[i])*rate);
    peakAcceleration=Math.max(peakAcceleration,...v.map((n,i)=>Math.abs(n-lastVelocity[i])*rate));
    assert.ok(a[1]>1.7 && a[2]>6 && Math.hypot(a[0]-a[3],a[2]-a[5])>14);
    assert.ok(Math.hypot(...v.slice(0,3))<4);
    previous=a;lastVelocity=v;
  }
  assert.ok(peakAcceleration<5,'峰值加速度 '+peakAcceleration);
  assert.ok(Math.max(...lastVelocity.map(Math.abs))<.02);
  const t=[0,10.1,17.3,23.9,31.2,40.7,45],samples=t.map(sample);
  for(const i of [5,1,6,0,3,2,4])assert.deepEqual(sample(t[i]),samples[i]);
});

