import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function mesh(parent, name, geometry, material) {
  const part = new T.Mesh(geometry, material);
  part.name = name;
  part.castShadow = part.receiveShadow = true;
  parent.add(part);
  return part;
}

export function block(parent, name, center, size, material, bevel = 0.025) {
  const [x, y, z] = size;
  const radius = Math.min(bevel, x / 3, y / 3, z / 3);
  const geometry = radius > 0 ? new RoundedBoxGeometry(x,y,z,1,radius) : new T.BoxGeometry(x,y,z);
  const part = mesh(parent,name,geometry,material);
  part.position.set(...center);
  return part;
}

export function cylinder(parent,name,a,b,r,mat,segments=16) {
  const start = new T.Vector3(...a), end = new T.Vector3(...b);
  const axis = end.clone().sub(start);
  const part = mesh(parent,name,new T.CylinderGeometry(r,r,axis.length(),segments),mat);
  part.position.copy(start).lerp(end,0.5);
  part.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());
  return part;
}

// 以直线和圆滑转角连接折弯管，长边保持平直。
export function pipe(parent,name,points,r,mat,corner=0.14,closed=false) {
  const v = points.map(p=>new T.Vector3(...p));
  const path = new T.CurvePath();
  let cursor;
  for (let i=0;i<v.length;i++) {
    const p=v[i];
    if (!closed && i===0) { cursor=p; continue; }
    if (!closed && i===v.length-1) { path.add(new T.LineCurve3(cursor,p)); break; }
    const before=v[(i+v.length-1)%v.length], after=v[(i+1)%v.length];
    const inset=Math.min(corner,p.distanceTo(before)*0.4,p.distanceTo(after)*0.4);
    const a=p.clone().addScaledVector(before.clone().sub(p).normalize(),inset);
    const b=p.clone().addScaledVector(after.clone().sub(p).normalize(),inset);
    if (cursor) path.add(new T.LineCurve3(cursor,a));
    path.add(new T.QuadraticBezierCurve3(a,p,b));
    cursor=b;
    if (closed && i===v.length-1) path.add(new T.LineCurve3(cursor,path.curves[0].getPoint(0)));
  }
  // 逐段采样保留短圆角，避免长直段吞掉拐弯处的细分。
  const rings=[];
  for (const curve of path.curves) {
    const samples=curve.getPoints(curve.isLineCurve3 ? 1 : 8);
    rings.push(...(rings.length?samples.slice(1):samples));
  }
  const axis=new T.CatmullRomCurve3(rings,false,'centripetal',0);
  const g=new T.TubeGeometry(axis,Math.max(40,Math.ceil(path.getLength()*22)),r,12,closed);
  return mesh(parent,name,g,mat);
}

// 各站位以八边形截面放样，硬边法线独立；后舱涂装沿全车纵向坐标连续。
export function shell(parent,name,sections,mat,opening=null) {
  const positions=[],uv=[];
  const rings=sections.map(([x,b,t,w,upper=0.18,lower=0.22,drop=upper,rise=lower])=>
    [[-w+upper,t],[w-upper,t],[w,t-drop],[w,b+rise],[w-lower,b],[-w+lower,b],[-w,b+rise],[-w,t-drop]]
      .map(([z,y])=>[x,y,z]));
  function tri(a,b,c) {
    for (const p of [a,b,c]) {
      positions.push(...p);
      uv.push((p[0]-2.35)/6.4,(p[1]-1.85+Math.max(0,2.05-Math.abs(p[2]))*0.32)/3.35);
    }
  }
  for(let i=0;i<rings.length-1;i++) for(let j=0;j<8;j++) {
    const k=(j+1)%8, a=rings[i], b=rings[i+1];
    tri(a[j],a[k],b[k]); tri(a[j],b[k],b[j]);
  }
  const first=rings[0],last=rings.at(-1);
  for(let i=1;i<7;i++) {
    tri(first[0],first[i+1],first[i]);
    if(!opening) tri(last[0],last[i],last[i+1]);
  }
  if(opening){
    const [bottom,top,width]=opening,x=last[0][0],c=.025;
    const inner=[[-width+c,top],[width-c,top],[width,top-c],[width,bottom+c],
      [width-c,bottom],[-width+c,bottom],[-width,bottom+c],[-width,top-c]].map(([z,y])=>[x,y,z]);
    for(let i=0;i<8;i++){
      const j=(i+1)%8;tri(last[i],last[j],inner[j]);tri(last[i],inner[j],inner[i]);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.computeVertexNormals();
  return mesh(parent,name,g,mat);
}

export function sidePlate(parent,name,outline,z,depth,material,bevel=0.018) {
  const shape=new T.Shape(outline.map(([x,y])=>new T.Vector2(x,y)));
  const geometry=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:bevel>0,bevelSegments:1,
    steps:1,bevelSize:bevel,bevelThickness:bevel});
  const p=mesh(parent,name,geometry,material);
  p.position.z=z;
  return p;
}

// 同一总成内合批共享材质的静态表面，保留总成层级、轮组和独立实例。
export function batchSurfaces(group) {
  const batches=new Map();
  for (const child of [...group.children]) {
    if (!child.isMesh || child.isInstancedMesh || child.material.transparent || Array.isArray(child.material)) continue;
    child.updateMatrix();
    const g=child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
    g.clearGroups();
    for (const key of Object.keys(g.attributes)) if(!['position','normal','uv'].includes(key)) g.deleteAttribute(key);
    g.applyMatrix4(child.matrix);
    const batch=batches.get(child.material)??[];
    batch.push(g); batches.set(child.material,batch);
    group.remove(child);
    child.geometry.dispose();
  }
  for(const [material,parts] of batches) {
    const merged=mergeGeometries(parts);
    mesh(group,material.name,merged,material);
    parts.forEach(p=>p.dispose());
  }
}

