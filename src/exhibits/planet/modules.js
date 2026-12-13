import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { frameRail,safeCase,turnedDial,cabinetShell } from './forms.js';

export function group(name, parent) {
  const g = new T.Group();
  g.name = name;
  parent?.add(g);
  return g;
}
export function mesh(parent, name, geometry, material, x=0, y=0, z=0) {
  const part = new T.Mesh(geometry, material);
  part.name = name;
  part.position.set(x,y,z);
  part.castShadow = part.receiveShadow = true;
  parent.add(part);
  return part;
}
function box(parent, name, w,h,d, material, x,y,z, radius=0.035) {
  const geo = new RoundedBoxGeometry(w,h,d,2,radius);
  // 让木纹沿纵向木条的长边延伸。
  if (material.map && h > 1.6*w) {
    const uv=geo.attributes.uv;
    for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getY(i),uv.getX(i));
  }
  return mesh(parent,name,geo,material,x,y,z);
}
function beam(parent,name,start,end,w,d,mat) {
  const a=new T.Vector3(...start), b=new T.Vector3(...end), delta=b.clone().sub(a);
  const center=a.clone().lerp(b,0.5);
  const bar=box(parent,name,w,delta.length(),d,mat,...center.toArray(),0.025);
  bar.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
  return bar;
}

// 用闭合截面生成有厚度的纸，正面、背面和两侧都有几何。
export function paperStrip(parent,name,steps,width,thickness,at,material) {
  const pos=[], uv=[], indices=[];
  for (let j=0;j<=steps;j++) {
    const t=j/steps;
    for (const [across,face] of [[-1,1],[1,1],[1,-1],[-1,-1]]) {
      pos.push(...at(t,across*width/2,face*thickness/2));
      uv.push((across+1)/2,t*2.5);
    }
    if (j===steps) continue;
    for(let e=0;e<4;e++) {
      const a=j*4+e,b=j*4+(e+1)%4;
      indices.push(a,b,b+4,a,b+4,a+4);
    }
  }
  indices.push(0,2,1,0,3,2);
  const k=steps*4;
  indices.push(k,k+1,k+2,k,k+2,k+3);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const twoSided=material.clone();
  twoSided.side=T.DoubleSide;
  // 纸张很薄，两面照明按纸面朝向计算，边带单独留硬边。
  const flat=geo.toNonIndexed();
  flat.computeVertexNormals();
  geo.dispose();
  return mesh(parent,name,flat,twoSided);
}

export function makeBoard(m, footHeight=()=>0) {
  const board=group('木质留言板');
  // 三条正面可见的木料与向后张开的支撑分别搭建。
  for (const s of [-1,1]) {
    beam(board,'前支脚'+s,[s*1.105,footHeight(s*1.105,0.05),0.05],[s*0.70,2.74,-0.49],0.38,0.29,m.wood);
  }
  beam(board,'后撑脚',[0,footHeight(0,-1.04),-1.04],[0,2.89,-0.39],0.37,0.27,m.wood);
  beam(board,'背面中央立柱',[0,footHeight(0,-0.07),-0.07],[0,3.8,-0.48],0.35,0.25,m.wood);
  box(board,'后撑横档',1.67,0.16,0.16,m.wood,0,2.4,-0.58);
  const frame=group('板面',board);
  frame.position.set(0,2.13,0.035);
  frame.rotation.x=-0.095;
  for(const [name,w,h,d,z] of [['背板',2.91,2.03,0.1,-0.098],['软木芯',2.90,2.00,0.13,0.001]]){
    const panel=box(frame,name,w,h,d,m.cork,0,0,z);
    const vertices=panel.geometry.attributes.position;
    for(let i=0;i<vertices.count;i++)vertices.setX(i,vertices.getX(i)*(1+0.025*vertices.getY(i)/1.17));
  }
  const names=['上框','左框','下框','右框'];
  for(const [side,name] of names.entries())mesh(frame,name,frameRail(side),m.wood,0,0,0.022);
  box(frame,'前凸木托',3.52,0.30,0.55,m.lightWood,0,-1.16,0.12,0.065);
  const notes=[
    [0,-0.70,0.23,0.72,0.89,0.065,0.158],
    [1,-0.21,0.36,0.51,0.59,0.08,0.113],
    [2,0.86,0.40,0.52,0.56,-0.065,0.12],
    [3,0.7,-0.42,0.76,0.52,0.04,0.12]
  ];
  for (const [i,x,y,w,h,twist,z] of notes) {
    const note=group('便签与图钉'+(i+1),frame);
    note.position.set(x,y,z); note.rotation.z=twist;
    const curl=i===0 || i===3?0.115:0.028;
    paperStrip(note,'微卷便签',20,w,0.012,(t,a,b)=>
      [a,(t-0.5)*h,0.007+curl*(1-t)**2*(0.55+0.86*a/w)+b],m.notes[i]);
    const pin=mesh(note,'圆头图钉',new T.SphereGeometry(0.073,16,12),m.pin,0,0.34*h,0.066);
    pin.scale.set(1,1,0.86);
  }
  return board;
}

