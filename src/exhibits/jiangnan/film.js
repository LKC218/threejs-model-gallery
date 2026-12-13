import * as T from 'three';

export function reflectionPass(renderer){
  const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType});
  const virtual=new T.PerspectiveCamera(), dir=new T.Vector3();
  const matrix=new T.Matrix4(), up=new T.Vector3(0,1,0);
  return { matrix, texture:target.texture, resize:(w,h)=>target.setSize(w,h),
    render(scene,camera,road){
      virtual.copy(camera);
      virtual.position.y*=-1;
      camera.getWorldDirection(dir);
      dir.y*=-1;
      virtual.up.copy(up).applyQuaternion(camera.quaternion);
      virtual.up.y*=-1;
      virtual.lookAt(dir.add(virtual.position));
      virtual.updateMatrixWorld();
      matrix.set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1)
        .multiply(virtual.projectionMatrix).multiply(virtual.matrixWorldInverse);
      road.visible=false;
      renderer.setRenderTarget(target);
      renderer.render(scene,virtual);
      renderer.setRenderTarget(null);
      road.visible=true;
    }};
}

const vertexShader='varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const metering=`
uniform sampler2D frame,previous;
uniform float speed;
void main(){
  float logY=0.;
  for(int i=0;i<5;i++) for(int j=0;j<5;j++){
    vec3 c=textureLod(frame, vec2(.18+.16*float(i),.18+.16*float(j)),5.).rgb;
    logY+=log(.012+dot(c,vec3(.22,.7,.08)));
  }
  float exposure=clamp(.098/exp(logY*.04),.55,1.12);
  gl_FragColor=vec4(mix(texture2D(previous,vec2(.5)).r,exposure,speed),0.,0.,1.);
}`;

const fragmentShader=`
varying vec2 v;
uniform sampler2D frame,depth,eye;
uniform vec2 pixel,proj;
uniform mat4 lastView;
uniform vec3 worldUp;
uniform float eyeHeight;
uniform float time;
uniform bool low;
float noise(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
float distanceAt(vec2 p){
  return .045*145./(145.-textureLod(depth,p,0.).r*(145.-.045));
}
vec3 positionAt(vec2 p){
  return vec3((p*2.-1.)*proj,-1.)*distanceAt(p);
}
float obscurance(vec2 p,float seed){
  p=(floor(p/pixel)+.5)*pixel;
  vec3 c=positionAt(p);
  if(c.z < -30.) return 1.;
  vec3 n=normalize(cross(positionAt(p+vec2(pixel.x,0.))-c,positionAt(p+vec2(0.,pixel.y))-c));
  float ao=0.;
  vec2 d=vec2(cos(seed*6.28),sin(seed*6.28));
  for(int i=0;i<12;i++){
    float r=(float(i)+.4+seed)/12.;
    vec3 b=positionAt(p+d*(.005+.15*r*r)/(-c.z*proj))-c;
    ao+=max(0.,dot(n,b)-.005)*inversesqrt(.0001+dot(b,b))/(1.+22.*dot(b,b));
    d=mat2(-.737,.676,-.676,-.737)*d;
  }
  return max(.26,1.-ao*.28);
}
// Short screen-space rays keep small contacts (e.g. wheel rims) in the reflection.
// For long rays or disocclusions retain the independent planar pass.
vec3 contacts(vec3 c,vec3 start,float seed){
  if(abs(dot(start,worldUp)+eyeHeight)>.014 || start.z < -11.) return c;
  vec3 dir=reflect(normalize(start),worldUp);
  float travel=.04+seed*.04;
  for(int i=0;i<13;i++){
    vec3 pt=start+dir*travel;
    if(pt.z>-.12) break;
    vec2 hit=.5-.5*pt.xy/(pt.z*proj);
    if(any(greaterThan(abs(hit-.5),vec2(.495))))break;
    float dz=-pt.z-distanceAt(hit);
    if(dz>0. && dz<.12 && travel>.15){
      vec3 reflected=textureLod(frame,hit,1.).rgb;
      return mix(c,reflected,.11*(1.-smoothstep(.5,2.4,travel)));
    }
    travel+=.054+travel*.215;
  }
  return c;
}
vec3 film(vec3 x){
  x=max(vec3(0.),x-.002);
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
}
void main(){
  vec2 q=v-.5;
  float rr=dot(q,q);
  vec2 p=.5+q*(.98+.04*rr);
  // Small beads at the rim briefly refract the scene as they slide off the lens.
  if(abs(q.x)>.42){
    vec2 stretch=vec2(proj.x/proj.y,1.);
    for(int i=0;i<3;i++){
      float f=float(i), age=fract(time*.034+f*.37);
      vec2 center=vec2(i==1?.953:.036+.023*f,.84-.163*f-.32*age*age);
      vec2 d=(v-center)*stretch;
      float radius=(.004+.002*f)*smoothstep(.02,.14,age)*(1.-smoothstep(.29,.42,age));
      float r=length(d)/max(radius,.00001);
      p+=d*1.6*(1.-smoothstep(.38,1.,r));
    }
  }
  vec2 ca=q*rr*.0016;
  vec3 c=texture2D(frame,p).rgb;
  c.r=texture2D(frame,p+ca).r;
  c.b=texture2D(frame,p-ca).b;
  float seed=noise(gl_FragCoord.xy);
  if(!low){
    vec3 pos=positionAt(p);
    c=contacts(c,pos,seed);
    vec4 old=lastView*vec4(pos,1.);
    vec2 blur=clamp(old.xy/max(.01,old.w)*.5+.5-p,vec2(-.022),vec2(.022))*.24;
    c=mix(c,(texture2D(frame,p+blur).rgb+texture2D(frame,p+blur*.5).rgb)*.5,.38);
    c*=obscurance(p,seed);
  }
  vec3 halo=vec3(0.);
  for(int i=2;i<8;i++){
    vec3 a=textureLod(frame,p,float(i)).rgb;
    halo+=max(vec3(0.),a-.48)*.033;
  }
  // A short, soft shoulder on lamp cores, with only a little diffusion on dark surfaces.
  c=mix(c,textureLod(frame,p,1.).rgb,.035)+halo;
  c*=texture2D(eye,vec2(.5)).r*(1.04-rr*.69);
  vec3 rgb=film(c);
  rgb=mix(vec3(dot(rgb,vec3(.21,.72,.07))),rgb,1.04);
  rgb=pow(max(rgb,vec3(0.)),vec3(.4545));
  rgb+=vec3(.009,.014,.026)*(1.-rgb);
  rgb+=(noise(gl_FragCoord.xy+fract(time)*231.)-.5)*.032;
  gl_FragColor=vec4(rgb,1.);
}`;

export function filmPass(renderer,low){
  const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,samples:low?0:4,generateMipmaps:true,
    minFilter:T.LinearMipmapLinearFilter,depthTexture:new T.DepthTexture(1,1)});
  let front=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false}),back=front.clone();
  const plane=new T.PlaneGeometry(2,2), camera=new T.Camera();
  const prev=new T.Matrix4();
  const uniforms={frame:{value:target.texture}, depth:{value:target.depthTexture}, previous:{value:null},speed:{value:1},
    lastView:{value:new T.Matrix4()},worldUp:{value:new T.Vector3()},eyeHeight:{value:0},
    eye:{value:null},time:{value:0},pixel:{value:new T.Vector2()},proj:{value:new T.Vector2()},low:{value:low}};
  const pass=fragmentShader=>new T.Mesh(plane,new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,depthTest:false,depthWrite:false}));
  const meter=pass(metering), composite=pass(fragmentShader);
  return {
    resize(w,h){target.setSize(w,h);uniforms.pixel.value.set(1/w,1/h);},
    render(scene,view,t,dt){
      renderer.setRenderTarget(target);
      renderer.render(scene,view);
      uniforms.time.value=t;
      if(!dt)prev.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse);
      uniforms.lastView.value.multiplyMatrices(prev,view.matrixWorld);
      prev.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse);
      uniforms.worldUp.value.set(0,1,0).transformDirection(view.matrixWorldInverse);
      uniforms.eyeHeight.value=view.position.y;
      uniforms.proj.value.set(1/view.projectionMatrix.elements[0],1/view.projectionMatrix.elements[5]);
      uniforms.previous.value=back.texture;
      uniforms.speed.value=dt===0?1:1-Math.exp(-dt*1.65);
      renderer.setRenderTarget(front);
      renderer.render(meter,camera);
      uniforms.eye.value=front.texture;
      renderer.setRenderTarget(null);
      renderer.render(composite,camera);
      [front,back]=[back,front];
    }
  };
}
