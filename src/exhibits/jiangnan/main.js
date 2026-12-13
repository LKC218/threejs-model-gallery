import * as T from 'three';
import './style.css';
import { spec, views } from './specs.js';
import { sunset } from './sky.js';
import { lighting } from './light.js';
import { filmPass,reflectionPass } from './film.js';
import { createMaterials,buildRoad } from './surfaces.js';
import { buildHouses } from './houses.js';
import { buildProps } from './props.js';
import { buildTrees } from './trees.js';
import { controls } from './walk.js';
import { soundscape } from './sound.js';

const params=new URLSearchParams(location.search), capture=params.has('capture');
if(capture)document.body.classList.add('clean');
const canvas=document.querySelector('#street');
const status=document.querySelector('#status');

function boot(){
  const renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance',preserveDrawingBuffer:capture});
  const gl=renderer.getContext(), debug=gl.getExtension('WEBGL_debug_renderer_info');
  const gpu=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):'';
  const low=!capture && (/swiftshader|llvmpipe/i.test(gpu)||innerWidth<600);
  renderer.shadowMap.enabled=!low;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.needsUpdate=true;
  renderer.info.autoReset=false;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(67,1,.045,145);
  scene.fog=new T.FogExp2(0x79788f,.021);
  const mirror=reflectionPass(renderer), film=filmPass(renderer,low);
  const maxScale=low?.68:1;
  let quality=0,auto=maxScale,frames=0,start=0;
  function resize(cycle=false){
    if(cycle===true)quality=(quality+1)%3;
    const w=innerWidth,h=innerHeight;
    const ratio=capture?1:Math.min([auto,1.45,.63][quality],devicePixelRatio,Math.sqrt(3200000/(w*h)));
    const width=Math.floor(w*ratio),height=Math.floor(h*ratio);
    renderer.setSize(width,height,false);
    camera.aspect=w/h;
    camera.fov=camera.aspect<1?79:65;
    camera.updateProjectionMatrix();
    mirror.resize(Math.floor(width*.75),Math.floor(height*.75));film.resize(width,height);
    return quality;
  }
  resize();window.addEventListener('resize',resize);
  sunset(renderer,scene,low);
  const mats=createMaterials(),road=buildRoad(scene,spec,mats,mirror);
  const homes=buildHouses(scene,spec,mats), props=buildProps(scene,spec,mats);
  const trees=buildTrees(scene,spec,mats);
  const illuminate=lighting(scene,spec,props.lights.concat(homes.lights),low);
  const audio=soundscape(scene.getObjectByName('桑塔纳'),road.waterAt);
  const walk=controls(camera,canvas,props.obstacles,audio,resize);
  walk.view(params.get('view'));
  let t=0,last=0,reset=true;
  function draw(dt){
    renderer.info.reset();
    t+=dt;
    road.update(t);props.update(capture?-1:t);trees.update(t);homes.update?.(t);
    if(dt)walk.update(dt);
    camera.updateMatrixWorld();illuminate(camera);
    mirror.render(scene,camera,road.mesh);
    film.render(scene,camera,t,reset?0:dt);
    reset=false;
  }
  function tick(now){
    const dt=last?Math.min(.085,(now-last)/1000):0;
    last=now;
    draw(dt);
    // Skip shader compilation, initial uploads and long pauses in background tabs.
    if(!start || document.hidden){frames=0;start=now;}
    else if(++frames===45){
      const fps=45000/(now-start);
      if(!quality && fps<31 && auto>.52){auto=Math.max(.52,auto*.82);resize();}
      else if(!quality && fps>54 && auto<maxScale){auto=Math.min(maxScale,auto/.82);resize();}
      frames=0;start=now;
    }
    requestAnimationFrame(tick);
  }
  document.addEventListener('visibilitychange',()=>{last=start=0;});
  draw(0);
  window.jiangnan={
    gpu,views:Object.keys(views),
    stats:()=>({...renderer.info.render,width:canvas.width,height:canvas.height,
      position:camera.position.toArray(),heading:camera.rotation.y}),
    go(name){walk.view(name);t=0;reset=true;draw(0);},
    advance(dt){draw(dt);},
  };
  // Neutral orthographic inspection, independent of the first-person lens and its depth buffer.
  if(capture) window.jiangnan.overview=direction=>{
    const center=new T.Vector3(0,4,-23), axis=new T.Vector3(...direction).normalize();
    const ortho=new T.OrthographicCamera(-1,1,1,-1,.1,220);
    ortho.position.copy(center).addScaledVector(axis,110);
    if(Math.abs(axis.y)===1)ortho.up.set(0,0,-1);
    ortho.lookAt(center);
    ortho.updateMatrixWorld();
    const bounds=new T.Box3(new T.Vector3(-27,-1,-89),new T.Vector3(31,21,24)).applyMatrix4(ortho.matrixWorldInverse);
    const mid=bounds.getCenter(new T.Vector3()), size=bounds.getSize(new T.Vector3());
    const h=.54*Math.max(size.y,size.x/camera.aspect), w=h*camera.aspect;
    Object.assign(ortho,{left:mid.x-w,right:mid.x+w,top:mid.y+h,bottom:mid.y-h});
    ortho.updateProjectionMatrix();
    const {background,fog}=scene;
    const clay=new T.MeshLambertMaterial({color:0xd0c9bb,emissive:0x51535b});
    const originals=new Map();
    scene.traverse(o=>{
      if(o.isMesh && !o.material.alphaTest){
        originals.set(o,o.material);
        o.material=clay;
      }
    });
    scene.background=new T.Color(0x202734);
    scene.fog=null;
    try{renderer.render(scene,ortho);}
    finally{
      for(const [mesh,material] of originals)mesh.material=material;
      Object.assign(scene,{background,fog});
      clay.dispose();
    }
  };
  canvas.dataset.ready='true';
  status.textContent=matchMedia('(pointer:coarse)').matches?'左侧滑动行走　右侧转头':'WASD 行走　·　拖动环顾　·　双击锁定视角';
  setTimeout(walk.dismiss,2800);
  if(!capture)requestAnimationFrame(tick);
}
requestAnimationFrame(()=>requestAnimationFrame(()=>{
  try{boot();}catch(e){status.textContent='无法载入街巷，请检查浏览器 WebGL 2 支持。';console.error(e);}
}));
