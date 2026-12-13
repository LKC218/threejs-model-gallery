import * as T from 'three';
import {DRAWER_TRAVEL} from '../../src/exhibits/planet/motion.js';

// 所有球面三角形都位于这个支撑平面以下。沿滑轨平移不改变任何顶点的柜内高度。
export async function checkCabinetSeat(page){
  return page.evaluate(()=>{
    const {globe,cabinet,world}=planetInspection.planet;
    world.updateMatrixWorld(true);
    const inv=cabinet.matrixWorld.clone().invert(),v=cabinet.position.clone();
    let highest=-Infinity,point,lowest=Infinity;
    function scan(root,visit){
      root.traverse(o=>{
        if(!o.isMesh)return;
        const m=inv.clone().multiply(o.matrixWorld),p=o.geometry.attributes.position;
        for(let i=0;i<p.count;i++)visit(v.fromBufferAttribute(p,i).applyMatrix4(m),o);
      });
    }
    scan(globe,v=>{if(v.y>highest){highest=v.y;point=v.toArray();}});
    for(const n of ['上抽屉滑轨','下抽屉滑轨'])scan(cabinet.getObjectByName(n),v=>{lowest=Math.min(lowest,v.y);});
    return {seat:highest,support:point,drawerClearance:lowest-highest};
  });
}

// 将滑轨沿 Z 的完整位移作为一个时间区间，逐轴收紧两三角形可能相交的区间。
function sweptHit(moving,fixed,travel){
  const intervals={lo:0,hi:1};
  function separates(axis){
    if(axis.lengthSq()<1e-16)return false;
    const a=moving.points.map(p=>p.dot(axis)),b=fixed.points.map(p=>p.dot(axis));
    const lo=Math.min(...b)-Math.max(...a),hi=Math.max(...b)-Math.min(...a),speed=travel*axis.z;
    if(Math.abs(speed)<1e-11)return lo>1e-9 || hi< -1e-9;
    intervals.lo=Math.max(intervals.lo,Math.min(lo/speed,hi/speed));
    intervals.hi=Math.min(intervals.hi,Math.max(lo/speed,hi/speed));
    return intervals.lo>intervals.hi+1e-9;
  }
  const scratch=new T.Vector3();
  if(separates(moving.normal)||separates(fixed.normal))return false;
  for(const a of moving.edges){
    if(separates(scratch.crossVectors(moving.normal,a)))return false;
    for(const b of fixed.edges)if(separates(scratch.crossVectors(a,b)))return false;
  }
  for(const b of fixed.edges)if(separates(scratch.crossVectors(fixed.normal,b)))return false;
  return true;
}
export async function checkDrawers(page){
  const data=await page.evaluate(()=>{
    const cabinet=planetInspection.planet.cabinet,v=cabinet.position.clone(),out=[];
    cabinet.updateWorldMatrix(true,true);
    const inverse=cabinet.matrixWorld.clone().invert();
    cabinet.traverse(o=>{
      if(!o.isMesh)return;
      const points=[],rail=o.parent===cabinet?'':o.parent.name,m=inverse.clone().multiply(o.matrixWorld);
      const p=o.geometry.attributes.position;
      for(let i=0;i<p.count;i++){
        v.fromBufferAttribute(p,i).applyMatrix4(m);if(rail)v.z-=o.parent.position.z;
        points.push(...v.toArray());
      }
      out.push({rail,name:o.name,points,index:o.geometry.index?Array.from(o.geometry.index.array):null});
    });
    return out;
  });
  const parts=data.map(o=>{
    const points=[];
    for(let i=0;i<o.points.length;i+=3)points.push(new T.Vector3().fromArray(o.points,i));
    const indices=o.index??points.map((_,i)=>i),tris=[];
    for(let i=0;i<indices.length;i+=3){
      const pts=indices.slice(i,i+3).map(k=>points[k]);
      const edges=pts.map((p,j)=>pts[(j+1)%3].clone().sub(p));
      const normal=edges[0].clone().cross(edges[1]);if(normal.lengthSq()<1e-16)continue;
      tris.push({points:pts,edges,normal,box:new T.Box3().setFromPoints(pts)});
    }
    return {rail:o.rail,name:o.name,tris,box:new T.Box3().setFromPoints(points)};
  });
  const hits=[];
  for(const moving of parts.filter(p=>p.rail)){
    for(const fixed of parts.filter(p=>!p.rail||p.rail!==moving.rail)){
      // 两层抽屉各自运动时，以相对行程 [-行程,+行程] 覆盖任意开合组合。
      const from=fixed.rail?-DRAWER_TRAVEL:0,travel=DRAWER_TRAVEL-from;
      const sweep=b=>{const c=b.clone();c.min.z+=from;c.max.z+=DRAWER_TRAVEL;return c;};
      if(!sweep(moving.box).intersectsBox(fixed.box))continue;
      let collided=false;
      for(const a of moving.tris){
        const box=sweep(a.box);if(!box.intersectsBox(fixed.box))continue;
        const start=from?{...a,points:a.points.map(p=>p.clone().add(new T.Vector3(0,0,from)))}:a;
        if(fixed.tris.some(b=>box.intersectsBox(b.box)&&sweptHit(start,b,travel))){collided=true;break;}
      }
      if(collided)hits.push([moving.rail,moving.name,fixed.name]);
    }
  }
  return hits;
}
