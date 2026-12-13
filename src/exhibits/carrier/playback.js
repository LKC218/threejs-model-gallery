import { clips,sampleMotion } from './motion.js';

// 以播放起点和单调时钟求当前秒数。拖动、切片和回放均走相同的姿态入口。
export function createPlayback({initialClip,initialTime,onClip,onPose,invalidate}){
  const select=document.querySelector('#motion-clip'),toolbar=document.querySelector('#motion-player');
  const play=document.querySelector('#motion-play'),slider=document.querySelector('#motion-time');
  const progress=document.querySelector('#motion-clock'),phase=document.querySelector('#motion-phase');
  const replay=document.querySelector('#motion-replay');
  let clip='static',time=0,playing=false,origin=0,base=0;
  function refreshPose(){
    const pose=sampleMotion(clip,time);
    onPose(pose);
    slider.value=String(time);progress.textContent=time.toFixed(1)+' / '+clips[clip].duration+' 秒';
    phase.textContent=pose.phase;
    play.textContent=playing?'暂停':time>=clips[clip].duration?'重播':'播放';
    play.setAttribute('aria-label',play.textContent);
    toolbar.dataset.playing=String(playing);
  }
  function seek(t){
    time=Math.min(clips[clip].duration,Math.max(0,Number(t)||0));refreshPose();invalidate();
  }
  function choose(id,t=0){
    clip=Object.hasOwn(clips,id)?id:'static';playing=false;select.value=clip;
    toolbar.hidden=clip==='static';slider.max=String(clips[clip].duration);
    onClip(clip);seek(t);
  }
  function tick(now){
    if(!playing)return false;
    time=Math.max(base,Math.min(clips[clip].duration,base+(now-origin)/1000));
    playing=time<clips[clip].duration;refreshPose();return playing;
  }
  function begin(){
    if(time>=clips[clip].duration)time=0;
    base=time;origin=performance.now();playing=true;refreshPose();invalidate();
  }
  select.addEventListener('change',()=>choose(select.value));
  play.addEventListener('click',()=>{
    if(!playing){begin();return;}
    tick(performance.now());playing=false;refreshPose();invalidate();
  });
  replay.addEventListener('click',()=>{time=0;begin();});
  slider.addEventListener('input',()=>{playing=false;seek(slider.valueAsNumber);});
  const openingClip=select.dataset.autoplayClip;
  choose(initialClip??openingClip,initialTime);
  if(openingClip && initialClip==null && initialTime==null && clip===openingClip){
    // 首帧已排入绘制队列，等初次着色完成后再启动片段时钟。
    requestAnimationFrame(()=>{if(clip===openingClip && time===0 && !playing)begin();});
  }
  return {tick};
}

