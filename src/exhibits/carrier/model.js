import * as T from 'three';
import { block,cylinder,pipe,shell,sidePlate,batchSurfaces } from './geometry.js';
import { palette,markingLibrary,decal } from './surfaces.js';
import { runningGear,axleStations } from './wheels.js';
import { buildFreight } from './freight.js';
import { floorLevel } from './motion.js';

const bodyStart=-2.39;
function assembly(root,name,build) {
  const group=new T.Group(); group.name=name;
  build(group); batchSurfaces(group); root.add(group);
}

function chassis(g,m) {
  shell(g,'整体承载底盘',[[-1.94,1.49,2.14,1.18,.14,.19],[-1.56,1.08,2.18,1.37,.14,.25],
    [-.65,.83,2.19,1.57,.14,.29],[7.59,1.12,2.25,1.60],[7.98,1.44,2.32,1.35]],m.frame);
  block(g,'前部横向缓冲块',[-2.14,1.62,0],[.42,.24,2.71],m.nose,.068);
  for(const s of [-1,1]) {
    block(g,'车架纵梁',[3.02,1.46,s*1.27],[9.86,.41,.22],m.nose);
    block(g,'架侧警示饰条',[2.85,1.96,s*1.66],[10.16,.17,.14],m.bodyPaint);
    block(g,'后轮眉间踏面',[5.69,1.82,s*2.02],[.54,.12,.78],m.nose,.035);
    const tank=block(g,'底盘侧工具盒',[2.12,1.37,s*1.79],[1.57,.53,.62],m.panel,.105);
    for(const dx of [-.56,.55]) block(g,'工具盒束带',[tank.position.x+dx,1.37,s*1.80],[.115,.55,.65],m.bodyPaint,.046);
    block(g,'工具盒筋线',[2.12,1.37,s*2.105],[1.31,.019,.014],m.bodyPaint,.004);
    cylinder(g,'检修旋盖',[1.86,1.42,s*2.09],[1.86,1.42,s*2.15],.099,m.rail,12);
  }
  for(const x of [-2,1.1,3.4,6.1,7.8]) block(g,'横梁',[x,1.45,0],[.14,.20,3.14],m.cast);
}

function wheelArches(g,mat,axles) {
  const profiles=[[-.04,1.75,2.23,1.12,1.12],[4.43,1.80,2.28,1.26,1.20],[6.97,1.82,2.27,1.23,1.11]];
  for(const [i,[x,base,top,left,right]] of profiles.entries()) {
    const outline=[[x-left,base],[x-.80,top],[x+.68,top],[x+right,base],
      [x+right-.12,base],[x+.59,top-.112],[x-.73,top-.112],[x-left+.14,base]];
    for(const z of [1.74,-2.40]) sidePlate(axles?.[i]??g,'折板式轮眉',outline,z,.66,mat,.018);
  }
}

function nose(g,m,marks) {
  shell(g,'前舱承力壳',[[bodyStart,2.06,3.62,1.75,.115,.13],
    [-2.26,2.04,3.76,1.99,.15,.17],[-1.36,2.09,4.13,2.01,.22,.18],
    [-.88,2.10,4.15,1.99,.21,.39,.21,.50],[1.64,2.12,4.23,1.93,.18,.39,.18,.50]],m.nose);
  // 前脸的独立覆板与灯座沿车宽展开，接缝绕过下方灯带。
  for(const [i,z] of [-1.09,0,1.09].entries()) {
    block(g,'车头分块面板',[bodyStart-.012,2.99,z],[.075,1.02,i===1?1.105:1.054],m.nose,.032);
  }
  block(g,'前保险杠黑梁',[bodyStart-.045,2.254,0],[.14,.34,3.48],m.frame,.058);
  for(const s of [-1,1]) {
    const z=s*1.42;
    block(g,'主灯黑色沉框',[bodyStart-.072,3.32,z],[.099,.247,.55],m.inset,.061);
    block(g,'主灯密封圈',[bodyStart-.126,3.32,z],[.035,.17,.47],m.trim,.036);
    block(g,'矩形灯芯',[bodyStart-.149,3.32,z],[.023,.125,.416],m.lamp,.019);
    for(const y of [3.297,3.343])
      block(g,'扩散罩压纹',[bodyStart-.164,y,z],[.006,.004,.38],m.utilityPaint,0);
    cylinder(g,'信号灯外圈',[bodyStart+.01,2.78,z],[bodyStart-.09,2.78,z],.115,m.inset,36);
    cylinder(g,'信号灯压环',[bodyStart-.082,2.78,z],[bodyStart-.112,2.78,z],.082,m.trim,36);
    cylinder(g,'琥珀灯芯',[bodyStart-.110,2.78,z],[bodyStart-.130,2.78,z],.061,m.amber,32);
    block(g,'三联辅灯座',[bodyStart-.130,2.265,s*1.36],[.18,.228,.57],m.cast,.074);
    block(g,'辅灯衬板',[bodyStart-.221,2.265,s*1.36],[.013,.165,.48],m.inset,.045);
    for(const dz of [-.143,0,.143]) {
      cylinder(g,'辅灯反射杯',[bodyStart-.221,2.266,s*1.36+dz],[bodyStart-.235,2.266,s*1.36+dz],.058,m.steel,20);
      cylinder(g,'辅灯灯芯',[bodyStart-.235,2.266,s*1.36+dz],[bodyStart-.249,2.266,s*1.36+dz],.045,m.lamp,20);
    }
  }
  decal(g,marks.nose,[bodyStart-.124,2.26,0],.96,.165,-Math.PI/2);
}

