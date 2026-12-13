import * as T from 'three';

function accumulate(c,b,k){ c.r+=b.r*k; c.g+=b.g*k; c.b+=b.b*k; }

// Diffuse radiosity over metre-wide patches. The two facades and pavement are proxies for
// transport only. Direct lighting and obscurance are resolved on the detailed meshes.
export function bakeBounce(spec, lamps) {
  const patches = [];
  const position = new T.Vector3(), delta = new T.Vector3();
  function patch(x,y,z,n,albedo,area){
    const p = new T.Vector3(x,y,z);
    const flux = new T.Color(.07,.096,.165).multiplyScalar(Math.max(.1, y/6));
    for(const l of lamps){
      delta.set(l.x,l.y,l.z).sub(p);
      const d2 = delta.lengthSq();
      if(d2>72) continue;
      accumulate(flux,new T.Color(l.color),l.power*Math.max(0,n.dot(delta.normalize()))/(1+d2));
    }
    patches.push({p,n,area,albedo:new T.Color(albedo),flux:flux.multiply(new T.Color(albedo)).multiplyScalar(1/Math.PI)});
  }
  for(let s=-13;s<63;s++){
    const x=spec.center(s);
    for(const side of [-1,1]){
      for(let h=.6;h<6;h+=1.2){
        if(side>0 && s>12 && s<16) continue;
        patch(x+side*2.74,h,-s,new T.Vector3(-side,0,0),h<1 ? 0x737568 : (side===1 ? 0xb9ada2 : 0xb29885),1.2);
      }
      patch(x+side*1.25,0,-s,new T.Vector3(0,1,0),0x666164,2.5);
    }
  }
  const second = patches.map(a=>{
    const bounce = new T.Color(0,0,0);
    for(const b of patches){
      if(Math.abs(a.p.z-b.p.z)>8) continue;
      delta.subVectors(b.p,a.p);
      const d2=delta.lengthSq();
      const k=-Math.max(0,a.n.dot(delta))*Math.min(0,b.n.dot(delta))*b.area/((d2+.5)**2);
      if(k>0) accumulate(bounce,b.flux,k);
    }
    return bounce.multiply(a.albedo).multiplyScalar(1/Math.PI);
  });
  patches.forEach((p,i)=>p.flux.add(second[i]));
  // Sample in a regular world-space volume for hardware trilinear interpolation.
  const nx=32,ny=18,nz=158, data=new Uint16Array(nx*ny*nz*4);
  const c=new T.Color();
  let index=0;
  for(let k=0;k<nz;k++){
    const z=-65+k*.5, local=patches.filter(a=>Math.abs(z-a.p.z)<6);
    for(let j=0;j<ny;j++) for(let i=0;i<nx;i++){
      position.set(-7+i*.5,j*.5,z);
      c.setRGB(0,0,0);
      for(const a of local){
        delta.subVectors(position,a.p);
        const d=delta.lengthSq()+.78;
        if(d<36) accumulate(c,a.flux,Math.max(0,delta.dot(a.n))*a.area/(d*Math.sqrt(d)));
      }
      for(const v of [c.r,c.g,c.b,1]) data[index++]=T.DataUtils.toHalfFloat(v);
    }
  }
  const tex=new T.Data3DTexture(data,nx,ny,nz);
  tex.type=T.HalfFloatType;
  tex.minFilter=tex.magFilter=T.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

export function lighting(scene, spec, lamps, low){
  const bounce=bakeBounce(spec,lamps);
  const materials=new Set();
  scene.traverse(o=>{
    if(!o.isMesh) return;
    for(const m of [].concat(o.material)) if(m.isMeshStandardMaterial) materials.add(m);
    o.receiveShadow=true;
    if(!o.material.transparent && o.name!=='Wet carriageway') o.castShadow=true;
  });
  for(const m of materials){
    const compile=m.onBeforeCompile, key=m.customProgramCacheKey();
    m.customProgramCacheKey=()=>key+'-irradiance';
    m.onBeforeCompile=function(shader,renderer){
      compile.call(this,shader,renderer);
      shader.uniforms.bounceLight={value:bounce};
      shader.fragmentShader='uniform highp sampler3D bounceLight;\n'+shader.fragmentShader.replace(
        '#include <lights_fragment_end>',`
          vec3 probeWorld=cameraPosition-(vViewPosition*mat3(viewMatrix));
          vec3 probeUV=(probeWorld+vec3(7.25,.25,65.25))/vec3(16.,9.,79.);
          vec3 bounceRGB=texture(bounceLight,probeUV).rgb;
          irradiance+=bounceRGB*.86;
          #include <lights_fragment_end>`);
    };
  }
  scene.add(new T.HemisphereLight(0x87baff,0x7e7791,.63));
  const sun=new T.DirectionalLight(0xffb184,.82);
  sun.position.set(-7,19,-50);
  sun.target.position.set(0,0,-16);
  scene.add(sun,sun.target);
  sun.castShadow=!low;
  sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-18,right:18,top:18,bottom:-18,near:.5,far:85});
  sun.shadow.normalBias=.027; sun.shadow.bias=-.00018; sun.shadow.radius=3;
  scene.traverse(o=>{if(o.userData.moving)o.traverse(part=>part.castShadow=false);});
  const points=Array.from({length:low?5:12},()=>{
    const l=new T.PointLight(); scene.add(l); return l;
  });
  return camera=>{
    for(const l of lamps) l.dist=(l.x-camera.position.x)**2+(l.z-camera.position.z)**2;
    const score=l=>l.dist/Math.sqrt(l.power);
    lamps.sort((a,b)=>score(a)-score(b));
    points.forEach((light,i)=>{
      const l=lamps[i];
      if(!l){light.intensity=0;return;}
      light.position.set(l.x,l.y,l.z);
      light.color.set(l.color);
      light.distance=l.y>4?10:6;
      const cutoff=score(lamps[points.length]||{dist:500,power:1});
      const weight=1-T.MathUtils.smoothstep(score(l),cutoff*.58,cutoff);
      light.intensity=l.power*(l.y>4?.48:.67)*weight*(1-T.MathUtils.smoothstep(l.dist,90,260));
    });
  };
}
