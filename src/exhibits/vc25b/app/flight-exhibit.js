import { gearStations, flightSources, takeoffDuration, cycleDuration } from '../content/flight.js';
import { sampleFlight } from '../scene/flight-motion.js';

export function flightPanel() {
  return `<div class="segments flight-modes" aria-label="演示内容">
    <button data-flight-mode="takeoff" aria-pressed="true">起飞全程</button>
    <button data-flight-mode="gear" aria-pressed="false">单独收放</button></div>
    <div class="flight-stage-name"><small>当前阶段</small><h3 id="flight-phase">跑道滑跑</h3></div>
    <div class="flight-lenses"><button data-lens="wide" aria-pressed="true">整机跟随</button>
    <button data-lens="gear" aria-pressed="false">起落架近景</button></div>
    <div class="flight-legs" aria-label="观察部件">${gearStations.map(g=>`<button data-gear="${g.id}" aria-pressed="false">${g.title}</button>`).join('')}</div>
    <p class="panel-copy" id="flight-description"></p>
    <a class="source-foot" href="${flightSources.footprint}" target="_blank" rel="noopener noreferrer">波音 · 起落架足迹图 ↗</a>`;
}

export function createFlightExhibit(viewer) {
  const panel=document.querySelector('#panel'), bar=document.querySelector('#flight-controls');
  const slider=bar.querySelector('input'), play=bar.querySelector('[data-flight-play]');
  const clock=bar.querySelector('output'), speedButton=bar.querySelector('[data-flight-speed]');
  const field=document.querySelector('#field'), label=document.querySelector('#gear-tag');
  let mode='takeoff', selected=null, time=0, speed=1, playing=false, active=false;
  let startTime=0, startValue=0, frame=0;
  const duration=()=>mode==='takeoff'?takeoffDuration:cycleDuration;
  function halt() {
    cancelAnimationFrame(frame);
    playing=false;
  }
  function draw() {
    const sample=sampleFlight(time,mode);
    viewer?.setFlight(sample,mode,selected);
    slider.value=String(time);
    clock.value=time.toFixed(1)+' / '+duration()+' 秒';
    play.textContent=playing?'暂停':time>=duration()?'重播':'播放';
    field.dataset.lens=selected?'gear':'wide';
    panel.querySelector('#flight-phase').textContent=sample.phase;
    document.querySelector('#camera-label').textContent=selected?'起落架近景':'整机跟随';
  }
  function tick(now) {
    if(!playing || !active) return;
    time=Math.min(duration(),startValue+Math.max(0,now-startTime)*speed/1000);
    if(time>=duration()) halt();
    draw();
    if(playing) frame=requestAnimationFrame(tick);
  }
  function captureClock() {
    if(playing) time=Math.min(duration(),startValue+(performance.now()-startTime)*speed/1000);
  }
  function rebase() { startValue=time; startTime=performance.now(); }
  function settings() {
    panel.querySelectorAll('[data-flight-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.flightMode===mode)));
    panel.querySelectorAll('[data-lens]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.lens==='gear')===Boolean(selected))));
    panel.querySelectorAll('[data-gear]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.gear===selected)));
    const station=gearStations.find(g=>g.id===selected);
    panel.querySelector('#flight-description').textContent=station?.description ||
      '从跑道滑跑到进入爬升航迹。点选起落架或部件名称，可在同一时刻切到机械近景。';
    label.textContent=station?.title || '';
    label.hidden=!station;
    slider.max=String(duration());
    speedButton.textContent=speed===1?'1× 常速':'¼× 慢放';
    speedButton.setAttribute('aria-pressed',String(speed!==1));
    draw();
  }
  function selectGear(id) {
    selected=id;
    settings();
  }
  panel.addEventListener('click',event=>{
    if(!active) return;
    const b=event.target.closest('button');
    if(!b) return;
    if(b.dataset.flightMode) {
      halt(); time=0; mode=b.dataset.flightMode;
      selected=mode==='gear'?'wing-l':null;
      settings();
    } else if(b.dataset.lens) selectGear(b.dataset.lens==='wide'?null:(selected||'wing-l'));
    else if(b.dataset.gear) selectGear(b.dataset.gear);
  });
  bar.addEventListener('click',event=>{
    if(!active) return;
    const b=event.target.closest('button');
    if(!b) return;
    if(b===play) {
      if(playing) { captureClock(); halt(); }
      else {
        if(time>=duration()) time=0;
        playing=true; rebase(); frame=requestAnimationFrame(tick);
      }
    } else if(b===speedButton) {
      captureClock(); speed=speed===1?0.25:1; rebase(); settings(); return;
    } else { halt(); time=0; }
    draw();
  });
  slider.addEventListener('input',()=>{
    halt(); time=slider.valueAsNumber; draw();
  });
  return {
    enter() { active=true; time=0; mode='takeoff'; selected=null; speed=1; bar.hidden=false; settings(); },
    exit() { halt(); active=false; bar.hidden=true; label.hidden=true; delete field.dataset.lens; },
    selectGear,
    project() {
      if(!active || !selected) return;
      const p=viewer?.gearProjection();
      if(p) {label.style.left=p[0]+'%';label.style.top=p[1]+'%';}
    },
  };
}
