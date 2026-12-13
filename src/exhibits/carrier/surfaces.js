import * as T from 'three';
import { mesh } from './geometry.js';

export function paintedTexture(width,height,draw) {
  const canvas=document.createElement('canvas');
  canvas.width=width; canvas.height=height;
  const ctx=canvas.getContext('2d');
  draw(ctx,width,height);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=8;
  return texture;
}

export function randomStream(seed) {
  return ()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
}

export function grainMap() {
  const rand=randomStream(350);
  const map=paintedTexture(128,128,(ctx,w,h)=>{
    const data=ctx.createImageData(w,h);
    for(let j=0;j<data.data.length;j+=4) {
      const value=125+Math.round((rand()-0.5)*72);
      data.data.set([value,value,value,255],j);
    }
    ctx.putImageData(data,0,0);
  });
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.colorSpace=T.NoColorSpace;
  map.repeat.set(6,4);
  return map;
}

function standard(name,color,roughness,metalness=0) {
  return new T.MeshStandardMaterial({name,color,roughness,metalness});
}

export function palette() {
  const grain=grainMap();
  const m={
    bodyPaint:standard('赭黄舱漆',0xbf922f,0.49,0.12),
    panel:standard('检修盖黄漆',0xd5a63e,0.46,0.13),
    rail:standard('护管粉末涂层',0xa9a896,0.43,0.2),
    nose:standard('石墨黑面漆',0x293230,0.48,0.24),
    inset:standard('深色凹槽',0x11171b,0.68),
    collar:standard('接口防护带',0x303632,0.61,0.15),
    frame:standard('炭黑底盘',0x22282a,0.63,0.3),
    trim:standard('金属折边',0x464950,0.43,0.57),
    seam:standard('舱缝与铰链',0x79675c,0.63,0.14),
    steel:standard('加工轮缘',0x66686a,0.35,0.76),
    rim:standard('轮缘折面',0x48494d,0.53,0.43),
    rubber:standard('硫化胎侧',0x242629,0.83),
    tread:standard('胎冠花纹',0x333332,0.81),
    cast:standard('轮毂黑色铸件',0x292d2e,0.49,0.53),
    utilityPaint:standard('灰绿附件漆',0x788078,0.47,0.08),
    lamp:standard('主灯扩散罩',0xfff9eb,0.24),
    amber:standard('琥珀指示灯',0xff751e,0.24),
    red:standard('尾部示宽灯',0x812326,0.31),
  };
  m.rubber.bumpMap=m.tread.bumpMap=grain;
  m.rubber.bumpScale=0.008; m.tread.bumpScale=0.005;
  m.lamp.emissive.setHex(0xf4faf4); m.lamp.emissiveIntensity=4.4;
  m.amber.emissive.setHex(0xff5414); m.amber.emissiveIntensity=2.2;
  m.red.emissive.setHex(0xff3215); m.red.emissiveIntensity=0.36;
  m.cargo=standard('连续斜纹涂装',0xffffff,0.47,0.09);
  m.cargo.map=paintedTexture(1536,768,(c,w,h)=>{
    c.fillStyle='#424b46'; c.fillRect(0,0,w,h);
    const u=x=>(x-2.35)/6.4*w, v=y=>(1-(y-1.85)/3.35)*h;
    // 两条斜边分别通过原图在同一侧壁平面上的取样点。
    const leading=y=>2.978+1.36*(y-3.641);
    const trailing=y=>5.797+1.21*(y-3.89);
    c.beginPath(); c.moveTo(u(leading(1.85)),v(1.85)); c.lineTo(u(leading(5.2)),v(5.2));
    c.lineTo(u(trailing(5.2)),v(5.2)); c.lineTo(u(trailing(1.85)),v(1.85));
    c.fillStyle='#d9a434'; c.fill();
    c.beginPath(); c.moveTo(u(7.74),v(1.85)); c.lineTo(u(8.66),v(3.58));
    c.lineTo(w,v(3.58)); c.lineTo(w,h); c.fill();
  });
  // 下折边承接灰绿地面反弹光，侧壁由下至上渐亮，顶盖保留本色。
  for (const mat of [m.bodyPaint,m.panel,m.cargo]) {
    mat.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec3 vPaintPosition;\n'+shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\nvPaintPosition=position;');
      shader.fragmentShader='varying vec3 vPaintPosition;\n'+shader.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\nfloat t=smoothstep(2.15,4.48,vPaintPosition.y);\n'+
        'vec3 bounce=mix(vec3(0.76,0.79,0.77),vec3(0.99,1.0,0.99),t);\n'+
        'diffuseColor.rgb*=mix(vec3(1.0),bounce,smoothstep(1.43,1.92,abs(vPaintPosition.z)));');
    };
  }
  return m;
}

