import * as T from 'three';
import { randomStream } from './specs.js';

const up = new T.Vector3(0,1,0);
const V = (x,y,z) => new T.Vector3(x,y,z);

// A spray is drawn once at load time. The terminal buds, individual leaf blades and midribs
// share a single cutout, so distant twigs still have fine, irregular gaps against the sky.
function leafSpray() {
  const rand = randomStream(2026);
  const n = 384, pixels = new Uint8Array(4*n*n);
  function paint(x,y,u,v,width,leaf) {
    const length = Math.hypot(u,v);
    const a = u/length, b = v/length;
    const minX = Math.max(0,Math.floor(Math.min(x,x+u)-width));
    const minY = Math.max(0,Math.floor(Math.min(y,y+v)-width));
    const maxX = Math.min(n,Math.ceil(Math.max(x,x+u)+width));
    const maxY = Math.min(n,Math.ceil(Math.max(y,y+v)+width));
    const tint = .62+rand()*.32;
    for(let j=minY;j<maxY;j++) for(let i=minX;i<maxX;i++){
      const along = ((i-x)*a+(j-y)*b)/length;
      if(along<0 || along>1) continue;
      const across = ((i-x)*b-(j-y)*a)/width;
      const curve = leaf ? Math.sin(Math.PI*along)**.78 : 1;
      if(Math.abs(across)>curve) continue;
      const k=4*(j*n+i);
      const lum = tint*(.87+.12*along-.13*across+.13*(Math.abs(across)<.055));
      pixels[k] = leaf ? lum*234 : 97;
      pixels[k+1] = leaf ? lum*253 : 83;
      pixels[k+2] = leaf ? lum*205 : 64;
      pixels[k+3] = 255;
    }
  }
  function leaf(x,y,angle,size) {
    paint(x,y,size*Math.sin(angle),size*Math.cos(angle),size*(.13+rand()*.13),true);
  }
  paint(191,0,-17,320,2.9,false);
  for(let i=0;i<9;i++) {
    const t = .06+i*.093;
    const side = i%2===1 ? 1 : -1;
    const x = 191-17*t, y = 320*t;
    const dx = side*(86+rand()*50)*(1-.28*t), dy = 32+rand()*49;
    paint(x,y,dx,dy,1.45,false);
    for(let j=0;j<5;j++) {
      const f = .12+j*.16;
      const angle = side * (.97+(j%2===0 ? .92 : -.84)+rand()*.52);
      leaf(x+dx*f,y+dy*f,angle,36+rand()*40);
    }
    leaf(x+dx*.85,y+dy*.85,side*(.72+rand()*.57),52+rand()*18);
  }
  for(let j=-1;j<=1;j++) leaf(175,311,j*.78,58+rand()*11);
  const map = new T.DataTexture(pixels,n,n);
  map.colorSpace=T.SRGBColorSpace;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

function meshBatch(scene, name, material) {
  const positions=[], colors=[], normals=[], uv=[], indices=[];
  function vertex(p, n, c, u, v) {
    const index = positions.length/3;
    positions.push(p.x,p.y,p.z);
    normals.push(n.x,n.y,n.z);
    colors.push(c.r,c.g,c.b);
    uv.push(u,v);
    return index;
  }
  function finish() {
    const geometry=new T.BufferGeometry();
    for(const [id,array,size] of [['position',positions,3],['normal',normals,3],['color',colors,3],['uv',uv,2]]) {
      geometry.setAttribute(id,new T.Float32BufferAttribute(array,size));
    }
    geometry.setIndex(indices);
    const mesh=new T.Mesh(geometry,material);
    mesh.name=name;
    mesh.castShadow=mesh.receiveShadow=true;
    scene.add(mesh);
  }
  return {vertex,indices,finish};
}

function animateLeaves(material,clock) {
  material.customProgramCacheKey=()=> 'jiangnan-foliage';
  material.onBeforeCompile=shader=>{
    shader.uniforms.foliageTime=clock;
    shader.vertexShader='uniform float foliageTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float gust = sin(foliageTime*1.34 + position.x*.83 + position.z*.56);
      float flutter = sin(foliageTime*3.17 + dot(position,vec3(1.89,3.37,2.55)));
      transformed += vec3(gust*.033,flutter*.012,flutter*.016)*uv.y*(.13+.87*smoothstep(1.6,5.,position.y));
    `);
    // Use a rounded canopy normal on both faces. The reverse faces transmit skylight.
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      normal *= faceDirection;
    `);
  };
}