function sideFastener(g,m,x,y,s,z=2.102) {
  cylinder(g,'沉头紧固件',[x,y,s*(z-.009)],[x,y,s*z],.014,m.inset,8);
}

function equipment(g,m,marks) {
  // 板缝由相邻截面内收形成，随同侧壁及下折面转向。
  const sideSection=(x,width=2.078)=>[x,2.14,4.196,width,.13,.36,.13,.56];
  shell(g,'设备舱外壳',[[-1.88,2.43,3.87,1.94,.12,.11],[-1.74,2.39,3.99,2.078,.13,.17],
    [-1.54,2.40,4.055,2.078,.13,.16],[-1.03,2.40,4.174,2.078,.13,.16],
    sideSection(-.87),sideSection(-.341),sideSection(-.33,2.066),sideSection(-.319),
    [1.12,2.16,4.25,2.078,.18,.38,.18,.55],
    [1.69,2.31,4.39,2.078,.31,.33,.29,.44],
    [1.73,2.32,4.38,2.066,.31,.33,.28,.43]],m.bodyPaint);
  shell(g,'设备柜下缘折板',[[-2.23,2.44,2.72,2.02,.04,.06],[-2.10,2.38,2.78,2.14,.06,.12],
    [-1.02,2.38,2.78,2.14,.06,.12],[-.88,2.45,2.72,2.08,.05,.08]],m.bodyPaint);
  for(const s of [-1,1]) {
    const rot=s>0?0:Math.PI;
    const plate=(n,out,z,dep,mat,bev=.014)=>sidePlate(g,n,out,s>0?z:-z-dep,dep,mat,bev);
    plate('前端阶梯式护盖',[[-2.31,2.60],[-2.31,3.49],[-2.16,3.64],[-1.68,3.84],
      [-1.58,3.80],[-1.58,2.79],[-1.7,2.55],[-2.14,2.48]],2.071,.081,m.panel,.024);
    for(const [y,h] of [[3.602,.51],[3.052,.52]]) {
      block(g,'检修盖周边密封线',[-1.27,y,s*2.081],[.569,h+.010,.014],m.inset,.012);
      block(g,'抽屉式检修盖',[-1.27,y,s*2.098],[.559,h,.032],m.panel,.012);
      block(g,'嵌入拉手暗边',[-1.27,y,s*2.115],[.36,.142,.008],m.inset,.016);
      block(g,'拉手内壁',[-1.27,y,s*2.119],[.344,.126,.006],m.bodyPaint,.012);
      for(const dx of [-.245,.245]) for(const dy of [-.19,.19]) sideFastener(g,m,-1.27+dx,y+dy,s,2.115);
    }
    const lid=[[-.605,3.25],[-.185,3.25],[-.185,2.71],[-.545,2.71],[-.605,2.77]];
    plate('小检修盖密封垫',lid,2.078,.012,m.inset,.008);
    plate('斜口检修盖',lid,2.090,.032,m.panel,.005);
    block(g,'开启槽',[-.54,2.98,s*2.128],[.018,.09,.005],m.bodyPaint,.003);
    cylinder(g,'凹式检修口',[-1.82,2.73,s*2.14],[-1.82,2.73,s*2.18],.087,m.inset,24);
    cylinder(g,'检修口内环',[-1.82,2.73,s*2.18],[-1.82,2.73,s*2.19],.054,m.cast,24);
    for(const x of [-.91,-.41,-.26,1.53]) for(const y of [2.75,3.98]) sideFastener(g,m,x,y,s,2.080);
    for(const y of [3.31,3.53]) {
      block(g,'十字定位标横',[-1.90,y,s*2.181],[.12,.016,.005],m.utilityPaint,0);
      block(g,'十字定位标竖',[-1.90,y,s*2.182],[.016,.106,.005],m.utilityPaint,0);
    }
    decal(g,marks.nx,[.47,3.71,s*2.082],1.28,.508,rot);
  }
}