export function drawBiohazard(ctx,x,y,size) {
  ctx.save();
  ctx.fillStyle='#18211e';
  ctx.font=size+'px "Segoe UI Symbol","Apple Symbols","Noto Sans Symbols 2",sans-serif';
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText('☣︎',x,y);
  ctx.restore();
}

export function markingLibrary() {
  const label=(name,w,h,draw)=>{
    const map=paintedTexture(w,h,draw);
    return new T.MeshStandardMaterial({name,map,transparent:true,depthWrite:false,roughness:0.54,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  };
  return {
    nx:label('设备舱铭牌',900,400,(c)=>{
      c.strokeStyle=c.fillStyle='#343b2e'; c.lineWidth=10;
      c.beginPath(); c.moveTo(12,24); c.lineTo(883,24); c.lineTo(883,273); c.lineTo(720,365);
      c.lineTo(12,365); c.closePath(); c.stroke();
      c.font='bold 158px Arial'; c.fillText('NX 05',42,196);
      c.font='bold 50px Arial'; c.fillText('CARGO UNIT',48,265);
      c.font='bold 52px Arial'; c.fillText('01',775,110);
    }),
    rear:label('后舱型号与检修符号',680,560,c=>{
      c.fillStyle=c.strokeStyle='#f3efcd'; c.font='bold 155px Arial'; c.fillText('D350',8,148);
      c.font='bold 143px Arial'; c.fillText('Carrier 1',8,296);
      c.lineWidth=9;
      for(const x of [56,222,382]) { c.beginPath(); c.arc(x,454,32,0,Math.PI*1.86); c.stroke(); }
      c.font='bold 51px Arial'; c.fillText('+',40,470); c.fillText('×',207,472); c.fillText('c',368,468);
    }),
    hazard:label('隔离运输标志',480,350,c=>{
      c.fillStyle='#dfad40';
      c.beginPath();c.arc(240,175,148,0,Math.PI*2);c.fill();
      drawBiohazard(c,240,173,252);
    }),
    nose:label('前脸型号',760,155,c=>{
      c.strokeStyle='#dfad40'; c.lineCap='square'; c.lineJoin='round'; c.lineWidth=12;
      const glyphs=[
        [[0,0],[89,0],[114,21],[114,69],[89,90],[0,90],[0,0]],
        [[0,0],[104,0],[104,40],[37,45],[104,49],[104,90],[0,90]],
        [[107,0],[1,0],[1,43],[100,43],[108,52],[108,85],[100,90],[0,90]],
        [[14,0],[99,0],[111,13],[111,77],[99,90],[12,90],[0,78],[0,13],[14,0],[100,86]]
      ];
      c.save(); c.translate(23,29); c.scale(1.4,1);
      for(const glyph of glyphs){ c.beginPath(); glyph.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y)); c.stroke(); c.translate(130,0); }
      c.restore();
    }),
    sidewall:label('模压胎侧字',1024,1024,(c)=>{
      c.translate(512,512); c.fillStyle='#484845'; c.textAlign='center'; c.font='bold 30px Arial';
      for(const [word,start] of [['STEEL BELTED   •   RADIAL',-0.75],['ALL TERRAIN    /    D350',2.45]]) {
        [...word].forEach((ch,i)=>{c.save(); c.rotate(start+i*0.066); c.fillText(ch,0,-435); c.restore();});
      }
    }),
  };
}

export function decal(parent,material,center,width,height,rotation=0) {
  const p=mesh(parent,material.name,new T.PlaneGeometry(width,height),material);
  p.castShadow=false; p.receiveShadow=true;
  p.position.set(...center); p.rotation.y=rotation;
  return p;
}