export function buildTrees(scene,spec,mats) {
  const clock={value:0}, rand=randomStream(96237);
  const pick=colors=>new T.Color(colors[Math.floor(rand()*colors.length)]);
  const foliage = new T.MeshStandardMaterial({
    vertexColors:true, roughness:.66, side:T.DoubleSide, map:leafSpray(), alphaTest:.37,
  });
  const leaf = new T.MeshStandardMaterial({vertexColors:true,roughness:.54,side:T.DoubleSide});
  animateLeaves(foliage,clock);
  animateLeaves(leaf,clock);
  const bark=mats.wood?.clone?.() ?? new T.MeshStandardMaterial();
  bark.vertexColors=true;
  const timber=meshBatch(scene,'樟树与槐树 · 枝干',bark);
  const sprays=meshBatch(scene,'庭院的树冠',foliage);
  const greens=meshBatch(scene,'攀藤、墙根野草与枝端嫩叶',leaf);
  const palette=[0x476838,0x3c5938,0x68813e,0x416646,0x48664b,0x667a45];
  const lower=[0x415b2a,0x284936,0x314e28,0x687332,0x487338,0x43693e];
  function woody(a,b,r0,r1,sides=5,trunk=null) {
    const axis=b.clone().sub(a), len=axis.length();
    axis.normalize();
    const normal=trunk?up:axis;
    const u=V(.34,.19,.89).cross(normal).normalize(), v=normal.clone().cross(u);
    const tint=pick([0xb9b9ba,0x9baba6,0xbdc9c2,0xadb6b8]);
    // Main stem courses share the same ring and continuous UVs through each bend.
    const c=trunk?(trunk.tint??=tint):tint;
    const bottom=trunk?.radius??r0;
    for(let i=0;i<=sides;i++) {
      const angle=i*Math.PI*2/sides;
      const radial=u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v,Math.sin(angle));
      const k=timber.vertex(a.clone().addScaledVector(radial,bottom),radial,c,i/sides*.5,trunk?a.y*.67:0);
      timber.vertex(b.clone().addScaledVector(radial,r1),radial,c,i/sides*.5,trunk?b.y*.67:len*.67);
      if(i) timber.indices.push(k-2,k,k+1,k-2,k+1,k-1);
    }
    if(trunk)trunk.radius=r1;
  }
  function blade(p,dir,side,c,n) {
    const mid=p.clone().addScaledVector(dir,.4);
    const k=greens.vertex(p,n,c,0,0);
    greens.vertex(mid.clone().add(side),n,c,.1,.4);
    greens.vertex(mid.clone().addScaledVector(n,side.length()*.29),n,c,.5,.4);
    greens.vertex(mid.clone().sub(side),n,c,.9,.4);
    greens.vertex(p.clone().add(dir),n,c,.5,1);
    greens.indices.push(k,k+1,k+2,k,k+2,k+3,k+1,k+4,k+2,k+2,k+4,k+3);
  }
  // The lobes and small central ridge hold their silhouette when viewed along the wall.
  function ivy(p,d,w,n) {
    const c=pick(lower).multiplyScalar(.52+.45*rand());
    const ridge=p.clone().addScaledVector(d,.36).addScaledVector(n,.008);
    const k=greens.vertex(ridge,n,c.clone().multiplyScalar(1.23),.5,.36);
    const rim=[[0,0],[-.39,-.13],[-.44,.06],[-.37,.22],[-.59,.41],
      [-.22,.48],[-.24,.61],[0,1],[.23,.59],[.21,.47],[.56,.37],[.35,.2],[.44,.07],[.36,-.14]];
    for(const [x,y] of rim) {
      const pos=p.clone().addScaledVector(d,y).addScaledVector(w,x).addScaledVector(n,rand()*.009-.004);
      const side=n.clone().addScaledVector(w,x*14).normalize();
      const edge=c.clone().multiplyScalar(.79+.19*rand()+.2*x);
      const i=greens.vertex(pos,side,edge,.5+x,y);
      if(i>k+1) greens.indices.push(k,i-1,i);
    }
    greens.indices.push(k,k+rim.length,k+1);
  }
  function crown(p,axis,diameter,detailed) {
    const count=detailed?5:4;
    const normal=axis.clone().addScaledVector(up,.81).normalize();
    for(let i=0;i<count;i++) {
      const a=i*6.28/count+rand()*.89;
      const dir=V(Math.cos(a),rand()*1.72-.88,Math.sin(a)).addScaledVector(axis,.41).normalize();
      const u=dir.clone().cross(V(rand()-.5,rand()*.86+.14,rand()-.5)).normalize();
      const len=diameter*(.57+rand()*.6);
      const c=pick(palette).multiplyScalar(1.15+rand()*.83);
      const n=normal.clone().addScaledVector(dir,.57).normalize();
      const end=p.clone().addScaledVector(dir,len);
      const j=sprays.vertex(p.clone().addScaledVector(u,-len*.46),n,c,0,0);
      sprays.vertex(p.clone().addScaledVector(u,len*.46),n,c,1,0);
      sprays.vertex(end.clone().addScaledVector(u,len*.46),n,c,1,1);
      sprays.vertex(end.clone().addScaledVector(u,-len*.46),n,c,0,1);
      sprays.indices.push(j,j+1,j+2,j,j+2,j+3);
      if(detailed && i<2) {
        blade(p,dir.multiplyScalar(.105+rand()*.095),u.multiplyScalar(.021+rand()*.023),pick(palette),n);
      }
    }
  }
  function twig(a,b,r,depth,detailed) {
    const axis=b.clone().sub(a);
    const length=axis.length();
    axis.normalize();
    woody(a,b,r,depth ? .71*r : .0015,depth>1 ? 6 : 4);
    if(!depth) {
      crown(b,axis,detailed?.88:1.15,detailed);
      return;
    }
    const azimuth=rand()*6.28;
    for(let i=0;i<3;i++){
      const phi=azimuth+i*2.094+rand()*.49;
      const f=i===0 ? 1 : .31+rand()*.63;
      const origin=a.clone().lerp(b,f);
      const dir=V(Math.cos(phi),rand()*1.24-.47,Math.sin(phi))
        .addScaledVector(axis,i===0?1.6:.72).normalize();
      const end=origin.clone().addScaledVector(dir,length*(.5+rand()*.28));
      twig(origin,end,r*(i===0?.68:.45),depth-1,detailed);
    }
  }
  function tree(s,side,offset,height,detail) {
    const x=spec.center(s)+side*offset;
    const pts=[V(x,-.16,-s)], trunk={};
    for(let i=1;i<=9;i++) {
      const prev=pts[i-1], r=.215*(1-i/11);
      const p=V(x+Math.sin(i*.81)*.22-side*i*.03,i*height/9,-s+Math.sin(i*1.43)*.16);
      pts.push(p);
      woody(prev,p,i===1?.33:r+.035,r,13,trunk);
      if(i<3) continue;
      for(let j=0;j<(detail?2:1);j++){
        const azimuth=(i*2.39+j*2.64+rand()*.66);
        const dx=Math.cos(azimuth);
        const aim=V(dx, .3+rand()*.98, Math.sin(azimuth));
        if(i<6 && detail) {
          aim.z*=.56;
          aim.y+=.28;
          aim.x=-side*(.43+Math.abs(dx)*.37);
        }
        const k=aim.normalize().multiplyScalar((1.55+rand()*.72)*(i===9?.61:1));
        twig(p,p.clone().add(k),r*.61,detail?3:2,detail);
      }
    }
  }
  tree(2.72,1,3.89,7.3,true);
  tree(19.57,-1,3.81,7.94,true);
  tree(15.46,1,9.59,8.25,false);
  for(const [s,side] of [[-8,-1],[7,-1],[24,1],[37,-1],[43,1],[57,-1],[63,1]]) {
    tree(s,side,9.51,9.42+rand()*2,false);
  }

  // A local basis follows each garden wall rather than the curved centre line.
  for(const [s,side,top] of [[3.5,1,1.79],[18.5,-1,1.95]]) {
    const slope=(spec.center(s+.1)-spec.center(s-.1))*5;
    const tangent=V(slope,0,-1).normalize(), out=V(-side,0,-side*slope).normalize();
    const origin=V(spec.center(s)+side*2.85,top,-s);
    for(let i=0;i<40;i++) {
      const t=(rand()*2.16-2.16)*side;
      const length=.13+1.06*rand()**2;
      let prev=origin.clone().addScaledVector(tangent,t).addScaledVector(out,.01);
      const turns=3+Math.floor(length*17);
      for(let j=0;j<turns;j++) {
        const f=(j+1)/turns;
        const tip=origin.clone().addScaledVector(tangent,t+.06*Math.sin(f*5+i)+.015*Math.sin(f*13+i))
          .addScaledVector(out,.03+.013*Math.sin(f*7+i)+.11*Math.max(0,1-length*f*4))
          .addScaledVector(up,-length*f);
        woody(prev,tip,.0037,.0024,3);
        const n=out.clone().addScaledVector(up,rand()*.84-.2).normalize();
        for(const sign of [-1,1]) {
          const size=(.047+rand()*.055)*(1-.25*f);
          const dir=tangent.clone().multiplyScalar(size*sign*(.18+rand()*.68))
            .addScaledVector(up,-size*(.3+rand()*.65)).addScaledVector(out,.011+rand()*.022);
          const w=n.clone().cross(dir).normalize().multiplyScalar(size*(.62+rand()*.24));
          const stalk=tip.clone().addScaledVector(dir,.32);
          woody(tip,stalk,.002,.001,3);
          ivy(stalk,dir,w,n);
        }
        prev=tip;
      }
    }
  }
  for(let i=0;i<348;i++) {
    const s=rand()*70-11, side=rand()>.5?1:-1;
    if((side===1 && s>12 && s<16) || (side===-1 && s>5 && s<11)) continue;
    const curb=rand()<.42;
    const p=V(spec.center(s)+side*(curb?2.31:2.63),.094,-s);
    const size=(.04+rand()**2*.23)*(curb?.51:1);
    for(let j=0;j<11;j++) {
      const a=rand()*6.28;
      const d=V(Math.sin(a),rand()*2.2,Math.cos(a)).normalize().multiplyScalar(size*(.48+rand()*.68));
      const lateral=d.clone().cross(up).normalize().multiplyScalar(size*(.029+rand()*.063));
      blade(p,d,lateral,pick(lower),V(0,.9,.1).normalize());
    }
  }
  timber.finish(); sprays.finish(); greens.finish();
  return {update(t){ clock.value=t; }};
}
