import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import bytes from './belfast.hdr';
import { randomStream } from './specs.js';

// Integrate a shallow cloud volume once, in the same radiance map used for image-based lighting.
export function sunset(renderer, scene, low) {
  const hdr = new HDRLoader().parse(bytes);
  const panorama = new T.DataTexture(hdr.data, hdr.width, hdr.height, T.RGBAFormat, hdr.type);
  Object.assign(panorama, {flipY:true, wrapS:T.RepeatWrapping, minFilter:T.LinearFilter, magFilter:T.LinearFilter, needsUpdate:true});
  const rng = randomStream(96);
  const noise = new T.Data3DTexture(Uint8Array.from({length:64**3}, () => rng()*256),64,64,64);
  noise.format = T.RedFormat;
  noise.minFilter = noise.magFilter = T.LinearFilter;
  noise.wrapS = noise.wrapT = noise.wrapR = T.RepeatWrapping;
  noise.needsUpdate = true;
  const w = low ? 1024 : 2048;
  const target = new T.WebGLRenderTarget(w,w/2,{ type:T.HalfFloatType, depthBuffer:false });
  const mat = new T.ShaderMaterial({
    uniforms:{panorama:{value:panorama}, layers:{value:noise}},
    vertexShader:'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader:`
    varying vec2 v;
    uniform highp sampler3D layers;
    uniform sampler2D panorama;
    float density(vec3 p){
      vec3 q=p/64.;
      return textureLod(layers,q,0.).r*.51 + textureLod(layers,q*2.12,0.).r*.26 +
        textureLod(layers,q*4.25,0.).r*.13 + textureLod(layers,q*8.6,0.).r*.07 + textureLod(layers,q*17.4,0.).r*.03;
    }
    void main(){
      float a=(v.x-.5)*6.283185, b=(v.y-.5)*3.141593;
      vec3 d=vec3(cos(a)*cos(b),sin(b),sin(a)*cos(b));
      vec3 sky=texture2D(panorama,vec2(v.x+.395,.5+(v.y-.5)*.78)).rgb;
      float h=max(0.,d.y), warm=pow(max(0.,dot(d,normalize(vec3(.1,.12,-1.)))),3.);
      vec3 cool=vec3(.045,.116,.289);
      vec3 peach=mix(vec3(.17,.15,.27),vec3(.67,.167,.076),warm);
      vec3 tint=mix(peach,cool,smoothstep(.06,.49,h));
      vec3 col=tint*pow(max(sky,vec3(.01)),vec3(.73));
      col+=vec3(1.,.31,.07)*warm*1.1*exp(-h*12.);
      if(h>.06){
        float tr=1.;
        vec3 sum=vec3(0.);
        vec3 ray=d/max(h,.125);
        for(int i=0;i<12;i++){
          float f=(float(i)+.5)/12.;
          vec3 p=ray*(2.1+1.65*f)+vec3(12.4,5.,4.);
          float n=density(p);
          float den=smoothstep(.49,.70,n-.35*pow(abs(f-.5)*2.,3.))*.49;
          float light=clamp(.53+3.5*(n-density(p+vec3(-.14,.1,-.34))),.0,1.);
          vec3 shadow=vec3(.041,.057,.137)*(1.+warm);
          vec3 sun=mix(vec3(.26,.25,.4),vec3(2.,.44,.2),warm);
          sum+=tr*den*mix(shadow,sun,light*light);
          tr*=1.-den;
        }
        col=mix(col,col*tr+sum,.92*smoothstep(.065,.22,h));
      }
      gl_FragColor=vec4(mix(vec3(.065,.077,.13),col,smoothstep(-.08,.015,d.y)),1.);
    }`});
  const screen = new T.Mesh(new T.PlaneGeometry(2,2),mat);
  renderer.setRenderTarget(target);
  renderer.render(screen,new T.Camera());
  renderer.setRenderTarget(null);
  screen.geometry.dispose(); mat.dispose(); noise.dispose(); panorama.dispose();
  const pmrem = new T.PMREMGenerator(renderer);
  const sky = target.texture;
  sky.mapping = T.EquirectangularReflectionMapping;
  scene.environment = pmrem.fromEquirectangular(sky).texture;
  scene.environmentIntensity = .25;
  scene.background = sky;
  pmrem.dispose();
}
