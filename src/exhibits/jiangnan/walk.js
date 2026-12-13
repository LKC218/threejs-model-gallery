import * as T from 'three';
import { spec,views } from './specs.js';

export function constrain(p,obstacles,previousX=p.x,previousZ=p.z){
  p.z=T.MathUtils.clamp(p.z,-spec.end,-spec.start);
  // Sliding along the wall of the branch should never snap the walker back to the main street.
  if(previousZ<=-13.84 && previousZ>=-15.22 && previousX>spec.center(-previousZ)+spec.margin+.001){
    p.z=T.MathUtils.clamp(p.z,-15.22,-13.84);
  }
  for(let j=0;j<3;j++){
    const x=spec.center(-p.z);
    const branch=p.z<=-13.84 && p.z>=-15.22;
    p.x=T.MathUtils.clamp(p.x,x-spec.margin,x+(branch?8.15:spec.margin));
    for(const o of obstacles){
      const dx=p.x-o.x, dz=p.z-o.z, distance=Math.hypot(dx,dz);
      if(distance>=o.r+.23) continue;
      const k=(o.r+.23-distance)/(distance||1);
      p.x+=distance?dx*k:-o.r-.23;
      p.z+=dz*k;
    }
  }
}

export function controls(camera,canvas,obstacles,audio,resize){
  const get=id=>document.getElementById(id);
  const keys=new Set(), axis=new T.Vector2(), velocity=new T.Vector2(), p=new T.Vector3();
  const pointers=new Map(), stick=get('pad');
  let yaw=0,pitch=0,roll=0,phase=0,step=0;
  function dismiss(){get('intro').style.opacity=0;}
  function view(name){
    const [x,s,h,angle,elevation]=views[name]||views.entry;
    yaw=-angle*Math.PI/180; pitch=elevation*Math.PI/180;
    p.set(spec.center(s)+x,h,-s);
    camera.position.copy(p);
    camera.rotation.set(pitch,yaw,0,'YXZ');
    velocity.set(0,0); phase=roll=step=0;
  }
  function look(dx,dy){
    yaw-=dx*.0031;
    pitch=T.MathUtils.clamp(pitch-dy*.0031,-1.49,1.49);
    roll=T.MathUtils.clamp(roll-dx*.00019,-.018,.018);
  }
  function release(e){
    if(pointers.get(e.pointerId)?.move){axis.set(0,0);stick.style.display='none';}
    pointers.delete(e.pointerId);
  }
  canvas.onpointerdown=e=>{
    dismiss(); document.querySelector('aside').hidden=true;get('help').setAttribute('aria-expanded','false');
    const move=e.pointerType==='touch'&&e.clientX<innerWidth*.46;
    pointers.set(e.pointerId,{move,x:e.clientX,y:e.clientY});
    if(move){
      stick.style.cssText='display:block;left:'+(e.clientX-45)+'px;top:'+(e.clientY-45)+'px';
      stick.firstChild.style.transform='';
    }
    if(!document.pointerLockElement)canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=release;
  canvas.onpointermove=e=>{
    if(document.pointerLockElement){look(e.movementX,e.movementY);return;}
    const old=pointers.get(e.pointerId);
    if(!old)return;
    if(old.move){
      axis.set((e.clientX-old.x)/44,(e.clientY-old.y)/44).clampLength(0,1);
      stick.firstChild.style.transform='translate('+axis.x*37+'px,'+axis.y*37+'px)';
    }else{
      look(e.clientX-old.x,e.clientY-old.y);
      old.x=e.clientX;old.y=e.clientY;
    }
  };
  canvas.ondblclick=()=>canvas.requestPointerLock?.()?.catch(()=>{});
  window.addEventListener('keydown',e=>{
    if(e.code.startsWith('Arrow'))e.preventDefault();
    keys.add(e.code);dismiss();
    if(e.code==='KeyR')view('entry');
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',()=>{keys.clear();pointers.clear();axis.set(0,0);stick.style.display='none';});
  get('home').onclick=()=>view('entry');
  get('help').onclick=()=>{
    dismiss();
    const panel=document.querySelector('aside');
    panel.hidden=!panel.hidden;get('help').setAttribute('aria-expanded',String(!panel.hidden));
  };
  get('quality').onclick=()=>{
    const q=resize(true);
    get('quality').textContent='画质 · '+['自动','高清','流畅'][q];
  };
  get('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();
  get('sound').onclick=async()=>get('sound').setAttribute('aria-pressed',String(await audio.toggle()));
  const held=(a,b)=>Number(keys.has(a)||keys.has(b));
  const wanted=new T.Vector2();
  function update(dt){
    const x=axis.x+held('KeyD','ArrowRight')-held('KeyA','ArrowLeft');
    const z=axis.y+held('KeyS','ArrowDown')-held('KeyW','ArrowUp');
    wanted.set(x*Math.cos(yaw)+z*Math.sin(yaw),z*Math.cos(yaw)-x*Math.sin(yaw))
      .clampLength(0,1).multiplyScalar(held('ShiftLeft','ShiftRight')?3.45:1.68);
    velocity.lerp(wanted,1-Math.exp(-11*dt));
    const previousX=p.x, previousZ=p.z;
    p.x+=velocity.x*dt;p.z+=velocity.y*dt;
    constrain(p,obstacles,previousX,previousZ);
    p.y=spec.height+.1*T.MathUtils.smoothstep(p.x-spec.center(-p.z),1.98,2.36);
    // Measure actual travel, so pushing against a wall stops both gait and footsteps.
    const speed=dt>0?Math.hypot(p.x-previousX,p.z-previousZ)/dt:0,k=Math.min(1,speed*.6);
    phase+=speed*dt*4.15;
    if(Math.floor(phase/Math.PI)>step){
      step++; audio.foot(p);
    }
    roll*=Math.exp(-6*dt);
    camera.position.copy(p);
    camera.position.y+=k*Math.sin(phase*2)*.026;
    camera.position.x+=k*Math.sin(phase)*.019;
    camera.rotation.set(pitch+k*Math.sin(phase*2)*.002,yaw,roll+k*Math.sin(phase)*.006,'YXZ');
    audio.update(p,yaw);
  }
  return {update,view,dismiss};
}
