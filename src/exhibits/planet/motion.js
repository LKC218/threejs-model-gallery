import * as T from 'three';

export const WIND_PERIOD=7.2;
export const FEED_PERIOD=6;
export const NOTE_PERIOD=5.6;
export const DRAWER_TRAVEL=1.14;

function gust(seconds,delay){
  const phase=((seconds%WIND_PERIOD)-delay)/2.65;
  if(phase<=0 || phase>=1)return 0;
  return Math.sin(Math.PI*phase)**2*Math.sin(2*Math.PI*phase+0.55);
}

export function createPaperAnimation(planet){
  const geometry=planet.ribbon.geometry,p=geometry.attributes.position;
  const rest=p.array.slice(),sections=[],v=new T.Vector3();
  let length=0,last;
  for(let i=0;i<p.count;i+=4){
    const center=new T.Vector3().fromBufferAttribute(p,i).lerp(v.fromBufferAttribute(p,i+2),0.5);
    if(last)length+=center.distanceTo(last);
    sections.push({center,length});last=center;
  }
  const notes=[1,2,3,4].map(index=>{
    const paper=planet.board.getObjectByName('便签与图钉'+index).getObjectByName('微卷便签');
    const g=paper.geometry;g.computeBoundingBox();
    return {g,rest:g.attributes.position.array.slice(),bounds:g.boundingBox.clone()};
  });
  const delta=new T.Vector3(),spin=new T.Quaternion();
  const drawer=planet.cabinet.getObjectByName('上抽屉滑轨');
  const parked=drawer.position.z;
  const forward=new T.Vector3(0,0,1).applyQuaternion(planet.cabinet.quaternion);
  const lift=new T.Vector3(0,1,0).applyQuaternion(planet.cabinet.quaternion);
  const feedLength=sections[planet.ribbon.userData.feedEndSection].length;
  for(const [i,s] of sections.entries()){
    s.tangent=sections[Math.min(i+1,sections.length-1)].center.clone()
      .sub(sections[Math.max(0,i-1)].center).normalize();
  }
  function turn(t){
    if(t<=0 || t>=1)return 0;
    return Math.sin(Math.PI*t)**2;
  }
  function pop(seconds,clip){
    for(const [index,note] of notes.entries()){
      const points=note.g.attributes.position,{min,max}=note.bounds;
      const signal=clip==='wind' && (index===0 || index===3)?gust(seconds,index===0?0.1:0.36):0;
      const phase=seconds-[0.12,0.93,1.52,2.42][index];
      const flap=clip==='notes'?0.88*turn(phase/1.7)+0.16*turn((phase-1.38)/0.85):0;
      for(let i=0;i<points.count;i++){
        const k=i*3,y=note.rest[k+1],x=note.rest[k];
        const free=(1-T.MathUtils.smoothstep(y,min.y,max.y*0.54))**2;
        const across=index===1?T.MathUtils.smoothstep(x,0,max.x):(0.78+0.22*x/max.x);
        const angle=flap*across*free*1.08;
        const arm=Math.max(0,0.54*max.y-y);
        points.setXYZ(i,x,y+arm*(1-Math.cos(angle)),note.rest[k+2]+arm*Math.sin(angle)+0.079*free*(0.65+0.35*x/max.x)*signal);
      }
      points.needsUpdate=true;note.g.computeVertexNormals();
    }
  }
  let prev=-1,previousClip='';
  return (seconds,clip='wind')=>{
    const t=seconds%({wind:WIND_PERIOD,feed:FEED_PERIOD,notes:NOTE_PERIOD}[clip]);
    if(t===prev && clip===previousClip)return;
    const updateRibbon=clip!=='notes'||previousClip!=='notes';
    prev=t;previousClip=clip;
    const travel=clip==='feed'?0.48*(T.MathUtils.smootherstep(t,0.25,2.05)-T.MathUtils.smootherstep(t,2.8,5.10)):0;
    drawer.position.z=parked+travel;
    pop(t,clip);
    if(!updateRibbon)return;
    for(const [i,s] of sections.entries()){
      const u=s.length/length;
      const gate=T.MathUtils.smoothstep(u,0.10,0.22);
      const tail=T.MathUtils.smoothstep(u,0.80,1);
      const signal=clip==='wind'?gust(t,0.24+u*2.05)*gate:0;
      const amplitude=0.062+tail*0.118;
      spin.setFromAxisAngle(s.tangent,signal*T.MathUtils.degToRad(3.7+tail*1.5));
      delta.set(0.24*signal*amplitude,signal*amplitude,0.31*signal*amplitude);
      if(clip==='feed'){
        // 纸头跟随滑轨，弧顶吸收位移，到柜背连接处恢复静态曲线。
        const along=T.MathUtils.clamp(s.length/feedLength,0,1);
        delta.copy(forward).multiplyScalar(travel*(1-T.MathUtils.smootherstep(along,0.12,1)));
        delta.addScaledVector(lift,0.45*travel*Math.sin(Math.PI*along)**2);
      }
      for(let c=0;c<4;c++){
        const j=i*4+c;
        v.fromArray(rest,j*3).sub(s.center).applyQuaternion(spin).add(s.center).add(delta);
        p.setXYZ(j,v.x,v.y,v.z);
      }
    }
    p.needsUpdate=true;geometry.computeVertexNormals();
  };
}
