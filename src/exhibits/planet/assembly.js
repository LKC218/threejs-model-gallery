import * as T from 'three';
import { group, makeBoard, makeSafe, makeCabinet } from './modules.js';
import { makeGlobe } from './globe.js';
import { makeRibbon } from './ribbon.js';

function frame(up,forward) {
  const y=up.clone().normalize(),x=y.clone().cross(forward).normalize();
  const z=x.clone().cross(y).normalize();
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
}
export function makePlanet(m) {
  const world=group('星球二');
  const globe=makeGlobe(m);
  world.add(globe);
  const r=globe.userData.radius;
  const ray=new T.Raycaster();
  globe.updateMatrixWorld(true);
  // 从球外向内投射，返回当前纸层的实际接触点。
  const contact=(origin,normal)=>{
    ray.set(origin.clone().addScaledVector(normal,3),normal.clone().negate());
    return ray.intersectObject(globe,true)[0]?.point;
  };
  const boardUp=new T.Vector3(-0.293,0.864,0.411).normalize();
  const boardFrame=frame(boardUp,new T.Vector3(0.17,0,1));
  const boardBase=contact(boardUp.clone().multiplyScalar(r),boardUp);
  const feet=[];
  const board=makeBoard(m,(x,z)=>{
    const tangentPoint=new T.Vector3(x,0,z).applyQuaternion(boardFrame).add(boardBase);
    const hit=contact(tangentPoint,boardUp);
    const h=hit.clone().sub(tangentPoint).dot(boardUp)-0.03;
    feet.push([x,h,z]);
    return h;
  });
  board.quaternion.copy(boardFrame);board.position.copy(boardBase);
  board.userData.feet=feet;
  world.add(board);
  const cabinet=makeCabinet(m,{extension:0.46});
  // 正交参考约束屏幕横纵坐标，沿镜头深度求柜底与真实纸层的接触位置。
  const cabinetUp=new T.Vector3(0.48,0.69,0.54).normalize();
  cabinet.quaternion.copy(frame(cabinetUp,new T.Vector3(-0.67,-0.079,0.742)));
  const bottom=new T.Vector3(2.37,2.02,0);
  const vertex=new T.Vector3();
  let surface=-Infinity;
  globe.traverse(layer=>{
    if(!layer.isMesh)return;
    const points=layer.geometry.attributes.position;
    for(let i=0;i<points.count;i++){
      vertex.fromBufferAttribute(points,i).applyMatrix4(layer.matrixWorld);
      surface=Math.max(surface,vertex.dot(cabinetUp));
    }
  });
  bottom.z=(surface-0.003-cabinetUp.x*bottom.x-cabinetUp.y*bottom.y)/cabinetUp.z;
  cabinet.position.copy(bottom);
  world.add(cabinet);

  const safe=makeSafe(m);
  // 成图中的门扇朝右上方，箱体靠球的一角嵌入曲面。
  const face=new T.Vector3(0.47,0.49,0.77).normalize();
  const across=new T.Vector3(0.90,0.31,-0.76).normalize();
  const up=face.clone().cross(across).normalize();
  safe.quaternion.copy(frame(up,face));
  safe.rotateZ(Math.PI);
  const safeDir=new T.Vector3(0.432,-0.843,0.320).normalize();
  safe.position.copy(safeDir).multiplyScalar(r+0.79);
  world.add(safe);
  const ribbon=makeRibbon(world,m.ivory,r,cabinet.getObjectByName('上抽屉滑轨'));
  return {world,globe,board,cabinet,safe,ribbon};
}

