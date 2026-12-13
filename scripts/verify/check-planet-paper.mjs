import * as T from 'three';
import assert from 'node:assert/strict';

function triangles({coords,indices}) {
  const vertices=[];
  for(let i=0;i<coords.length;i+=3)vertices.push(new T.Vector3().fromArray(coords,i));
  const result=[];
  for(let i=0;i<(indices?.length??vertices.length);i+=3){
    const tri=new T.Triangle(...[i,i+1,i+2].map(k=>vertices[indices?indices[k]:k]));
    result.push({tri,box:new T.Box3().setFromPoints([tri.a,tri.b,tri.c])});
  }
  return {vertices,faces:result};
}
const ray=new T.Ray(),direction=new T.Vector3(),hit=new T.Vector3();
function crosses(a,b){
  if(!a.box.intersectsBox(b.box))return false;
  for(const [cut,target] of [[a.tri,b.tri],[b.tri,a.tri]]){
    for(const [start,end] of [[cut.a,cut.b],[cut.b,cut.c],[cut.c,cut.a]]){
      direction.subVectors(end,start);
      const length=direction.length();
      if(length<1e-9)continue;
      ray.set(start,direction.divideScalar(length));
      if(ray.intersectTriangle(target.a,target.b,target.c,false,hit) && hit.distanceTo(start)<=length+1e-8)return true;
    }
  }
  return false;
}

export async function checkBoardNotes(page){
  const papers=await page.evaluate(()=>{
    const {board}=planetInspection.planet, v=board.position.clone();
    board.updateWorldMatrix(true,true);
    return [1,2,3,4].map(i=>{
      const paper=board.getObjectByName('便签与图钉'+i).getObjectByName('微卷便签'),p=paper.geometry.attributes.position;
      const coords=[];
      for(let j=0;j<p.count;j++)coords.push(...v.fromBufferAttribute(p,j).applyMatrix4(paper.matrixWorld).toArray());
      return {coords};
    });
  });
  const faces=papers.map(data=>triangles(data).faces);
  for(let i=0;i<faces.length;i++)for(let j=i+1;j<faces.length;j++){
    assert.ok(!faces[i].some(a=>faces[j].some(b=>crosses(a,b))),'便签相交 '+(i+1)+' / '+(j+1));
  }
}

export async function checkPlanetPaper(page){
  const snapshot=await page.evaluate(()=>{
    const {planet,camera}=window.planetInspection;
    planet.world.updateMatrixWorld(true);
    const v=camera.position.clone();
    function extract(part){
      const coords=[],p=part.geometry.attributes.position;
      for(let i=0;i<p.count;i++)coords.push(...v.fromBufferAttribute(p,i).applyMatrix4(part.matrixWorld).toArray());
      return {name:part.name,coords,indices:part.geometry.index?Array.from(part.geometry.index.array):null};
    }
    const modules=[];
    for(const g of [planet.cabinet,planet.safe,planet.board])g.traverse(o=>{if(o.isMesh)modules.push(extract(o));});
    const material=planet.ribbon.material;
    let paperMeshes=0;
    planet.world.traverse(o=>{if(o.isMesh && o.material?.name===material.name)paperMeshes++;});
    const drawer=planet.cabinet.getObjectByName('上抽屉滑轨');
    return {modules,paper:extract(planet.ribbon),radius:planet.globe.userData.radius,paperMeshes,
      drawerMatrix:drawer.matrixWorld.toArray()};
  });
  assert.equal(snapshot.paperMeshes,1);
  const {vertices,faces}=triangles(snapshot.paper);
  const modules=snapshot.modules.map(data=>{
    const {vertices,faces}=triangles(data);
    return {name:data.name,box:new T.Box3().setFromPoints(vertices),faces};
  });
  const origin=new T.Vector3(),near=new T.Vector3();
  const minOffset=surface=>Math.min(...surface.map(f=>f.tri.closestPointToPoint(origin,near).length()-snapshot.radius));
  const clearance=minOffset(faces);
  assert.ok(clearance>0,'纸面进入了球体尺寸包络，净距 '+clearance);
  const safeContact=minOffset(modules.find(m=>m.name==='圆肩与内凹门洞').faces);
  const doorClearance=minOffset(modules.find(m=>m.name==='内嵌门板').faces);
  assert.ok(safeContact< -0.053 && safeContact> -0.52 && doorClearance>0,'保险箱接触或门板净距异常');

  const manifold=new Map(),index=snapshot.paper.indices;
  for(let i=0;i<index.length;i+=3)for(const [a,b] of [[index[i],index[i+1]],[index[i+1],index[i+2]],[index[i+2],index[i]]]){
    const key=Math.min(a,b)+','+Math.max(a,b);
    const edge=manifold.get(key)??{count:0,orientation:0};
    edge.count++;edge.orientation+=a<b?1:-1;manifold.set(key,edge);
  }
  for(const edge of manifold.values())assert.ok(edge.count===2 && edge.orientation===0,'纸带存在开缝或反向面');
  assert.equal(vertices.length-manifold.size+faces.length,2);
  const segments=[],widths=[];
  let minAlignment=1,prevAxis;
  for(let i=0;i<vertices.length;i+=4){
    const edge=vertices[i+1].clone().sub(vertices[i]);
    widths.push(edge.length());
    assert.ok(Math.abs(vertices[i].distanceTo(vertices[i+3])-0.024)<1e-5);
    const axis=edge.normalize();
    if(prevAxis)minAlignment=Math.min(minAlignment,prevAxis.dot(axis));prevAxis=axis;
    if(i+4>=vertices.length)continue;
    const stripFaces=faces.slice(i*2,i*2+8);
    if(i===0)stripFaces.push(...faces.slice(-4,-2));
    if(i+8===vertices.length)stripFaces.push(...faces.slice(-2));
    segments.push({box:new T.Box3().setFromPoints(vertices.slice(i,i+8)),faces:stripFaces});
  }
  const body=widths.slice(0,-6),tip=widths.slice(-6);
  assert.ok(body.every(w=>Math.abs(w-1.05)<1e-5),'等宽纸身宽度异常');
  assert.ok(tip.every((w,i)=>w<(i?tip[i-1]:1.05)) && Math.abs(tip.at(-1)-0.9)<1e-5,'纸尾两角的圆弧裁切异常');
  assert.ok(minAlignment>0.98,'连续截面出现急转或翻转');
  for(const [i,s] of segments.entries()){
    for(const m of modules){
      if(s.box.intersectsBox(m.box))for(const tri of m.faces)if(s.box.intersectsBox(tri.box)){
        assert.ok(!s.faces.some(f=>crosses(f,tri)),'纸带第 '+i+' 段穿过'+m.name);
      }
    }
    for(let j=i+2;j<segments.length;j++){
      const other=segments[j];
      if(s.box.intersectsBox(other.box))
        assert.ok(!s.faces.some(a=>other.faces.some(b=>crosses(a,b))),'纸带自交 '+i+' / '+j);
    }
  }
  const head=vertices[0].clone().lerp(vertices[2],0.5).applyMatrix4(new T.Matrix4().fromArray(snapshot.drawerMatrix).invert());
  assert.ok(Math.abs(head.x)<0.01 && head.y<0.2 && head.y> -0.22 && head.z<0.79 && head.z> -0.62);
  const tail=vertices.at(-1).clone().lerp(vertices.at(-3),0.5);
  assert.ok(tail.x<0 && tail.y<0 && tail.z>0,'纸尾应位于主视角左下前方');
  return {sections:widths.length,width:widths[0],clearance,minAlignment,safeContact,doorClearance};
}