// 接口各圈位于垂直车轴纵向的平面。上肩和下折面仅沿车宽方向收口。
const collarWidth=2.045, collarTop=4.54, upperInset=.38, upperDrop=.42;
function collarSection(x,inset=0) {
  return [x,2.225+inset,collarTop-inset,collarWidth-inset,upperInset,.43,upperDrop,.53];
}

function joint(g,m) {
  shell(g,'接口密封衬层',[collarSection(1.71,.029),collarSection(2.875,.029)],m.inset);
  const seams=[2.125,2.46];
  const edges=[1.76,...seams,2.78];
  for(let i=1;i<edges.length;i++) {
    const left=edges[i-1]+.005,right=edges[i]-.005;
    shell(g,'接口覆板',[collarSection(left,.012),collarSection(left+.014),
      collarSection(right-.014),collarSection(right,.012)],m.collar);
  }
  for(const x of seams) for(const s of [-1,1]) {
    for(const y of [2.99,3.88]) {
      block(g,'锁扣支座',[x,y,s*(collarWidth+.010)],[.119,.205,.029],m.inset,.014);
      block(g,'锁扣金属舌',[x,y,s*(collarWidth+.029)],[.079,.147,.022],m.trim,.011);
      block(g,'锁扣开孔',[x,y+.016,s*(collarWidth+.041)],[.036,.076,.006],m.inset,.004);
    }
    const angle=Math.atan2(upperDrop,upperInset);
    const clip=block(g,'肩面扣片',[x,collarTop-upperDrop/2+.009,s*(collarWidth-upperInset/2+.009)],
      [.112,.029,.207],m.trim,.012);
    clip.rotation.x=s*angle;
    const slot=block(g,'肩扣凹槽',[x,clip.position.y+.016,s*(collarWidth-upperInset/2+.026)],
      [.045,.006,.091],m.inset,.003);
    slot.rotation.x=s*angle;
  }
}

function cargo(g,m,marks) {
  const panelJoint=(x,bottom,top,upper,lower,drop,rise)=>
    [[x-.011,2.04],[x,2.031],[x+.011,2.04]].map(([station,width])=>
      [station,bottom,top,width,upper,lower,drop,rise]);
  shell(g,'尾舱承力壳',[[2.845,2.13,4.67,2.008,.41,.43,.43,.64],[2.905,2.10,4.68,2.04,.41,.43,.43,.67],
    ...panelJoint(3.27,2.105,4.65,.39,.41,.42,.62),...panelJoint(7.33,2.16,4.44,.27,.38,.27,.41),
    [7.89,2.17,4.43,2.04,.26,.38],[8.35,2.31,4.19,2.01,.2,.23],[8.52,2.47,3.99,1.90,.16,.20]],m.cargo,[floorLevel,3.90,1.58]);
  for(const s of [-1,1]) {
    const rot=s>0?0:Math.PI;
    for(const x of [3.27,7.33]) {
      for(const y of [2.83,4.10]) sideFastener(g,m,x+.043,y,s,2.041);
    }
    decal(g,marks.hazard,[4.45,3.46,s*2.047],1.22,.77,rot);
    const markingX=s>0?6.76:6.53;
    decal(g,marks.rear,[markingX,3.43,s*2.049],1.22,.83,rot);
    block(g,'尾端防撞包角',[8.24,3.22,s*1.98],[.406,1.43,.13],m.bodyPaint,.098);
    block(g,'尾端把手凹槽',[8.23,3.69,s*2.052],[.226,.392,.042],m.inset,.043);
    block(g,'内凹把手底色',[8.24,3.69,s*2.077],[.17,.32,.014],m.bodyPaint,.023);
    block(g,'侧面低位踏槽',[6.91,2.55,s*2.045],[.46,.063,.018],m.trim,.016);
    block(g,'尾裙分段踏板',[8.36,2.28,s*.90],[.37,.12,1.62],m.frame,.034);
    for(let k=0;k<6;k++) block(g,'踏板防滑筋',[8.49,2.35,s*(.28+k*.22)],[.11,.016,.043],m.trim,.004);
    block(g,'尾灯护座',[8.48,2.63,s*1.70],[.125,.224,.325],m.frame,.046);
    block(g,'尾灯',[8.55,2.63,s*1.70],[.032,.106,.257],m.red,.024);
  }
}

