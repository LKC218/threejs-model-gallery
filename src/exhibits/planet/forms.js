import * as T from 'three';

// 同一条圆角矩形轮廓依次经过右上、左上、左下、右下四角。
function cornerPoint(corner,angle,w,h,r) {
  const sx=corner===0 || corner===3?1:-1,sy=corner<2?1:-1;
  return [sx*(w/2-r)+r*Math.cos(angle),sy*(h/2-r)+r*Math.sin(angle)];
}
function geometry(positions,uv,indices) {
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}

export function frameRail(side) {
  const pos=[],uv=[],indices=[];
  const profile=[
    [0.04,-0.143],[0.012,-0.131],[0,-0.102],[0,0.102],[0.006,0.125],
    [0.021,0.145],[0.048,0.154],[0.197,0.154],[0.226,0.147],
    [0.243,0.126],[0.247,0.10],[0.247,-0.103],[0.238,-0.133],[0.213,-0.143]
  ];
  const arcSteps=6,n=2*(arcSteps+1);
  for (let j=0;j<profile.length;j++) {
    const [inset,z]=profile[j];
    for(let i=0;i<n;i++) {
      const end=i>arcSteps,corner=(side+Number(end))%4;
      const k=end?i-arcSteps-1:i;
      const theta=corner*Math.PI/2+(end?0:Math.PI/4)+k*Math.PI/(4*arcSteps);
      const [x,y]=cornerPoint(corner,theta,3.26-2*inset,2.34-2*inset,Math.max(0.04,0.17-inset));
      // 斜拼线的浅槽仅压低接缝处的正面，木条两侧共用实际轮廓。
      const seam=(i===0 || i===n-1) && z>0.14?0.012:0;
      pos.push(x*(1+0.025*y/1.17),y,z-seam);
      uv.push((side%2?y:x)*0.55,(side%2?x:y)*2);
      if(i<n-1){
        const a=j*n+i,b=((j+1)%profile.length)*n+i;
        indices.push(a,a+1,b,a+1,b+1,b);
      }
    }
  }
  return geometry(pos,uv,indices);
}

export function safeCase() {
  // 向前绕过箱肩，再向内折入门洞，末端封住门后内壁。
  const rings=[
    [-0.76,1.59,1.84,0.10],[-0.749,1.67,1.92,0.12],[-0.711,1.737,1.982,0.134],
    [-0.655,1.764,2.008,0.14],[-0.34,1.777,2.014,0.142],[0.49,1.779,2.015,0.142],
    [0.64,1.77,2.007,0.139],[0.699,1.751,1.989,0.132],[0.743,1.70,1.94,0.116],
    [0.758,1.644,1.89,0.097],[0.758,1.398,1.639,0.053],[0.753,1.371,1.614,0.048],
    [0.736,1.357,1.60,0.044],[0.688,1.357,1.60,0.044]
  ];
  const pos=[],uv=[],indices=[],n=36;
  for(const [z,w,h,r] of rings){
    for(let i=0;i<n;i++){
      const corner=Math.floor(i/9),theta=(corner+(i%9)/8)*Math.PI/2;
      const [x,y]=cornerPoint(corner,theta,w,h,r);
      pos.push(x*(1+0.021*y),y,z);
      uv.push((x+0.34*z)*0.64,y*0.5+0.21*z);
    }
  }
  for(let j=0;j<rings.length-1;j++) for(let i=0;i<n;i++){
    const a=j*n+i,b=j*n+(i+1)%n;
    indices.push(a,b,a+n,b,b+n,a+n);
  }
  const back=pos.length/3, pocket=back+1;
  pos.push(0,0,rings[0][0],0,0,rings.at(-1)[0]);uv.push(0.5,0.5,0.5,0.5);
  const last=(rings.length-1)*n;
  for(let i=0;i<n;i++){
    const next=(i+1)%n;
    indices.push(back,next,i,pocket,last+i,last+next);
  }
  const g=geometry(pos,uv,indices);
  // 长侧板与圆角弧段的采样间距差别很大，按截面切线求法线可避免平面出现三角形明暗块。
  const normals=g.attributes.normal;
  for(let j=0;j<rings.length;j++)for(let i=0;i<n;i++){
    const k=j*n+i,corner=Math.floor(i/9),theta=(corner+(i%9)/8)*Math.PI/2;
    const point=new T.Vector3().fromArray(pos,3*k);
    let normal;
    if(j===0 || j===rings.length-1)normal=new T.Vector3(0,0,j===0?-1:1);
    else {
      const before=new T.Vector3().fromArray(pos,3*(k-n));
      const after=new T.Vector3().fromArray(pos,3*(k+n));
      const along=after.sub(point).normalize().add(point.clone().sub(before).normalize());
      const perimeter=new T.Vector3(-Math.sin(theta)*(1+0.021*point.y)+0.021*point.x*Math.cos(theta)/(1+0.021*point.y),Math.cos(theta),0);
      normal=perimeter.cross(along).normalize();
    }
    normals.setXYZ(k,normal.x,normal.y,normal.z);
  }
  // 门洞最后一圈和内壁采用深色漆，箱肩与门框保持相同蓝漆。
  const reveal=(rings.length-2)*n*6;
  const outer=indices.slice(0,reveal),inner=indices.slice(reveal,(rings.length-1)*n*6);
  for(let i=0;i<n;i++) {
    const k=(rings.length-1)*n*6+i*6;
    outer.push(...indices.slice(k,k+3));inner.push(...indices.slice(k+3,k+6));
  }
  g.setIndex([...outer,...inner]);
  g.addGroup(0,outer.length,0);g.addGroup(outer.length,inner.length,1);
  return g;
}

