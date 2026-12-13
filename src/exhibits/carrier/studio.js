import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { WireOverlay } from './channels.js';
import { drawBiohazard,paintedTexture,randomStream } from './surfaces.js';
import { axleStations,tireCenterZ,bodyWidthScale,bodyZOffset } from './wheels.js';

function concrete(panel) {
  const rand=randomStream(panel?351:350);
  const map=paintedTexture(768,768,(ctx,w,h)=>{
    const pixels=ctx.createImageData(w,h);
    const base=panel?[88,99,95]:[67,75,72];
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){
      const i=(y*w+x)*4;
      const n=(rand()-.5)*6+1.5*Math.sin(x*2*Math.PI/w)*Math.sin(y*4*Math.PI/h);
      for(let k=0;k<3;k++) pixels.data[i+k]=base[k]+n;
      pixels.data[i+3]=255;
    }
    ctx.putImageData(pixels,0,0);
    if(panel) {
      ctx.fillStyle='rgba(39,48,47,.92)'; ctx.fillRect(0,0,w,3); ctx.fillRect(0,0,3,h);
      ctx.fillStyle='rgba(178,198,188,.45)'; ctx.fillRect(0,2,w,1); ctx.fillRect(2,0,1,h);
      for(const x of [104,664]) for(const y of [128,640]) {
        const gradient=ctx.createRadialGradient(x-1,y-1,0,x,y,5);
        gradient.addColorStop(0,'#394440'); gradient.addColorStop(.61,'#58615d'); gradient.addColorStop(1,'#788480');
        ctx.fillStyle=gradient;ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fill();
      }
    }
  });
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.repeat.set(40,panel?9.35:40);
  const material=new T.MeshStandardMaterial({map,roughness:panel?.92:.88,metalness:0});
  if(panel) material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vConcrete;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nvConcrete=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader='varying vec3 vConcrete;\n'+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\nfloat edge=smoothstep(14.,35.,vConcrete.x);\n'+
      'float shade=smoothstep(-0.4,2.6,vConcrete.y-(5.4+0.57*vConcrete.x));\n'+
      'float rightShade=smoothstep(0.,5.,vConcrete.x-0.85*vConcrete.y-16.5);\n'+
      'diffuseColor.rgb*=mix(vec3(1.),vec3(0.62,0.66,0.65),edge)*mix(vec3(1.),vec3(.54,.58,.57),shade)*mix(vec3(1.),vec3(.75,.78,.78),rightShade);');
  };
  return material;
}

