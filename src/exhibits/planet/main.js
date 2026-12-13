import './exhibit.css';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createMaterials } from './materials.js';
import { makeBoard,makeCabinet,makeSafe } from './modules.js';
import { makePlanet } from './assembly.js';
import { createPaperFinish } from './finish.js';
import { createInspection } from './inspect.js';
import { createPaperAnimation,DRAWER_TRAVEL } from './motion.js';

const stage=document.querySelector('#stage'), canvas=stage.querySelector('canvas'), views=document.querySelector('#views');
const params=new URLSearchParams(location.search);
const camera=new T.OrthographicCamera(-8,8,6.5,-6.5,0.1,100);
function studio(grazing=false,shadows=false) {
  const scene=new T.Scene();
  scene.add(new T.AmbientLight(0xffedee,0.44),new T.HemisphereLight(0xfff2df,0xd6b6cf,1.43));
  const key=new T.DirectionalLight(0xfff0df,grazing?2.4:2.15);
  key.position.set(...(grazing?[-10,2,1]:[4.3,8.0,6.0]));
  key.castShadow=shadows;
  if(shadows){
    Object.assign(key.shadow.camera,{left:-8,right:8,top:8,bottom:-8,near:0.1,far:32});
    key.shadow.mapSize.set(1024,1024);key.shadow.bias=-0.00022;key.shadow.normalBias=0.012;
    key.shadow.radius=6;key.shadow.blurSamples=12;key.shadow.intensity=0.83;
  }
  const fill=new T.DirectionalLight(0xffe7e3,0.50);fill.position.set(-5,3,0.5);
  scene.add(key,fill);return scene;
}
function paperBackground() {
  const c=document.createElement('canvas');c.width=c.height=192;
  const ctx=c.getContext('2d'),im=ctx.createImageData(192,192);
  let state=73;
  for(let i=0;i<im.data.length;i+=4) {
    state=(Math.imul(1664525,state)+1013904223)>>>0;
    im.data[i]=106;im.data[i+1]=82;im.data[i+2]=60;im.data[i+3]=(state>>>24)*0.39;
  }
  ctx.putImageData(im,0,0);
  stage.style.setProperty('--grain','url('+c.toDataURL()+')');
}
function start() {
  paperBackground();
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2)); renderer.setClearColor(0,0);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.VSMShadowMap;
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.03;
  const $=id=>document.getElementById(id);
  const materials=createMaterials(),planet=makePlanet(materials);
  const animatePaper=createPaperAnimation(planet),inspection=createInspection(renderer);
  const scene=studio(false,true);scene.add(planet.world);
  const finish=createPaperFinish(renderer,planet),finishButton=document.querySelector('#finish');
  let printFinish=true;
  const controls=new OrbitControls(camera,canvas);
  controls.enableDamping=false;controls.minZoom=0.7;controls.maxZoom=5;controls.enablePan=true;
  const modelRows=[['留言板',makeBoard(materials)],['保险箱',makeSafe(materials)],['抽屉柜',makeCabinet(materials,{extension:0.27})]];
  const modelViews=modelRows.map(([name,object])=>{
    const s=studio();s.add(object);
    const b=new T.Box3().setFromObject(object,true);
    return {name,object,scene:s,center:b.getCenter(new T.Vector3()),size:b.getSize(new T.Vector3())};
  });
  const samples=[studio(),studio(true)];
  for (const s of samples) s.add(planet.globe.clone(true));
  const parts=Object.fromEntries(['board','safe','cabinet'].map((id,i)=>[id,modelViews[i]]));
  const part=()=>parts[$('part').value];
  const rail=()=>parts.cabinet.object.getObjectByName($('drawer').value+'抽屉滑轨');
  const dial=parts.safe.object.getObjectByName('旋钮轴');
  const drawerPositions={上:0.27,下:0};
  let mode='scene',panels=[],pendingFrame=0,playing=false,clipTime=0,started=0;
  let action=null,lastWidth=0,lastHeight=0;
  function updatePlaybackButtons(){
    const name={wind:'微风',feed:'送纸',notes:'翻角'}[$('clip').value];
    $('play').textContent=(playing?'暂停':clipTime>0?'继续':'播放')+name;
    $('still').hidden=!playing && clipTime===0;
  }
  function pausePlayback(){
    playing=false;updatePlaybackButtons();
  }
  function still(){
    clipTime=0;animatePaper(0,$('clip').value);pausePlayback();schedule();
  }
  function updateSlider(){
    const percent=Math.round(rail().position.z/DRAWER_TRAVEL*100);
    $('slide').value=percent;$('amount').textContent=percent+'%';
  }
  function stopAction(){action=null;}
  function focusPart(detail=false){
    const id=$('part').value,item=part();
    const directions=detail?{board:[-0.83,0.30,-1],safe:[0.35,0.18,1],cabinet:[0.63,0.50,1]}:
      {board:[0.36,0.23,1],safe:[0.47,0.28,1],cabinet:[0.68,0.48,1]};
    controls.target.copy(item.center);
    if(detail && id==='safe')dial.getWorldPosition(controls.target);
    if(detail && id==='cabinet')controls.target.set(0,1.05,0.53);
    camera.position.fromArray(directions[id]).normalize().multiplyScalar(20).add(controls.target);
    camera.zoom=detail?(id==='safe'?1.90:1.14):1;
    camera.up.set(0,1,0);controls.update();camera.updateProjectionMatrix();schedule();
  }
  function partControls(){
    const id=$('part').value;
    $('detail').textContent={board:'支撑侧后方',safe:'锁盘近景',cabinet:'屉口近景'}[id];
    $('drawerControl').hidden=id!=='cabinet';$('mechanism').hidden=id==='board';
    $('mechanism').textContent=id==='safe'?'转动锁盘':'演示抽屉开合';
    updateSlider();
  }
  function applyMechanism(now){
    if(!action)return;
    const u=Math.min(1,(now-action.start)/action.duration);
    if(action.type==='safe')dial.rotation.z=0.76*Math.sin(2*Math.PI*u)*Math.sin(Math.PI*u);
    else {
      // 先到全开，短暂停留，再回到闭合位置。
      const open=T.MathUtils.smootherstep(u,0,0.42),close=T.MathUtils.smootherstep(u,0.55,1);
      rail().position.z=T.MathUtils.lerp(action.from,DRAWER_TRAVEL,open)*(1-close);
      drawerPositions[$('drawer').value]=rail().position.z;updateSlider();
    }
    if(u>=1){dial.rotation.z=0;stopAction();}
  }
  const axisViews=[[0,0,1],[1,0,0],[0,0,-1],[0,1,0]];
  function layoutCamera(cam,aspect,height) {
    cam.left=-height*aspect/2;cam.right=-cam.left;cam.top=height/2;cam.bottom=-cam.top;cam.updateProjectionMatrix();
  }
  function reset() {
    if(mode==='part'){focusPart();return;}
    camera.zoom=1;controls.target.set(0,0.79,0);
    camera.position.set(0,0.79,24);camera.up.set(0,1,0);
    camera.lookAt(controls.target);controls.update();camera.updateProjectionMatrix();schedule();
  }
  function addLabel(label,cls) {
    const el=document.createElement('span');el.textContent=label;el.className=cls;views.append(el);
  }
  function panel(s,center,dir,top,span,width) {
    const el=document.createElement('div');el.className='cell';views.append(el);
    const cam=new T.OrthographicCamera(-2,2,2,-2,0.1,100);
    cam.position.copy(center).addScaledVector(new T.Vector3(...dir).normalize(),22);
    if(top)cam.up.set(0,0,-1);
    cam.lookAt(center);
    panels.push({el,s,cam,span,width});
  }
  function select(next) {
    const previous=mode;
    if(previous==='scene' && next!=='scene')pausePlayback();
    stopAction();dial.rotation.z=0;
    mode=next;stage.dataset.mode=mode;panels=[];views.replaceChildren();
    const interactive=mode==='scene'||mode==='part';
    views.hidden=interactive;views.dataset.mode=mode;controls.enabled=interactive;
    $('reset').hidden=!interactive;$('controls').hidden=!interactive;$('actions').hidden=mode!=='scene';
    $('parts').hidden=mode!=='part';$('targetLabel').hidden=mode!=='scene';
    $('tools').open=false;
    const cabinet=parts.cabinet.object;
    for(const which of ['上','下'])cabinet.getObjectByName(which+'抽屉滑轨').position.z=
      mode==='part'?drawerPositions[which]:(which==='上'?0.27:0);
    if(mode==='part'){partControls();focusPart();}
    if(mode==='scene' && previous!=='scene')reset();
    for(const btn of document.querySelectorAll('[data-view]'))btn.setAttribute('aria-pressed',String(btn.dataset.view===mode));
    if(mode==='sheet'){
      addLabel('','axis');
      for(const n of ['正面','侧面','背面','俯视'])addLabel(n,'axis');
      for(const row of modelViews){
        addLabel(row.name,'label');
        for(const [i,dir] of axisViews.entries()){
          const max=Math.max(...row.size.toArray());
          const side=i===1 && row.name==='留言板'?[-1,0,0]:dir;
          panel(row.scene,row.center,side,i===3,max*1.18,max*1.18);
        }
      }
    } else if(mode==='sample') {
      for(const label of ['正面柔光','侧向掠射光'])addLabel(label,'axis sample-title');
      for(const s of samples)panel(s,new T.Vector3(-1.70,2.01,2.91),[-0.42,0.29,0.86],false,3.2,3.8);
    }
    draw();
  }
  function draw() {
    if(pendingFrame)cancelAnimationFrame(pendingFrame);pendingFrame=0;
    const now=performance.now();
    if(playing){clipTime=(now-started)/1000;animatePaper(clipTime,$('clip').value);}
    if(action)applyMechanism(now);
    const w=stage.clientWidth,h=stage.clientHeight;
    if(w!==lastWidth || h!==lastHeight){renderer.setSize(w,h,false);lastWidth=w;lastHeight=h;}
    renderer.setScissorTest(false);renderer.setViewport(0,0,w,h);renderer.clear();
    if(mode==='scene'||mode==='part'){
      const solo=mode==='part',object=solo?part().object:planet.world,active=solo?part().scene:scene;
      const height=solo?Math.max(...part().size.toArray())*1.55:14.15;
      layoutCamera(camera,w/h,Math.max(height,(solo?height*0.89:12.05)*h/w));
      const channel=$('channel').value,wire=$('wire').value;
      if(wire!=='only')inspection.surfaces(active,camera,object,channel,()=>{
        if(printFinish||channel==='ao')finish(active,camera,{aoOnly:channel==='ao',withGlobe:!solo});
        else renderer.render(active,camera);
      });
      if(wire!=='off')inspection.wires(active,camera,solo?object:planet[$('wireTarget').value],wire==='only');
    } else {
      renderer.setScissorTest(true);
      for(const {el,s,cam,span,width} of panels){
        const rect=el.getBoundingClientRect(),cw=Math.round(rect.width),ch=Math.round(rect.height)-1;
        if(cw<1||ch<1)continue;
        const x=Math.round(rect.left),y=h-Math.round(rect.bottom);
        renderer.setViewport(x,y,cw,ch);renderer.setScissor(x,y,cw,ch);
        layoutCamera(cam,cw/ch,Math.max(span,width*ch/cw));renderer.render(s,cam);
      }
      renderer.setScissorTest(false);
    }
    stage.dataset.frame=String((Number(stage.dataset.frame)||0)+1);
    if(playing||action)schedule();
  }
  function schedule(){if(!pendingFrame)pendingFrame=requestAnimationFrame(draw);}
  controls.addEventListener('change',schedule);
  $('play').onclick=()=>{
    if(playing)pausePlayback();
    else {started=performance.now()-clipTime*1000;playing=true;updatePlaybackButtons();schedule();}
  };
  $('still').onclick=still;
  $('clip').onchange=()=>{
    const restart=playing;still();
    if(restart){started=performance.now();playing=true;updatePlaybackButtons();}
  };
  for(const id of ['channel','wire','wireTarget'])$(id).onchange=()=>{
    pausePlayback();stopAction();finishButton.disabled=$('channel').value!=='beauty'||$('wire').value==='only';schedule();
  };
  $('part').onchange=()=>{stopAction();dial.rotation.z=0;partControls();focusPart();};
  $('detail').onclick=()=>focusPart(true);
  $('drawer').onchange=()=>{stopAction();updateSlider();};
  $('slide').oninput=()=>{
    stopAction();drawerPositions[$('drawer').value]=rail().position.z=DRAWER_TRAVEL*Number($('slide').value)/100;
    updateSlider();schedule();
  };
  function startMechanism(){
    const type=$('part').value;
    action={type,start:performance.now(),duration:type==='safe'?1450:2850,from:rail().position.z};schedule();
  }
  $('mechanism').onclick=startMechanism;
  const pick=new T.Raycaster(),pointer=new T.Vector2();
  let press=null;
  canvas.addEventListener('pointerdown',event=>{
    press=mode==='part' && event.isPrimary && event.button===0?{x:event.clientX,y:event.clientY,id:event.pointerId}:null;
  });
  canvas.addEventListener('pointercancel',()=>{press=null;});
  canvas.addEventListener('pointerup',event=>{
    const start=press;press=null;
    if(!start || start.id!==event.pointerId || mode!=='part' ||
      Math.hypot(event.clientX-start.x,event.clientY-start.y)>4)return;
    const rect=canvas.getBoundingClientRect();
    pointer.set(2*(event.clientX-rect.left)/rect.width-1,1-2*(event.clientY-rect.top)/rect.height);
    pick.setFromCamera(pointer,camera);
    let hit=pick.intersectObject(part().object,true)[0]?.object;
    while(hit && hit!==part().object){
      if(hit===dial){startMechanism();break;}
      if(hit.name==='上抽屉滑轨'||hit.name==='下抽屉滑轨'){
        $('drawer').value=hit.name[0];updateSlider();startMechanism();break;
      }
      hit=hit.parent;
    }
  });
  for(const btn of document.querySelectorAll('[data-view]'))btn.addEventListener('click',()=>select(btn.dataset.view));
  document.querySelector('#reset').addEventListener('click',reset);
  finishButton.addEventListener('click',()=>{
    printFinish=!printFinish;finishButton.setAttribute('aria-pressed',String(printFinish));schedule();
  });
  canvas.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='r' && controls.enabled)reset();});
  const resize=new ResizeObserver(schedule);resize.observe(stage);resize.observe(views);
  reset();
  if(params.has('inspect'))window.planetInspection={planet,scene,camera,controls,renderer,draw,modelViews,
    windAt(seconds,render=true){pausePlayback();clipTime=seconds;animatePaper(seconds,$('clip').value);updatePlaybackButtons();if(render)draw();}};
  select(['part','sheet','sample'].includes(params.get('view'))?params.get('view'):'scene');
  document.querySelector('#status').hidden=true;
  stage.dataset.ready='true';
}
try {start();}
catch(error){
  document.querySelector('#status').textContent='未能载入三维场景，请使用支持 WebGL 2 的浏览器。';
  console.error(error);
}