export function turnedDial() {
  // 半径、轴向高度、到下一个采样点的材质。整个截面共用环向顶点。
  const profile=[
    [0,0,0],[0.430,0,0],[0.461,0.008,0],[0.473,0.024,1],[0.472,0.044,1],
    [0.461,0.058,1],[0.451,0.062,1],[0.442,0.055,2],[0.429,0.054,2],
    [0.327,0.055,2],[0.302,0.062,2],[0.293,0.074,3],[0.285,0.096,3],
    [0.264,0.160,3],[0.235,0.226,3],[0.215,0.252,3],[0.205,0.260,4],
    [0.195,0.263,4],[0.166,0.266,4],[0,0.266,4]
  ];
  const g=new T.LatheGeometry(profile.map(([radius,depth])=>new T.Vector2(radius,depth)),64);
  const src=g.index.array,buckets=[[],[],[],[],[]],segments=profile.length-1;
  for(let k=0;k<src.length;k+=6){
    const material=profile[(k/6)%segments][2];
    buckets[material].push(...src.slice(k,k+6));
  }
  const index=[];
  for(const [material,triangles] of buckets.entries()){
    g.addGroup(index.length,triangles.length,material);index.push(...triangles);
  }
  g.setIndex(index);g.rotateX(Math.PI/2);
  // 端面使用平面纹理坐标，旋转时能看到很轻的方向性磨纹。
  const p=g.attributes.position,uv=g.attributes.uv;
  for(let i=0;i<p.count;i++)uv.setXY(i,0.5+p.getX(i),0.5+p.getY(i));
  return g;
}

export function cabinetShell(w,h,d,t){
  // 从一侧屉口沿整个柜背折回另一侧，背面只有顶盖下方的接缝。
  const half=w/2,depth=d/2,corner=0.10;
  const shape=new T.Shape();
  shape.moveTo(-half,-depth);
  shape.lineTo(-half,depth-corner);shape.quadraticCurveTo(-half,depth,-half+corner,depth);
  shape.lineTo(half-corner,depth);shape.quadraticCurveTo(half,depth,half,depth-corner);
  shape.lineTo(half,-depth);shape.lineTo(half-t,-depth);
  shape.lineTo(half-t,depth-t);shape.lineTo(-half+t,depth-t);
  shape.lineTo(-half+t,-depth);shape.closePath();
  const g=new T.ExtrudeGeometry(shape,{depth:h-0.055,bevelThickness:0.027,bevelSize:0.019,bevelSegments:4,curveSegments:8});
  g.rotateX(-Math.PI/2);g.translate(0,0.027,0);
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++)p.setX(i,p.getX(i)*(0.966+0.034*p.getY(i)/h));
  g.computeVertexNormals();
  return g;
}
