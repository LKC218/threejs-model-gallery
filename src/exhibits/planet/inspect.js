import * as T from 'three';

// 每次渲染临时映射材质，保留原模型的多材质组、顶点色、纹理与显示状态。
export function createInspection(renderer){
  const cache=new WeakMap(),wireScene=new T.Scene(),proxies=new WeakMap();
  const clay=new T.MeshStandardMaterial({color:0xbdb9b4,roughness:0.86,side:T.DoubleSide});
  const normals=new T.MeshNormalMaterial({side:T.DoubleSide});
  const depthSpan={value:new T.Vector2(0,1)};
  const depth=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{span:depthSpan},
    vertexShader:'varying float z;void main(){vec4 p=modelViewMatrix*vec4(position,1.);z=-p.z;gl_Position=projectionMatrix*p;}',
    fragmentShader:'varying float z;uniform vec2 span;void main(){float v=1.-clamp((z-span.x)/span.y,0.,1.);gl_FragColor=vec4(vec3(v),1.);}'});
  const occluder=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
  const ink=new T.MeshBasicMaterial({color:0x554e68,wireframe:true,toneMapped:false,depthWrite:false});
  function mapped(m,channel){
    if(channel==='clay')return clay;if(channel==='normal')return normals;if(channel==='depth')return depth;
    let variants=cache.get(m);if(!variants){variants={};cache.set(m,variants);}
    if(!variants[channel]){
      if(channel==='albedo')variants[channel]=new T.MeshBasicMaterial({color:m.color,map:m.map,vertexColors:m.vertexColors,side:m.side,toneMapped:false});
      else variants[channel]=new T.MeshBasicMaterial({color:new T.Color().setRGB(m[channel],m[channel],m[channel],T.SRGBColorSpace),side:m.side,toneMapped:false});
    }
    return variants[channel];
  }
  function surfaces(scene,camera,root,channel,render){
    if(channel==='beauty'||channel==='ao'){render();return;}
    if(channel==='depth'){
      camera.updateMatrixWorld();
      const box=new T.Box3().setFromObject(root).applyMatrix4(camera.matrixWorldInverse);
      depthSpan.value.set(-box.max.z,Math.max(0.01,box.max.z-box.min.z));
    }
    const original=[];
    root.traverse(o=>{
      if(!o.isMesh)return;
      original.push([o,o.material]);
      o.material=Array.isArray(o.material)?o.material.map(m=>mapped(m,channel)):mapped(o.material,channel);
    });
    try{renderer.render(scene,camera);}finally{for(const [o,m] of original)o.material=m;}
  }
  function wires(scene,camera,target,only){
    // 先把当前姿态的所有表面写入深度，再画选中物体的三角边。
    wireScene.clear();target.traverseVisible(o=>{
      if(!o.isMesh)return;
      let proxy=proxies.get(o);
      if(!proxy){proxy=new T.Mesh(o.geometry,ink);proxy.matrixAutoUpdate=false;proxies.set(o,proxy);}
      o.updateWorldMatrix(true,false);proxy.matrix.copy(o.matrixWorld);proxy.matrixWorldNeedsUpdate=true;wireScene.add(proxy);
    });
    const clear=renderer.autoClear,override=scene.overrideMaterial;
    renderer.autoClear=false;
    try{
      if(only)renderer.clear();else renderer.clearDepth();
      scene.overrideMaterial=occluder;renderer.render(scene,camera);scene.overrideMaterial=override;
      renderer.render(wireScene,camera);
    }finally{renderer.autoClear=clear;scene.overrideMaterial=override;}
  }
  return {surfaces,wires};
}
