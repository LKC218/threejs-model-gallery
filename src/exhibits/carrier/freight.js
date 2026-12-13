import * as T from 'three';
import { block,cylinder,batchSurfaces } from './geometry.js';
import { floorLevel } from './motion.js';

function group(parent,name,x=0,y=0,z=0){
  const g=new T.Group();g.name=name;g.position.set(x,y,z);parent.add(g);return g;
}

// 门轴在门框外侧，门扇、锁杆和执手各自绕真实连接点运动。
export function buildFreight(body,m){
  const interior=group(body,'货舱内衬');
  block(interior,'舱底',[5.98,floorLevel-.065,0],[5.09,.13,3.14],m.trim);
  block(interior,'内顶板',[5.99,3.949,0],[5.08,.10,3.18],m.collar);
  block(interior,'前隔板',[3.50,3.26,0],[.11,1.38,3.18],m.collar);
  for(const s of [-1,1]){
    block(interior,'内壁',[6,3.25,s*1.598],[5.05,1.38,.075],m.collar);
    for(const x of [3.86,4.97,6.08,7.19,8.30]){
      block(interior,'压筋',[x,3.25,s*1.55],[.08,1.22,.044],m.trim);
    }
    block(interior,'舱内照明条',[6,3.84,s*1.48],[4.72,.034,.042],m.lamp,.008);
    block(interior,'导轨',[6.05,floorLevel+.016,s*1.20],[4.75,.032,.052],m.steel,.008);
    block(interior,'侧门封',[8.527,3.24,s*1.609],[.042,1.32,.042],m.inset,.006);
  }
  block(interior,'上门封',[8.529,3.909,0],[.040,.032,3.22],m.inset,.006);
  batchSurfaces(interior);
  const doors=[];
  for(const s of [1,-1]){
    const door=group(body,'尾门 '+s,8.642,3.26,s*1.62);
    block(door,'门扇',[-.081,0,-s*.81],[.079,1.26,1.608],m.utilityPaint,.032);
    block(door,'内层面板',[-.127,.00,-s*.83],[.028,1.11,1.44],m.collar,.036);
    for(const dy of [-.38,.35]){
      block(door,'门内加强筋',[-.150,dy,-s*.81],[.035,.077,1.28],m.trim);
      block(door,'横置门铰',[-.033,dy,-s*.105],[.060,.081,.27],m.seam,.016);
      cylinder(door,'铰轴',[0,dy-.070,0],[0,dy+.070,0],.036,m.steel,18);
    }
    const lock=group(door,'竖向锁杆',.012,0,-s*1.22);
    cylinder(lock,'锁杆',[0,-.54,0],[0,.54,0],.030,m.trim,16);
    for(const dy of [-.51,.51]){
      block(lock,'偏心锁舌',[.013,dy,-s*.047],[.065,.053,.13],m.steel,.010);
      block(door,'锁杆导环',[.008,dy*.78,-s*1.22],[.084,.052,.098],m.frame,.013);
    }
    const handle=group(lock,'可抬起执手',.049,-.12,0);
    block(handle,'执手',[.014,0,s*.145],[.065,.054,.34],m.trim,.013);
    batchSurfaces(handle);batchSurfaces(lock);batchSurfaces(door);
    doors.push({door,lock,handle,sign:s});
  }

  const crate=group(body,'运输箱',6.72,floorLevel,0);
  block(crate,'承重底托',[0,.07,0],[1.65,.14,1.48],m.frame,.035);
  block(crate,'货箱壳体',[0,.54,0],[1.52,.83,1.41],m.utilityPaint,.074);
  for(const x of [-.55,.55]){
    block(crate,'环绕加强带',[x,.55,0],[.113,.85,1.438],m.bodyPaint,.035);
    block(crate,'顶盖锁梁',[x,.963,0],[.115,.038,1.38],m.frame,.01);
  }
  block(crate,'箱端嵌板',[.765,.55,0],[.02,.58,1.13],m.collar,.032);
  for(const s of [-1,1]){
    block(crate,'箱端锁耳',[.795,.73,s*.44],[.05,.14,.12],m.steel);
    block(crate,'箱侧凹入执手',[0,.73,s*.711],[.35,.12,.023],m.inset,.018);
  }
  block(crate,'运输标签',[.786,.54,0],[.014,.30,.42],m.panel,.008);
  for(let i=0;i<7;i++) block(crate,'条码',[.797,.54,(i-3)*.042],[.009,.17,.012+(i%3)*.005],m.nose,0);
  batchSurfaces(crate);crate.visible=false;
  return {doors,crate};
}

export function buildDock(group,m){
  for(const s of [-1,1]){
    block(group,'接货台边梁',[10.75,floorLevel-.155,s*.91],[4.32,.20,.13],m.panel,.04);
    for(const x of [8.90,10.75,12.62]){
      block(group,'门架支腿',[x,1.19,s*.81],[.12,2.36,.12],m.frame);
      block(group,'调平脚',[x,.056,s*.81],[.28,.11,.25],m.trim);
    }
    block(group,'下横撑',[10.75,.58,s*.81],[3.83,.09,.085],m.trim);
  }
  for(let i=0;i<25;i++){
    const x=8.62+i*.174;
    cylinder(group,'滚筒',[x,floorLevel-.071,-.86],[x,floorLevel-.071,.86],.071,m.steel,20);
    cylinder(group,'滚筒端圈',[x,floorLevel-.071,.70],[x,floorLevel-.071,.779],.071,m.trim,20);
  }
  for(const x of [8.90,10.75,12.62])block(group,'横向联结',[x,2.35,0],[.11,.11,1.71],m.frame);
  batchSurfaces(group);
}