function contactShadows(scene) {
  const stamp=paintedTexture(160,160,(c,w)=>{
    const g=c.createRadialGradient(w/2,w/2,0,w/2,w/2,w/2);
    g.addColorStop(0,'rgba(16,20,21,0.94)');g.addColorStop(.41,'rgba(18,22,22,0.71)');
    g.addColorStop(.72,'rgba(23,27,26,0.30)');g.addColorStop(1,'rgba(29,32,30,0)');
    c.fillStyle=g;c.fillRect(0,0,w,w);
  });
  function stampAt(x,z,length,width,opacity,y) {
    const mat=new T.MeshBasicMaterial({map:stamp,transparent:true,opacity,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
    const spot=new T.Mesh(new T.PlaneGeometry(length,width),mat);
    spot.rotation.x=-Math.PI/2;spot.position.set(x,y,z);spot.layers.set(1);scene.add(spot);return spot;
  }
  const body=stampAt(2.1,-.5,14.6,7.0,.80,.006),pads=[];
  for(const x of axleStations) for(const s of [-1,1]) pads.push(stampAt(x,s*tireCenterZ*bodyWidthScale+bodyZOffset,1.85,1.55,.94,.009));
  return pose=>{
    body.position.x=2.1+pose.x;
    pads.forEach((pad,i)=>{
      const axle=Math.floor(i/2);
      pad.position.x=axleStations[axle]+pose.x;
      pad.material.opacity=.94*Math.max(0,1-pose.heights[axle]/.13);
    });
  };
}

function addBayMarkings(scene) {
  const texture=paintedTexture(1024,300,(ctx,w,h)=>{
    ctx.strokeStyle=ctx.fillStyle='#dfad40';ctx.lineWidth=4;
    ctx.strokeRect(6,6,w-12,h-12);ctx.fillRect(17,17,198,h-34);
    drawBiohazard(ctx,116,147,145);
    ctx.textBaseline='middle';ctx.font='bold 74px "Microsoft YaHei",sans-serif';
    ctx.fillText('隔离转运',246,119);
    ctx.font='32px Arial,sans-serif';ctx.fillText('BAY 03   /   D350',249,214);
  });
  const sign=new T.Mesh(new T.PlaneGeometry(3.6,1.05),
    new T.MeshStandardMaterial({map:texture,transparent:true,depthWrite:false,roughness:.85}));
  sign.name='隔离转运库位牌';sign.position.set(5.4,6.5,-8.48);sign.layers.set(1);scene.add(sign);

  const countPerSide=14;
  const dashes=new T.InstancedMesh(new T.PlaneGeometry(1.7,.067),
    new T.MeshStandardMaterial({color:0xa58b45,roughness:.93}),2*countPerSide);
  const transform=new T.Matrix4().makeRotationX(-Math.PI/2);
  for(const [side,z] of [3.8,-4.7].entries()) {
    for(let i=0;i<countPerSide;i++){
      transform.setPosition(-16+i*2.7,.012,z);
      dashes.setMatrixAt(side*countPerSide+i,transform);
    }
  }
  dashes.name='库位地面虚线';dashes.receiveShadow=true;scene.add(dashes);
}

export function setupStudio(scene,renderer) {
  scene.background=new T.Color(0x58635f);
  const studio=new RoomEnvironment(), generator=new T.PMREMGenerator(renderer);
  const env=generator.fromScene(studio,.035);
  scene.environment=env.texture; scene.environmentIntensity=.31;
  studio.dispose();generator.dispose();

  const floor=new T.Mesh(new T.PlaneGeometry(240,240),concrete(false));
  floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
  const wall=new T.Mesh(new T.PlaneGeometry(160,32),concrete(true));
  wall.position.set(0,16,-8.5);wall.receiveShadow=true;scene.add(wall);
  addBayMarkings(scene);

  const key=new T.DirectionalLight(0xf4f4e5,3.20);
  key.position.set(29,40,26); key.target.position.set(2,1,-1); scene.add(key,key.target);
  key.castShadow=true;
  Object.assign(key.shadow.camera,{left:-30,right:30,top:40,bottom:-18,near:.1,far:122});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(2048,2048); key.shadow.normalBias=.014; key.shadow.bias=-.00020; key.shadow.radius=3.2;
  scene.add(new T.HemisphereLight(0xa8bdb9,0x5d6357,.31));
  const rim=new T.DirectionalLight(0xcee4df,1.15);rim.position.set(-2,8,-7); scene.add(rim);
  const fill=new T.DirectionalLight(0xd4e7ff,.70);fill.position.set(-8,6,4);scene.add(fill);
  RectAreaLightUniformsLib.init();
  const softbox=new T.RectAreaLight(0xe2edff,3.2,5.8,1.5);
  softbox.position.set(-3.8,5.4,5.2);softbox.lookAt(2,1.9,.3);scene.add(softbox);

  // 遮光板只参与投影。四个点沿光线平移，使真实阴影在后墙形成对角线。
  const geom=new T.BufferGeometry(), dx=1.5,dy=13/6,dz=1.5;
  const points=[[-34,-13.95],[45,31.08],[45,60],[-34,60]];
  geom.setAttribute('position',new T.Float32BufferAttribute(points.flatMap(([x,y])=>[x+dx,y+dy,-8.5+dz]),3));
  geom.setIndex([0,1,2,0,2,3]);geom.computeVertexNormals();
  const flag=new T.Mesh(geom,new T.MeshBasicMaterial({colorWrite:false,depthWrite:false,side:T.DoubleSide}));
  flag.layers.set(1);flag.castShadow=true;scene.add(flag);
  const updatePads=contactShadows(scene);
  let extended=false;
  return pose=>{
    const needsBackdrop=pose.clip==='tour';
    if(extended!==needsBackdrop){
      // 长镜头斜望远墙，竖屏还会看到更高处。扩展棚面时保持原有墙板尺寸和接缝位置。
      extended=needsBackdrop;
      wall.scale.set(extended?3:1,extended?4:1,1);
      wall.position.y=16*wall.scale.y;
      wall.material.map.repeat.set(40*wall.scale.x,9.35*wall.scale.y);
    }
    updatePads(pose);
  };
}

// 环境遮蔽仅取实体的深度，文字与贴地透明层不参与法线预渲染。
class SurfaceOcclusion extends GTAOPass {
  render(renderer,write,read,...rest) {
    const mask=this.camera.layers.mask;
    this.camera.layers.set(0);
    try { super.render(renderer,write,read,...rest); }
    finally { this.camera.layers.mask=mask; }
  }
  setSize(w,h){
    this.inputWidth=w;this.inputHeight=h;
    const scale=this.output===GTAOPass.OUTPUT.Denoise ? 1 : .55;
    super.setSize(Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)));
  }
}

export function pipeline(renderer,scene,camera,vehicle) {
  const composer=new EffectComposer(renderer);
  const render=new RenderPass(scene,camera);
  const ao=new SurfaceOcclusion(scene,camera,320,240,undefined,
    {radius:.33,thickness:.65,samples:8,distanceFallOff:.85},{radius:3,samples:5});
  ao.blendIntensity=.56;
  const bloom=new UnrealBloomPass(new T.Vector2(320,240),.022,0,2.65);
  const output=new OutputPass();
  const wire=new WireOverlay(vehicle,camera);
  for(const pass of [render,ao,bloom,output,wire,new FXAAPass()]) composer.addPass(pass);
  const originalToneMapping=renderer.toneMapping;
  function configure(channel,effects,overlay) {
    const beauty=channel==='beauty', aoOnly=channel==='ao', wireOnly=channel==='wire';
    renderer.toneMapping=beauty ? originalToneMapping : T.NoToneMapping;
    render.enabled=!aoOnly && !wireOnly;
    ao.enabled=aoOnly || (beauty && effects);
    const aoOutput=aoOnly ? GTAOPass.OUTPUT.Denoise : GTAOPass.OUTPUT.Default;
    if(ao.output!==aoOutput){
      ao.output=aoOutput;
      ao.updateGtaoMaterial({samples:aoOnly ? 24 : 8});
      ao.updatePdMaterial({samples:aoOnly ? 12 : 5});
      ao.setSize(ao.inputWidth,ao.inputHeight);
    }
    bloom.enabled=beauty && effects;
    output.enabled=!aoOnly && !wireOnly;
    wire.enabled=overlay || wireOnly;
    wire.uniforms.wireOnly.value=wireOnly;
  }
  return {composer,configure};
}