export function makeSafe(m) {
  const safe=group('蓝色保险箱');
  mesh(safe,'圆肩与内凹门洞',safeCase(),[m.safe,m.gap]);
  const hinge=group('门铰轴',safe);
  hinge.position.set(-0.65,0,0.714);
  const door=box(hinge,'内嵌门板',1.312,1.553,0.045,m.door,0.65,0,0,0.042);
  const p=door.geometry.attributes.position;
  for(let i=0;i<p.count;i++)p.setX(i,p.getX(i)*(1+0.021*p.getY(i)));
  for (const y of [-0.435,0.435]) {
    const knuckle=new T.LatheGeometry([[0,-0.15],[0.045,-0.15],[0.057,-0.139],[0.060,-0.122],
      [0.060,0.122],[0.057,0.139],[0.045,0.15],[0,0.15]].map(v=>new T.Vector2(...v)),32);
    mesh(hinge,'圆头铰链节',knuckle,m.safe,-0.005,y,0.045);
  }
  const dial=group('旋钮轴',hinge);
  dial.position.set(0.65,0,0.021);
  mesh(dial,'连续车削旋钮',turnedDial(),[m.gap,m.metal,m.plate,m.dial,m.dialFace]);
  return safe;
}

export function makeCabinet(m,{extension=0.60}={}) {
  const cabinet=group('双层抽屉柜');
  const w=2.33,h=1.84,d=1.91,t=0.135;
  mesh(cabinet,'一体柜背和侧板',cabinetShell(w,h-0.20,d,t),m.cabinet);
  box(cabinet,'顶板',w+0.068,0.208,d+0.085,m.cabinet,0,h-0.104,0,0.054);
  box(cabinet,'底板',(w-2*t)*0.978,t,d-t,m.cabinet,0,t/2,t/2,0.034);
  box(cabinet,'中间隔板',w-2*t,0.075,d-0.24,m.inside,0,0.885,-0.055);
  for (const upper of [false,true]) {
    const drawer=group(upper?'上抽屉滑轨':'下抽屉滑轨',cabinet);
    drawer.position.set(0,upper?1.282:0.493,upper?extension:0);
    const depth=upper?1.59:1.515,front=d/2-(upper?0.075:0.15),height=upper?0.654:0.657;
    // 外壳挤出时的倒角也占用柜口空间，两边各留 0.023 的滑动间隙。
    const opening=w-2*(t+0.019);
    const taperAt=y=>0.966+0.034*y/(h-0.20);
    const width=opening*taperAt(drawer.position.y)-0.046;
    const face=box(drawer,'屉面',width,height,0.167,upper?m.drawer:m.lowerDrawer,0,0,front,0.047);
    const p=face.geometry.attributes.position;
    for(let i=0;i<p.count;i++){
      const rowWidth=opening*taperAt(drawer.position.y+p.getY(i))-0.046;
      p.setX(i,p.getX(i)*rowWidth/width);
    }
    box(drawer,'屉底',width-0.06,0.085,depth,m.inside,0,-0.265,front-depth/2);
    for (const s of [-1,1])
      box(drawer,'内侧壁'+s,0.085,0.48,depth,m.inside,s*(width-0.13)/2,-0.04,front-depth/2);
    box(drawer,'屉后板',width-0.08,0.48,0.085,m.inside,0,-0.04,front-depth);
    box(drawer,'磨圆木拉手',0.50,0.145,0.156,m.handle,0,0.045,front+0.14,0.026);
  }
  return cabinet;
}

