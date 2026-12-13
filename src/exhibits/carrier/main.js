import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createCarrier,createBlockout } from './model.js';
import { setupStudio,pipeline } from './studio.js';
import { bodyWidthScale,bodyZOffset } from './wheels.js';
import { surfaceChannels } from './channels.js';
import { createYard,poseCarrier } from './yard.js';
import { createPlayback } from './playback.js';
import { sampleTourCamera } from './camera-motion.js';
import './exhibit.css';

const canvas=document.querySelector('#carrier'), status=document.querySelector('#status');
const params=new URLSearchParams(location.search);
if (params.has('capture')) document.body.classList.add('capture');

function start() {
  const renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false; renderer.shadowMap.needsUpdate=true;
  renderer.toneMapping=T.NeutralToneMapping; renderer.toneMappingExposure=1.02;
  renderer.outputColorSpace=T.SRGBColorSpace;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(25,1,.12,180);
  camera.layers.enable(1);
  const matte=params.get('mode')==='matte';
  const gray=matte||params.get('mode')==='blockout';
  const rig=gray?null:createCarrier();
  const vehicle=rig?.root??createBlockout(),subjects=new T.Group();scene.add(subjects);
  // 以近侧轮面为配准基准扩展轮距，令远侧车轮落入参考图的位置。
  vehicle.scale.z=bodyWidthScale;vehicle.position.z=bodyZOffset;subjects.add(vehicle);
  const yard=rig?createYard(subjects,rig.materials):null;
  vehicle.traverse(o=>{if(o.material?.transparent) o.layers.set(1);});
  let updateStudio;
  if(matte){
    scene.background=new T.Color(0);
    scene.overrideMaterial=new T.MeshBasicMaterial({color:0xffffff,toneMapped:false});
  }else updateStudio=setupStudio(scene,renderer);
  const post=pipeline(renderer,scene,camera,subjects);
  const surfaces=surfaceChannels(scene,subjects,camera);
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false; controls.rotateSpeed=.65; controls.zoomSpeed=.85;
  controls.minDistance=8;controls.maxDistance=43;
  controls.maxPolarAngle=Math.PI*.503;controls.minPolarAngle=Math.PI*.07;
  const views={
    hero:{eye:[-12.12,.5995,17.70],target:[1.725,.5995,.603],focal:4100,shift:474},
    side:{eye:[2.88,2.53,23.25],target:[2.88,2.53,0],focal:3720,shift:65},
    rear:{eye:[16.02,6.50,15.0],target:[3.14,2.22,0],focal:3010,shift:48},
    arrival:{eye:[-15.0,4.4,32.0],target:[2.50,1.85,0],focal:3260,shift:105},
    crossing:{eye:[-4.3,3.62,22.8],target:[2.85,1.84,0],focal:3370,shift:50},
    unloading:{eye:[21.9,6.85,9.6],target:[8.60,2.22,0],focal:2670,shift:66},
    tour:{focal:2880,shift:45},
  };
  let active='hero',projection=views.hero,effects=params.get('effects')!=='off',queued=false,frames=0;
  const select=document.querySelector('#channel'),wireButton=document.querySelector('#wire');
  const switcher=document.querySelector('#effects'),legend=document.querySelector('#channel-hint');
  let channel='beauty',overlay=!gray && params.get('wire')==='1';
  let playback,currentPose,sceneClip='static';
  const resumeTour=document.querySelector('#resume-tour');
  function draw(now) {
    queued=false;
    const advancing=playback?.tick(now);
    if(channel==='depth') surfaces.updateDepth();
    post.composer.render(); canvas.dataset.frame=String(++frames);
    canvas.dataset.ready='true'; status.hidden=true;
    if(advancing)invalidate();
  }
  function invalidate(){ if(!queued){queued=true;requestAnimationFrame(draw);} }
  function updateProjection(w,h) {
    // 4:3 为配准画幅。宽屏增加环境留白，窄屏以车长为约束。
    const scale=Math.min(w/2200,h/1470);
    camera.aspect=w/h; camera.fov=T.MathUtils.radToDeg(2*Math.atan(h/(2*projection.focal*scale)));
    // 偏移量随焦距同步缩放，使画面以视口中心等比放大。
    camera.setViewOffset(w,h,0,-projection.shift*scale*camera.zoom,w,h);
  }
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h) return;
    updateProjection(w,h);renderer.setSize(w,h,false);post.composer.setSize(w,h);invalidate();
  }
  function frameTour(pose){
    const shot=sampleTourCamera(pose);
    camera.position.fromArray(shot.eye);controls.target.fromArray(shot.target);controls.update();
  }
  let inspectionDistance=0;
  function choose(name) {
    inspectionDistance=0;camera.zoom=1;
    active=name;projection=views[name];
    if(name==='tour'){
      if(currentPose?.clip==='tour')frameTour(currentPose);
    }else{
      camera.position.fromArray(projection.eye);controls.target.fromArray(projection.target);
      const offset=name==='crossing'||sceneClip==='tour'?(currentPose?.x??0):0;
      camera.position.x+=offset;controls.target.x+=offset;controls.update();
    }
    resumeTour.hidden=sceneClip!=='tour'||name==='tour';
    for(const button of document.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed',String(button.dataset.view===name));
    canvas.dataset.view=name;resize();
  }
  function freeView() {
    if(active==='free')return;
    inspectionDistance=controls.getDistance();
    active='free';canvas.dataset.view='free';
    resumeTour.hidden=sceneClip!=='tour';
    for(const button of document.querySelectorAll('[data-view]'))button.setAttribute('aria-pressed','false');
  }
  controls.addEventListener('start',freeView);
  resumeTour.addEventListener('click',()=>{choose('tour');canvas.focus({preventScroll:true});});
  const orbitOffset=new T.Vector3();
  controls.addEventListener('change',()=>{
    // 环绕控制器用距离表达滚轮和双指输入。把距离比转为变焦后恢复原观察半径。
    if(active==='free'){
      orbitOffset.subVectors(camera.position,controls.target);
      const distance=orbitOffset.length();
      if(Math.abs(distance-inspectionDistance)>1e-7 && distance>0){
        const ratio=inspectionDistance/distance;
        camera.zoom=T.MathUtils.clamp(camera.zoom*ratio,.5,4);
        camera.position.copy(controls.target).addScaledVector(orbitOffset,ratio);
        updateProjection(canvas.clientWidth,canvas.clientHeight);
      }
    }
    invalidate();
  });
  document.querySelector('nav').addEventListener('click',e=>{const button=e.target.closest('[data-view]');if(button)choose(button.dataset.view);});
  function applyDisplay() {
    const beauty=channel==='beauty',wireOnly=channel==='wire';
    post.configure(channel,effects&&!gray,overlay);
    switcher.disabled=!beauty || gray;
    switcher.setAttribute('aria-pressed',String(beauty && effects && !gray));
    wireButton.disabled=wireOnly || gray;
    wireButton.setAttribute('aria-pressed',String(overlay || wireOnly));
    canvas.dataset.channel=channel;
    canvas.dataset.wire=String(overlay || wireOnly);
    legend.textContent=select.selectedOptions[0].dataset.hint || '';
    legend.hidden=!legend.textContent;
    invalidate();
  }
  function changeChannel() {
    const previous=channel;
    channel=select.value;
    surfaces.select(channel);
    if(channel==='beauty' && previous!=='beauty') renderer.shadowMap.needsUpdate=true;
    applyDisplay();
  }
  select.addEventListener('change',changeChannel);
  wireButton.addEventListener('click',()=>{overlay=!overlay;applyDisplay();});
  switcher.addEventListener('click',()=>{effects=!effects;applyDisplay();});
  canvas.addEventListener('keydown',e=>{
    if(e.key.toLowerCase()==='r'){choose(currentPose && currentPose.clip!=='static'?currentPose.clip:'hero');return;}
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-'].includes(e.key))return;
    e.preventDefault();freeView();
    const sphere=new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    if(e.key==='ArrowLeft')sphere.theta-=.055;
    if(e.key==='ArrowRight')sphere.theta+=.055;
    if(e.key==='ArrowUp')sphere.phi-=.05;
    if(e.key==='ArrowDown')sphere.phi+=.05;
    if(['+','=','-'].includes(e.key)) sphere.radius*=e.key==='-'?1.09:1/1.09;
    sphere.phi=T.MathUtils.clamp(sphere.phi,controls.minPolarAngle,controls.maxPolarAngle);
    sphere.radius=T.MathUtils.clamp(sphere.radius,controls.minDistance,controls.maxDistance);
    camera.position.setFromSpherical(sphere).add(controls.target);controls.update();invalidate();
  });
  const requested=params.get('view');
  const requestedChannel=params.get('channel');
  if(!gray && [...select.options].some(o=>o.value===requestedChannel)) select.value=requestedChannel;
  select.disabled=gray;
  changeChannel();
  if(rig){
    playback=createPlayback({initialClip:params.get('clip'),initialTime:params.get('time'),invalidate,
      onClip:clip=>{sceneClip=clip;choose(clip==='static'?'hero':clip);},
      onPose:pose=>{
        if(active==='tour'){
          frameTour(pose);
        }else if(active==='crossing'||pose.clip==='tour'){
          const dx=pose.x-(currentPose?.x??0);camera.position.x+=dx;controls.target.x+=dx;controls.update();
        }
        poseCarrier(rig,yard,pose);updateStudio(pose);currentPose=pose;
        canvas.dataset.clip=pose.clip;
        renderer.shadowMap.needsUpdate=true;
      }});
  }else document.querySelector('#motion-picker').hidden=true;
  if(Object.hasOwn(views,requested)&&(requested!=='tour'||sceneClip==='tour'))choose(requested);
  else if(!rig)choose('hero');
  new ResizeObserver(resize).observe(canvas);
}
try{start();}catch(error){status.hidden=false;status.textContent='三维展台加载失败，请检查浏览器的 WebGL 2 支持后刷新。';console.error(error);}

