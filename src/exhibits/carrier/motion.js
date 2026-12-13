// 纵向以车尾为正，车辆前进时世界 X 减小。所有姿态只依赖片段时间。
export const axleStations=[0,4.44,6.98];
export const wheelRadius=1.024;
export const floorLevel=2.61;
export const stopLine=-7.785;
export const tourStop=-14.7;
const tourStart=10;
export const clips={
  static:{title:'静态展台',duration:0},
  arrival:{title:'低速进站',duration:12},
  crossing:{title:'三轴越障',duration:14},
  unloading:{title:'尾舱装卸',duration:18},
  tour:{title:'全程一镜到底',duration:45},
};

function clamp(v){return Math.max(0,Math.min(1,v));}
function ease(t,a,b) {
  const u=clamp((t-a)/(b-a));return u*u*(3-2*u);
}

// 两端采用线性加减速，中段匀速；积分给出行程，支持任意跳时。
function travel(t,start,end,rampIn,rampOut,distance) {
  const span=end-start,u=Math.max(0,Math.min(span,t-start));
  const speed=distance/(span-(rampIn+rampOut)*.5);
  if(u<rampIn) return speed*u*u/(2*rampIn);
  if(u>span-rampOut) return distance-speed*(span-u)**2/(2*rampOut);
  return speed*(u-rampIn*.5);
}

// 凸起表面和取样共享这条截面。轮心取与每一段相切或与端点接触时的最高解。
export const bumpProfile=Array.from({length:33},(_,i)=>{
  const u=i/32;return [(u-.5)*1.72,.255*Math.sin(Math.PI*u)**2];
});
export function supportAt(x) {
  let lift=0;
  if(Math.abs(x)>.86+wheelRadius) return 0;
  for(let i=1;i<bumpProfile.length;i++){
    const [a,ya]=bumpProfile[i-1],[b,yb]=bumpProfile[i];
    const slope=(yb-ya)/(b-a);
    const contact=Math.max(a,Math.min(b,x+slope*wheelRadius/Math.hypot(1,slope)));
    const dx=contact-x;
    if(Math.abs(dx)<wheelRadius){
      lift=Math.max(lift,ya+(contact-a)*slope+Math.sqrt(wheelRadius**2-dx**2)-wheelRadius);
    }
  }
  return lift;
}

// 轮心包络的弧长用于越障滚动，各轴过同一凸起时连续取样。
const arcStep=.01,arcStart=-2;
const arc=[0];
let lastLift=supportAt(arcStart);
for(let i=1;i<=400;i++){
  const height=supportAt(arcStart+i*arcStep);
  arc.push(arc[i-1]+Math.hypot(arcStep,height-lastLift));
  lastLift=height;
}
function arcPosition(x){
  if(x<=arcStart) return x;
  const f=(x-arcStart)/arcStep,i=Math.floor(f);
  if(i>=400)return arcStart+arc[400]+x-2;
  return arcStart+arc[i]+(arc[i+1]-arc[i])*(f-i);
}
export function sampleMotion(clip,time){
  const t=Math.max(0,Math.min(time,clips[clip].duration));
  const tour=clip==='tour',arrival=clip==='arrival',crossing=clip==='crossing',unload=clip==='unloading';
  let distance=0,start=0;
  if(tour){start=tourStart;distance=travel(t,2,22,2,3,tourStart-tourStop);}
  if(arrival){start=6.8;distance=travel(t,2,11,1.6,3,12);}
  if(crossing){start=3.3;distance=travel(t,.4,13.25,1.4,1.5,12);}
  const x=start-distance,onRoad=crossing||tour;
  const heights=axleStations.map(a=>onRoad?supportAt(x+a):0);
  const angles=axleStations.map(a=>(onRoad?arcPosition(start+a)-arcPosition(x+a):distance)/wheelRadius);
  const pitch=(heights[2]-heights[0])*.72/axleStations[2];
  const heave=.56*Math.max(...heights)+.22*(heights[0]+heights[1]+heights[2])/3;
  const cargoTime=tour?Math.max(0,t-26):unload?t:0;
  const doors=[0,1].map(i=>(ease(cargoTime,3+i*.65,5.9+i*.75)-ease(cargoTime,13.45-i*.72,15.95-i*.72))*1.91);
  const latch=ease(cargoTime,1,2.85)-ease(cargoTime,16.1,17.4);
  const handle=ease(cargoTime,.2,1.16)-ease(cargoTime,17.32,17.95);
  const loadX=6.72+4.96*ease(cargoTime,7,12);
  const dockOffsetZ=tour?-5.7*(1-ease(t,22,25.6)):0;
  let phase='静态展台';
  if(arrival)phase=t<2?'点亮车灯':t<8?'驶过标线':t<11?'减速停靠':'停稳';
  if(crossing||tour){
    const next=axleStations.findIndex(a=>x+a>-.86);
    phase=next<0?'车身回稳':['前轴越障','中轴越障','后轴越障'][next];
    if(x>1.05)phase='接近接缝';
  }
  if(tour){
    if(t<2)phase='点亮车灯';
    if(x+axleStations[2]<-1.15)phase='减速停靠';
    if(t>=22)phase='接货台就位';
  }
  if(unload||(tour&&t>=26))phase=cargoTime<3?'解锁':cargoTime<7?'开启双门':cargoTime<12?'移出货箱':cargoTime<16?'关闭双门':cargoTime<17.95?'锁止复位':'卸货完成';
  return {clip,t,x,distance,heights,angles,pitch,heave,doors,latch,handle,loadX,phase,dockOffsetZ,
    lamp:(arrival||tour)?.025+.975*ease(t,.15,1.5):1};
}