function guards(g,m) {
  // 前防撞栏横跨整个端面，下排向前伸出并通过三角撑回接车架。
  const w=1.82, shift=.66;
  const guardX=x=>x+shift;
  pipe(g,'车头整圈防护栏',[[guardX(-3.19),2.02,-w],[guardX(-3.19),2.02,w],[guardX(-2.90),1.27,w],[guardX(-2.90),1.27,-w]],.055,m.rail,.145,true);
  for(const s of [-1,1]) {
    pipe(g,'中间立柱',[[guardX(-3.19),2.02,s*.93],[guardX(-3.14),1.89,s*.93],[guardX(-3.00),1.72,s*.93],[guardX(-2.90),1.27,s*.93]],.028,m.rail,.065);
    pipe(g,'护栏下撑',[[guardX(-2.93),1.29,s*1.37],[guardX(-2.48),.88,s*1.37],
      [-1.46,.87,s*1.37],[-1.17,1.23,s*1.17]],.052,m.rail,.12);
    cylinder(g,'黑色安装套',[-2.28,1.93,s*1.46],[guardX(-3.16),1.99,s*1.46],.044,m.frame);
    // 纵向顶部护栏独立落脚，车头上方用横管连接。
    pipe(g,'前舱顶纵栏',[[-1.75,3.88,s*1.65],[-1.98,4.16,s*1.65],[-1.53,4.42,s*1.65],
      [.89,4.42,s*1.65],[1.17,4.15,s*1.65]],.047,m.rail,.15);
    for(const x of [-1.24,.67]) block(g,'顶部设备槽',[x,4.17,s*1.14],[.59,.124,.52],m.frame,.038);
    pipe(g,'后舱顶部护栏',[[3.17,4.55,s*1.58],[3.29,4.84,s*1.58],[6.84,4.67,s*1.58],
      [7.05,4.33,s*1.58]],.042,m.rail,.15);
    pipe(g,'连接段黑管',[[.86,4.18,s*.88],[.96,4.65,s*.88],[2.05,4.65,s*.88],[2.16,4.51,s*.88]],.054,m.frame,.12);
  }
  for(const x of [-1.51,.78]) cylinder(g,'车顶横栏',[x,4.412,-1.62],[x,4.412,1.62],.042,m.rail);
  block(g,'舱顶设备盖',[-.12,4.205,0],[2.75,.17,1.74],m.nose,.085);
  const roofSlope=(4.44-4.65)/(7.319-3.281);
  const hatchY=4.65+(4.88-3.281)*roofSlope+.032;
  block(g,'尾舱顶部检修口',[4.88,hatchY,0],[2.16,.088,1.61],m.utilityPaint,.055).rotation.z=Math.atan(roofSlope);
}

export function createCarrier(materials=palette(),marks=markingLibrary()) {
  const root=new T.Group(); root.name='D350 六轮运输车';
  const body=new T.Group();body.name='簧上车身';root.add(body);
  assembly(body,'承载底盘',g=>chassis(g,materials));
  const gear=runningGear(root,materials,marks);
  wheelArches(root,materials.nose,gear.axles);
  assembly(body,'车头与灯组',g=>nose(g,materials,marks));
  assembly(body,'前设备舱',g=>equipment(g,materials,marks));
  assembly(body,'双连接护带',g=>joint(g,materials));
  assembly(body,'运输货舱',g=>cargo(g,materials,marks));
  assembly(body,'护栏与车顶附件',g=>guards(g,materials));
  const freight=buildFreight(body,materials);
  return {root,body,gear,freight,materials};
}

// 灰模只保留决定外形的体块，去掉铭牌、胎块、倒角小件和灯具。
export function createBlockout() {
  const g=new T.Group(),mat=new T.MeshStandardMaterial({color:0xa4a8a7,roughness:.84});
  const frameMat=new T.MeshStandardMaterial({color:0x626868,roughness:.9});
  shell(g,'底盘包络',[[-1.94,1.49,2.14,1.18],[-.65,.83,2.19,1.57],[7.59,1.12,2.25,1.60],[7.98,1.44,2.32,1.35]],frameMat);
  shell(g,'前脸包络',[[bodyStart,2.06,3.63,1.75],[-1.18,2.07,4.14,2.0],[1.68,2.18,4.20,1.94]],mat);
  shell(g,'设备舱包络',[[-2.39,2.43,3.68,1.95],[-1.06,2.4,4.17,2.08],[-.87,2.17,4.20,2.08],
    [1.73,2.32,4.38,2.066,.31,.33,.28,.43]],mat);
  shell(g,'连接段包络',[collarSection(1.73),collarSection(2.845)],frameMat);
  shell(g,'尾部包络',[[2.845,2.13,4.67,2.008,.41,.43,.43,.64],[2.905,2.10,4.68,2.04,.41,.43,.43,.67],
    [7.89,2.17,4.43,2.04],[8.51,2.47,4.00,1.90]],mat);
  wheelArches(g,frameMat);
  for(const x of axleStations) for(const s of [-1,1]) {
    cylinder(g,'轮胎包络',[x,1.024,s*1.49],[x,1.024,s*2.33],1.014,frameMat,64);
    cylinder(g,'轮心',[x,1.024,s*2.33],[x,1.024,s*2.355],.20,mat,28);
  }
  guards(g,{rail:mat,frame:frameMat,utilityPaint:mat,nose:frameMat});
  return g;
}

