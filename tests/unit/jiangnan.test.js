import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { spec, views } from '../../src/exhibits/jiangnan/specs.js';
import { buildHouses } from '../../src/exhibits/jiangnan/houses.js';
import { buildProps } from '../../src/exhibits/jiangnan/props.js';
import { buildTrees } from '../../src/exhibits/jiangnan/trees.js';
import { buildRoad,createMaterials } from '../../src/exhibits/jiangnan/surfaces.js';
import { constrain } from '../../src/exhibits/jiangnan/walk.js';
import { bakeBounce } from '../../src/exhibits/jiangnan/light.js';

test('江南雨巷 · 几何、路面与车辆全程接地',()=>{
  const scene=new T.Scene(),mats=createMaterials();
  const homes=buildHouses(scene,spec,mats),props=buildProps(scene,spec,mats);
  const road=buildRoad(scene,spec,mats,{texture:new T.Texture(),matrix:new T.Matrix4()});
  buildTrees(scene,spec,mats);
  const coords=road.mesh.geometry.attributes.position;
  const pools=Array.from({length:240},(_,i)=>road.waterAt(spec.center(i/8),-i/8));
  assert.ok(pools.every(v=>v>=0&&v<=1));
  assert.ok(pools.includes(0)&&pools.includes(1));
  assert.equal(road.waterAt(spec.center(14.5)+4,-14.5),0);
  for(let i=0;i<coords.count;i+=2){
    assert.equal(coords.getY(i),0);
    assert.ok(Math.abs(coords.getX(i+1)-coords.getX(i)-3.9)<1e-5);
    assert.ok(Math.abs(coords.getX(i)+1.95-spec.center(-coords.getZ(i)))<1e-5);
  }
  let triangles=0;
  const instance=new T.Matrix4();
  scene.updateMatrixWorld(true);
  scene.traverse(m=>{
    if(!m.isMesh)return;
    for(const a of Object.values(m.geometry.attributes))assert.ok(a.array.every(Number.isFinite));
    assert.ok(m.matrixWorld.determinant()>0);
    if(m.isInstancedMesh)for(let i=0;i<m.count;i++){
      m.getMatrixAt(i,instance);assert.ok(instance.determinant()>0);
    }
    triangles+=(m.geometry.index?.count||m.geometry.attributes.position.count)/3*(m.count||1);
  });
  assert.ok(triangles>300000 && triangles<700000);
  const car=scene.getObjectByName('桑塔纳');
  let z=-34;
  for(let j=0;j<=130;j++){
    props.update(j/10);
    assert.ok(car.position.z>=z && car.position.z<=-31);
    z=car.position.z;
    const box=new T.Box3().setFromObject(car,true);
    assert.ok(Math.abs(box.min.y)<.002);
    assert.ok(props.obstacles.some(o=>Math.hypot(o.x-car.position.x,o.z-z)<.001));
  }
  assert.equal(z,-31);
  const grid=bakeBounce(spec,props.lights.concat(homes.lights));
  assert.ok(grid.image.data.every(x=>x<0x7c00));
  assert.ok(grid.image.data.some((x,i)=>i%4!==3&&x>0));
});

test('江南雨巷 · 机位边界、障碍物和支巷滑移',()=>{
  for(const [x,s,h] of Object.values(views)){
    assert.ok(Math.abs(x)<=spec.margin && s>=spec.start && s<=spec.end && h>0);
  }
  const p=new T.Vector3(0,1.65,0);
  constrain(p,[{x:0,z:0,r:.5}]);
  assert.ok(Math.abs(p.x)>=.73);
  p.set(8,1.65,-14);
  constrain(p,[]);assert.equal(p.x,8);
  p.z=-13.7;constrain(p,[],8,-14);assert.equal(p.z,-13.84);
  p.set(8,1.65,-1);constrain(p,[]);
  assert.equal(p.x,spec.center(1)+spec.margin);
  assert.equal(p.z,-1);
});
