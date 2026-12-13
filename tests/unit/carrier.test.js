import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {runningGear,axleStations} from '../../src/exhibits/carrier/wheels.js';

test('三轴六轮的实际胎块顶点接地，前两轴间距大于后两轴间距',()=>{
  const solid=new T.MeshStandardMaterial();
  const names=['rubber','tread','cast','steel','trim','frame','bodyPaint','rim','inset','nose'];
  const materials=Object.fromEntries(names.map(name=>[name,solid]));
  const chassis=new T.Group();
  runningGear(chassis,materials,{sidewall:new T.MeshStandardMaterial({transparent:true})});
  chassis.updateMatrixWorld(true);
  const wheels=chassis.children.filter(group=>group.children.some(p=>p.isInstancedMesh));
  assert.equal(wheels.length,6);
  for(const x of axleStations) assert.equal(wheels.filter(w=>w.position.x===x).length,2);
  assert.ok(axleStations[1]-axleStations[0]>axleStations[2]-axleStations[1]);
  const local=new T.Matrix4(),world=new T.Matrix4(),v=new T.Vector3();
  for(const wheel of wheels) {
    const tread=wheel.children.find(p=>p.isInstancedMesh);
    const vertices=tread.geometry.getAttribute('position');
    let lowest=Infinity;
    for(let i=0;i<tread.count;i++) {
      tread.getMatrixAt(i,local);world.multiplyMatrices(tread.matrixWorld,local);
      for(let j=0;j<vertices.count;j++) lowest=Math.min(lowest,v.fromBufferAttribute(vertices,j).applyMatrix4(world).y);
    }
    assert.ok(Math.abs(lowest)<.002,wheel.name+' 的胎块最低点为 '+lowest);
  }
});

