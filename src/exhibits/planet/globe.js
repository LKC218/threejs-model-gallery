import * as T from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import sphereBytes from './assets/1.fbx';
import { group, mesh } from './modules.js';

const tau=Math.PI*2;
const point=(lon,lat,r)=>[r*Math.cos(lat)*Math.sin(lon),r*Math.sin(lat),r*Math.cos(lat)*Math.cos(lon)];
const baseRadius=(r,lat)=>r-0.053*(1-Math.sin(lat)**8);
const vec=new T.Vector3();

function referenceMesh() {
  const imported=new FBXLoader().parse(sphereBytes.buffer.slice(sphereBytes.byteOffset,sphereBytes.byteOffset+sphereBytes.byteLength),'');
  imported.updateMatrixWorld(true);
  const original=imported.getObjectByName('pSphere6');
  const bounds=new T.Box3().setFromObject(original,true);
  const center=bounds.getCenter(new T.Vector3());
  const radius=bounds.getSize(new T.Vector3()).y/2;
  const raw=original.geometry.attributes.position;
  const pos=[],normals=[],uv=[];
  function subdivide(a,b,c,depth) {
    if(depth) {
      const ab=a.clone().add(b).normalize(),bc=b.clone().add(c).normalize(),ca=c.clone().add(a).normalize();
      subdivide(a,ab,ca,depth-1);subdivide(ab,b,bc,depth-1);
      subdivide(ca,bc,c,depth-1);subdivide(ab,bc,ca,depth-1);
      return;
    }
    const vertices=[a,b,c];
    const us=vertices.map(p=>Math.atan2(p.x,p.z)/tau+0.5);
    if(Math.max(...us)-Math.min(...us)>0.5) for(let j=0;j<3;j++) if(us[j]<0.5) us[j]++;
    vertices.forEach((p,j)=>{
      const latitude=Math.asin(T.MathUtils.clamp(p.y,-1,1));
      const r=baseRadius(radius,latitude);
      pos.push(p.x*r,p.y*r,p.z*r);
      normals.push(p.x,p.y,p.z); uv.push(us[j]*18,(latitude/Math.PI+0.5)*9);
    });
  }
  const direction=i=>new T.Vector3().fromBufferAttribute(raw,i).applyMatrix4(original.matrixWorld).sub(center).normalize();
  for(let i=0;i<raw.count;i+=3) subdivide(direction(i),direction(i+1),direction(i+2),2);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  return {geometry,radius,center};
}

// 每道包边包含沉入底层的边缘、圆角肩部和有高度的纸面。
function surface(parent,name,rows,columns,sample,mat) {
  const p=[],uv=[],indices=[];
  for(let i=0;i<=rows;i++) for(let j=0;j<=columns;j++) {
    const [lon,lat,r]=sample(i,j/columns);
    p.push(...point(lon,lat,r));
    uv.push((lon/tau+0.5)*18,(lat/Math.PI+0.5)*9);
    if(i<rows && j<columns) {
      const a=i*(columns+1)+j,b=a+columns+1;
      indices.push(a,a+1,b,a+1,b+1,b);
    }
  }
  const g=new T.BufferGeometry();
  g.setIndex(indices);g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  // 局部斑片按极坐标生成，整体检查绕序以保持纸面向外。
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  const k=(Math.floor(rows/2)*columns+Math.floor(columns/2))*6;
  a.fromArray(p,indices[k]*3);b.fromArray(p,indices[k+1]*3);c.fromArray(p,indices[k+2]*3);
  if(b.sub(a).cross(c.sub(a)).dot(a)<0) {
    for(let n=0;n<indices.length;n+=3) [indices[n+1],indices[n+2]]=[indices[n+2],indices[n+1]];
    g.setIndex(indices);
  }
  g.computeVertexNormals();
  const normal=g.attributes.normal;
  for(let i=0;i<=rows;i++) {
    const first=i*(columns+1),last=first+columns;
    vec.fromBufferAttribute(normal,first).add(new T.Vector3().fromBufferAttribute(normal,last)).normalize();
    normal.setXYZ(first,vec.x,vec.y,vec.z);normal.setXYZ(last,vec.x,vec.y,vec.z);
  }
  return mesh(parent,name,g,mat);
}
function belt(parent,name,r,lo,hi,height,mat) {
  const steps=36, rows=steps+4;
  surface(parent,name,rows,240,(i,t)=>{
    const lon=(t-0.5)*tau, bottom=lo(lon),top=hi(lon);
    const pad=0.012;
    let lat=T.MathUtils.lerp(bottom+pad,top-pad,T.MathUtils.clamp((i-2)/steps,0,1)),h=height;
    if(i===0||i===rows){lat=i===0?bottom:top;h=-0.007;}
    if(i===1||i===rows-1){lat=i===1?bottom+0.0038:top-0.0038;h=height*0.77;}
    return [lon,lat,Math.min(r,baseRadius(r,lat)+h)];
  },mat);
}
function patch(parent,name,r,shape,height,base,mat) {
  const rows=31;
  surface(parent,name,rows,160,(i,t)=>{
    const a=t*tau;
    const factor=i<29?i/29:[0.972,0.989,1][i-29];
    const [lon,lat]=shape(a,factor);
    const h=i===31?-0.005:i===30?height*0.76:height;
    return [lon,lat,Math.min(r,baseRadius(r,lat)+base+h)];
  },mat);
}
export function makeGlobe(m) {
  const {geometry,radius:r,center}=referenceMesh();
  const globe=group('星球纸层');
  mesh(globe,'FBX 球面细分基底',geometry,m.rose);
  const line=a=>-0.045-0.22*Math.sin(a)+0.092*Math.cos(2*a+0.5)-0.068*Math.sin(5*a+0.2)+0.035*Math.cos(8*a);
  const lower=a=>-0.59-0.19*Math.sin(a+0.18)+0.055*Math.cos(4*a+0.7);
  belt(globe,'环绕球背的莓红波带',r,lower,line,0.034,m.belt);
  belt(globe,'南半球深色纸带',r,a=>-1.29+0.07*Math.sin(3*a),a=>lower(a)+0.009,0.022,m.south);
  const island=(cx,cy,rx,ry,warp=0)=> (a,f)=>{
    const s=1+warp*(0.13*Math.cos(3*a+0.5)+0.085*Math.sin(5*a));
    return [cx+rx*f*s*Math.cos(a),cy+ry*f*s*Math.sin(a)-0.15*warp*f*Math.cos(a)];
  };
  patch(globe,'北部浅粉纸岛',r,island(-0.76,0.578,0.95,0.292,1),0.031,0,m.blush);
  patch(globe,'浅纸层上椭圆斑',r,island(-0.428,0.548,0.15,0.061),0.014,0.031,m.spot);
  patch(globe,'右侧蜜桃纸岛',r,island(1.39,0.50,0.53,0.33,0.7),0.025,0,m.peach);
  patch(globe,'背面浅粉纸岛',r,island(2.92,0.46,0.73,0.24,0.85),0.031,0,m.blush);
  globe.userData={source:'1.fbx / pSphere6',radius:r,center:center.toArray()};
  return globe;
}


