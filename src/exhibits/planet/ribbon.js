import * as T from 'three';
import { mesh } from './modules.js';

const width=1.05, thickness=0.024, subdivisions=12;
const up=new T.Vector3(0,1,0);
// 主视角以球心和半径标定。各站记录参考画面的中心点、前后深度（半径倍数）及纸面侧转角。
const contour=[
  [222,299,-1.00,-0.90],[164,315,-0.86,-0.93],[116,330,-0.66,-0.88],
  [87,344,-0.40,-0.67],[73,357,-0.20,-0.51],[70,371,0.01,-0.48],
  [81,388,0.27,-0.38],[111,416,0.55,-0.09],[155,446,0.81,0.20],
  [215,479,1.01,0.43],[278,504,1.14,0.56],[346,522,1.22,0.79],
  [421,535,1.24,0.72],[495,541,1.17,0.68],[551,537,1.07,0.62],
  [608,522,0.89,0.57],[653,505,0.67,0.38],[680,493,0.43,0.34],
  [694,479,0.15,0.39],[695,459,-0.09,0.46],[682,444,-0.30,0.62],
  [652,422,-0.57,0.94],[607,405,-0.79,0.99],[543,390,-1.0,0.85],
  [439,377,-1.14,0.25],[321,378,-1.19,0.08],[215,394,-1.06,-0.14],
  [146,423,-0.79,-0.19],[102,445,-0.48,0.04],[84,459,-0.20,0.27],
  [83,478,0.10,0.32],[95,505,0.39,0.28],[119,535,0.59,0.22],
  [149,556,0.78,0.24],[177,569,0.90,0.32],[200,579,1.04,0.43]
];

export function makeRibbon(world,material,radius,drawer) {
  drawer.updateWorldMatrix(true,false);
  world.updateWorldMatrix(true,false);
  const drawerToWorld=new T.Matrix4().copy(world.matrixWorld).invert().multiply(drawer.matrixWorld);
  const feed=[
    [0,-0.105,0.65],[0,0.22,0.69],[0,0.55,0.60],[0,1.01,0.33],
    [0,1.39,-0.04],[0,1.60,-0.55],[0,1.57,-0.98],[0,1.31,-1.31],
    [0,0.87,-1.565],[0,0.50,-1.75]
  ].map(p=>new T.Vector3(...p).applyMatrix4(drawerToWorld));
  const back=[
    [3.92,2.87,1.35],[3.69,2.64,-0.45],[3.45,2.09,-2.15],
    [2.63,2.04,-3.50],[1.10,2.18,-4.27],[-0.74,2.24,-4.49],[-1.70,2.24,-4.30]
  ].map(p=>new T.Vector3(...p).multiplyScalar(radius/4.066626));
  const orbit=contour.map(([x,y,depth])=>new T.Vector3((x-365)/241,(437-y)/241,depth).multiplyScalar(radius));
  const path=new T.CatmullRomCurve3([...feed,...back,...orbit],false,'centripetal');
  const steps=(path.points.length-1)*subdivisions;
  const rollStart=(feed.length-1)*subdivisions, join=(feed.length+back.length)*subdivisions;
  const axis=new T.Vector3(1,0,0).transformDirection(drawerToWorld);
  const tangents=[],centers=[],transported=[],distance=[0];
  let previous;
  for(let i=0;i<=steps;i++){
    const t=i/steps, center=path.getPoint(t), tangent=path.getTangent(t);
    if(previous) {
      axis.applyQuaternion(new T.Quaternion().setFromUnitVectors(previous,tangent));
      distance.push(distance[i-1]+center.distanceTo(centers[i-1]));
    }
    axis.projectOnPlane(tangent).normalize();
    centers.push(center);tangents.push(tangent);transported.push(axis.clone());
    previous=tangent;
  }
  function orbitAxis(i){
    const knot=(i-join)/subdivisions,j=Math.min(contour.length-2,Math.floor(knot));
    const roll=T.MathUtils.lerp(contour[j][3],contour[j+1][3],knot-j);
    return up.clone().projectOnPlane(tangents[i]).normalize().applyAxisAngle(tangents[i],roll);
  }
  const goal=orbitAxis(join),atJoin=transported[join];
  const sign=goal.dot(atJoin)<0?-1:1;
  goal.multiplyScalar(sign);
  const angle=Math.atan2(tangents[join].dot(atJoin.clone().cross(goal)),atJoin.dot(goal));
  const pos=[],uv=[],idx=[],colors=[];
  const outside=new T.Color('#ffe9cb'),inside=new T.Color('#b29f8b');
  const tipSteps=6,tipRadius=0.075;
  for(let station=0;station<=steps+tipSteps;station++){
    const i=Math.min(station,steps);
    const tipAngle=Math.max(0,station-steps)*Math.PI/(2*tipSteps);
    const tipAdvance=tipRadius*Math.sin(tipAngle);
    const halfWidth=width/2-tipRadius*(1-Math.cos(tipAngle));
    const tangent=tangents[i];
    const blend=T.MathUtils.smoothstep(distance[i],distance[rollStart],distance[join]);
    const across=i>=join?orbitAxis(i).multiplyScalar(sign):transported[i].applyAxisAngle(tangent,angle*blend);
    const normal=across.clone().cross(tangent).normalize();
    for(const [side,face] of [[-1,1],[1,1],[1,-1],[-1,-1]]){
      pos.push(...centers[i].clone().addScaledVector(tangent,tipAdvance).addScaledVector(across,side*halfWidth)
        .addScaledVector(normal,face*thickness/2).toArray());
      uv.push((side+1)/2,(distance[i]+tipAdvance)/width);
      const radial=new T.Vector3(centers[i].x,0,centers[i].z).normalize();
      const openFace=T.MathUtils.smoothstep(normal.dot(radial)*face,-0.50,0.46);
      const lightSide=T.MathUtils.lerp(face===1?0.75:0.98,openFace,T.MathUtils.smoothstep(i,rollStart,join));
      const onOrbit=T.MathUtils.smoothstep(i,rollStart,join);
      const softLight=0.66+0.34*Math.exp(-((centers[i].x+0.4)**2)/5.6);
      const tailShade=1-0.20*T.MathUtils.smoothstep(i,steps-6*subdivisions,steps);
      const exposure=T.MathUtils.lerp(0.97,softLight*tailShade,openFace);
      colors.push(...inside.clone().lerp(outside,lightSide).multiplyScalar(T.MathUtils.lerp(1,exposure,onOrbit)).toArray());
    }
    if(station<steps+tipSteps)for(let corner=0;corner<4;corner++){
      const a=station*4+corner,b=station*4+(corner+1)%4;
      idx.push(a,b,b+4,a,b+4,a+4);
    }
  }
  const k=(steps+tipSteps)*4;
  idx.push(0,2,1,0,3,2,k,k+1,k+2,k,k+2,k+3);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(idx);g.computeVertexNormals();
  const ribbon=mesh(world,'从上抽屉翻出并环绕星球的整张纸',g,material);
  ribbon.userData.feedEndSection=rollStart;
  ribbon.receiveShadow=false;
  return ribbon;
}
