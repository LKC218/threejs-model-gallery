import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// 一次全屏合成完成近距离深度遮蔽、印刷色调和纸粒。背景的透明度交给页面纸色。
export function createPaperFinish(renderer,planet){
  planet.world.updateMatrixWorld(true);
  const feet=planet.board.userData.feet.map(p=>planet.board.localToWorld(new T.Vector3(...p)));
  const target=new T.WebGLRenderTarget(1,1,{
    type:T.HalfFloatType,depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType),
    samples:Math.min(4,renderer.capabilities.maxSamples)
  });
  const size=new T.Vector2();
  const uniforms={sceneColor:{value:target.texture},depthMap:{value:target.depthTexture},
    texel:{value:new T.Vector2()},depthRange:{value:1},reach:{value:5},aoOnly:{value:false},withGlobe:{value:true},
    unproject:{value:new T.Matrix4()},cameraWorld:{value:new T.Matrix4()},feet:{value:feet},
    cabinetLocal:{value:planet.cabinet.matrixWorld.clone().invert()},sphereRadius:{value:planet.globe.userData.radius}};
  const shader=new T.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,blending:T.NoBlending,
    vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
      uniform sampler2D sceneColor,depthMap;
      uniform vec2 texel;uniform float depthRange,reach,sphereRadius;uniform bool aoOnly,withGlobe;varying vec2 vUv;
      uniform mat4 unproject,cameraWorld,cabinetLocal;uniform vec3 feet[4];
      float occlusion(vec2 offset,float center,vec2 slope){
        float neighbor=texture2D(depthMap,vUv+offset*texel).r*depthRange;
        float separation=center+dot(slope,offset)-neighbor;
        return smoothstep(.008,.075,separation)*(1.-smoothstep(.22,.56,separation));
      }
      void main(){
        vec4 sampleColor=texture2D(sceneColor,vUv);
        float depth=texture2D(depthMap,vUv).r*depthRange;
        vec2 slope=clamp(vec2(dFdx(depth),dFdy(depth)),vec2(-.045),vec2(.045));
        if(sampleColor.a<.001){gl_FragColor=vec4(0.);return;}
        vec3 color=sampleColor.rgb/max(sampleColor.a,.001);
        float ao=0.;
        for(int i=0;i<8;i++){
          float a=float(i)*.785398+.19;
          vec2 dir=vec2(cos(a),sin(a));
          ao+=.64*occlusion(dir*reach,depth,slope)+occlusion(dir*(reach*.30),depth,slope);
        }
        float visibility=1.-.68*ao/13.12;
        if(aoOnly){gl_FragColor=vec4(vec3(visibility)*sampleColor.a,sampleColor.a);return;}
        color*=visibility;
        vec4 view=unproject*vec4(2.*vUv-1.,2.*depth/depthRange-1.,1.);
        vec3 world=(cameraWorld*vec4(view.xyz/view.w,1.)).xyz;
        // 只在纸星表层合成柔和的环境反光与近物遮蔽，白纸的明度由纸张材质控制。
        float radius=length(world);
        float surface=1.-smoothstep(.065,.095,abs(radius-sphereRadius));
        if(withGlobe && surface>0.){
          vec3 n=world/max(radius,.001);
          float warm=pow(max(dot(n,normalize(vec3(.73,.63,.43))),0.),5.);
          float sky=pow(max(dot(n,normalize(vec3(-.85,.34,.24))),0.),4.);
          vec3 local=(cabinetLocal*vec4(world,1.)).xyz;
          vec3 q=max(abs(local-vec3(0.,.86,0.))-vec3(1.10,.86,.91),vec3(0.));
          float contact=.31*exp(-dot(q,q)/.43);
          for(int i=0;i<4;i++){
            vec3 d=world-feet[i];
            contact=max(contact,.29*exp(-dot(d,d)/.16));
          }
          color+=surface*(warm*vec3(.21,.105,.047)+sky*vec3(.038,.047,.074)+vec3(.021,.010,.013));
          color*=1.-surface*contact*vec3(1.0,1.17,.84);
        }
        float luminance=dot(color,vec3(.2126,.7152,.0722));
        float shoulder=smoothstep(.15,1.65,luminance);
        color*=mix(vec3(.98,.961,1.008),vec3(1.075,1.023,.979),shoulder);
        color=mix(vec3(dot(color,vec3(.2126,.7152,.0722))),color,1.038);
        gl_FragColor=vec4(max(color,vec3(0.)),sampleColor.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float grain=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))-.5;
        gl_FragColor.rgb=(gl_FragColor.rgb+grain*.014)*sampleColor.a;
      }`
  });
  const quad=new FullScreenQuad(shader);
  return function render(scene,camera,{aoOnly=false,withGlobe=true}={}){
    uniforms.aoOnly.value=aoOnly;uniforms.withGlobe.value=withGlobe;
    renderer.getDrawingBufferSize(size);
    if(target.width!==size.x || target.height!==size.y)target.setSize(size.x,size.y);
    uniforms.texel.value.set(1/size.x,1/size.y);
    camera.updateMatrixWorld();uniforms.unproject.value.copy(camera.projectionMatrixInverse);
    uniforms.cameraWorld.value.copy(camera.matrixWorld);
    uniforms.depthRange.value=camera.far-camera.near;
    uniforms.reach.value=T.MathUtils.clamp(.20*size.y*camera.zoom/(camera.top-camera.bottom),3,42);
    renderer.setRenderTarget(target);renderer.clear();renderer.render(scene,camera);
    renderer.setRenderTarget(null);quad.render(renderer);
  };
}
