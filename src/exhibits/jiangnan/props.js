import * as T from 'three';
import { buildSedan } from './props-sedan.js';
import { randomStream } from './specs.js';

const PI = Math.PI, TAU = PI * 2, up = new T.Vector3(0, 1, 0);
const black = 0x19191b, rubber = 0x201d20, chrome = 0xbcb8aa, rust = 0x754532;
const V = (a) => new T.Vector3(...a);

export function buildProps(scene,spec,mats) {
  const lights=[], obstacles=[], k=kit(scene,mats), rand=randomStream(6814);
  powerLines(k,spec,lights,obstacles,rand);
  const update=buildSedan(scene,kit,spec,lights,obstacles);
  for (const [s,d,reverse,basket,trike,color] of [
    [3.02,1,false,true,false,0x20312d],[-3.2,-1,true,false,false,black],
    [11,1,true,false,false,0x411e22],[15.3,-1,true,false,true,0x233327],
    [23.3,1,false,false,false,black],[41,-1,true,true,false,0x4a2823],
  ]) {
    const x = spec.center(s)+d*(trike?1.38:2.358);
    const yaw=Math.atan((spec.center(s-1)-spec.center(s+1))*.5)+(reverse?PI:0);
    k.begin(x,trike?0:.1,-s,yaw);
    bicycle(k,color,basket,trike);
    for (const z of [-.55,0,.55]) {
      const p=k.world([0,0,z]);
      obstacles.push({x:p.x,z:p.z,r:trike?.53:.2});
    }
  }
  courtyards(k,spec,rand,obstacles);
  k.finish();
  return {lights,obstacles,update};
}

// Transform small parts into indexed batches, retaining vertex colours so that
// poles, spokes, leaves, etc. don't require a draw call for every variation.
function kit(scene, mats) {
  const standard = (roughness, metalness = 0) =>
    new T.MeshStandardMaterial({ vertexColors: true, roughness, metalness });
  const materials = {
    matte: standard(.83), iron: standard(.39, .53), paint: standard(.23, .35),
    glass: standard(.115, .6), pole: mats?.concrete?.clone?.() ?? standard(.88),
    leaf: standard(.63),
    lit: new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(6, 6, 6) }),
    hot: new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(27, 27, 27) }),
  };
  materials.leaf.side = T.DoubleSide;
  materials.window=standard(.075,.35);
  Object.assign(materials.window,{transparent:true,opacity:.54,depthWrite:false,side:T.DoubleSide});
  materials.coach=standard(.24,.13);
  materials.pole.vertexColors = true;
  const batches = new Map();
  const ident = new T.Quaternion(), base = new T.Matrix4();
  const m = new T.Matrix4(), n = new T.Matrix3(), v = new T.Vector3(), tint = new T.Color();
  function begin(x = 0, y = 0, z = 0, yaw = 0) {
    base.makeRotationY(yaw).setPosition(x, y, z);
  }
  function world(p) { return V(p).applyMatrix4(base); }
  function add(g, color, p = [0,0,0], scale = [1,1,1], q = ident, kind = 'matte') {
    if (!batches.has(kind)) batches.set(kind, {position: [], normal: [], color: [], uv: [], index: []});
    const b = batches.get(kind), a = g.attributes, offset = b.position.length / 3;
    tint.set(color);
    m.compose(V(p), q, V(scale)).premultiply(base);
    n.getNormalMatrix(m);
    for (let i = 0; i < a.position.count; i++) {
      v.fromBufferAttribute(a.position, i).applyMatrix4(m);
      b.position.push(v.x, v.y, v.z);
      v.fromBufferAttribute(a.normal, i).applyNormalMatrix(n);
      b.normal.push(v.x, v.y, v.z);
      b.color.push(tint.r, tint.g, tint.b);
      b.uv.push(a.uv?.getX(i) ?? 0, a.uv?.getY(i) ?? 0);
    }
    const count = g.index?.count ?? a.position.count;
    for (let i = 0; i < count; i++) b.index.push(offset + (g.index?.getX(i) ?? i));
  }
  const cube = new T.BoxGeometry(), unit = new T.CylinderGeometry(1,1,1,8);
  const sphere = new T.SphereGeometry(1, 12, 7);
  function box(p, size, col, kind, angle) {
    add(cube, col, p, size, angle && new T.Quaternion().setFromEuler(new T.Euler(...angle)), kind);
  }
  function oval(p, size, col, kind) { add(sphere, col, p, size, ident, kind); }
  function rod(a, b, radius, col, kind = 'iron', geom = unit) {
    const delta = V(b).sub(V(a)), mid = V(a).addScaledVector(delta, .5);
    const length = delta.length();
    add(geom, col, mid.toArray(), [radius,length,radius], new T.Quaternion().setFromUnitVectors(up,delta.normalize()),kind);
  }
  function cylinder(p, top, bottom, h, col, kind, sides = 16) {
    add(new T.CylinderGeometry(top,bottom,h,sides), col, p, undefined, ident, kind);
  }
  function tube(points, r, col, kind = 'iron', steps = 12, sides = 5) {
    add(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(V)),steps,r,sides),col,undefined,undefined,ident,kind);
  }
  function ring(p, r, radius, col, kind, axis = 'x', seg = 32) {
    const torus = new T.TorusGeometry(r,radius,6,seg);
    if (axis === 'x') torus.rotateY(PI/2);
    if (axis === 'y') torus.rotateX(PI/2);
    add(torus, col, p, undefined, ident, kind);
  }
  function shadow(x, y, z, rx, rz) {
    if (!materials.shadow) {
      const pixels = new Uint8Array(64*64*4);
      for (let i=0;i<4096;i++) {
        const d = Math.hypot(i%64 - 31.5, Math.floor(i/64) - 31.5) / 31.5;
        pixels[i*4+3] = Math.max(0,1-d*d)**1.72*179;
      }
      const map = new T.DataTexture(pixels,64,64);
      map.magFilter = T.LinearFilter;
      map.needsUpdate = true;
      materials.shadow = new T.MeshBasicMaterial({ map, transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1,polygonOffsetUnits:-1 });
    }
    add(new T.PlaneGeometry(rx*2,rz*2).rotateX(-PI/2),0xffffff,[x,y+.003,z],undefined,ident,'shadow');
  }
  function label(title, bg, ink, sub = '') {
    if (typeof document === 'undefined') return 'matte';
    if (materials[title]) return title;
    const c = document.createElement('canvas'), poster = !!sub;
    c.width=512; c.height=poster?668:160;
    const ctx=c.getContext('2d');
    ctx.fillStyle=bg;
    ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle=ink;
    ctx.strokeStyle=ink;
    ctx.lineWidth=5;
    ctx.strokeRect(9,9,c.width-18,c.height-18);
    ctx.textAlign='center';
    ctx.font='bold 110px SimHei, sans-serif';
    ctx.fillText(title,256,122,464);
    if (poster) {
      ctx.font='bold 74px SimSun,serif';
      sub.split('|').forEach((line,i)=>ctx.fillText(line,256,232+93*i,440));
      ctx.fillRect(30,151,452,5);
    }
    const map=new T.CanvasTexture(c);
    map.colorSpace=T.SRGBColorSpace;
    materials[title]=new T.MeshStandardMaterial({map,roughness:.65});
    return title;
  }
  function finish() {
    for (const [name,b] of batches) {
      const geom = new T.BufferGeometry();
      for(const attr of ['position','normal','color','uv'])
        geom.setAttribute(attr,new T.Float32BufferAttribute(b[attr],attr==='uv'?2:3));
      geom.setIndex(b.index);
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
      const obj = new T.Mesh(geom, materials[name]);
      obj.name = '巷内陈设 · '+name;
      obj.receiveShadow=obj.castShadow=!['hot','lit','shadow'].includes(name);
      scene.add(obj);
    }
  }
  return { begin,world,add,box,oval,rod,cylinder,tube,ring,shadow,label,finish };
}

function powerLines(k, spec, lights, obstacles, rand) {
  const {begin,add,box,oval,rod,cylinder,tube,ring,shadow,label}=k;
  const poles = [
    [-11,-1,1,0],[5,1,1,.1],[19,-1,1,.1],[35,-1,0,0],[46,1,1,0],[61,1,0,0],
  ].map(([s,d,lamp,y])=>({x:spec.center(s)+d*(y?2.33:1.74),s,d,lamp,y}));
  const post = new T.CylinderGeometry(.09,.159,8.78,16);
  const uv=post.attributes.uv;
  for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*.34,uv.getY(i)*2.9);
  for (const [i,{x,s,d,lamp,y}] of poles.entries()) {
    begin(x,y,-s);
    add(post,0xe2dacb,[0,4.39,0],undefined,undefined,'pole');
    shadow(0,0,0,.39,.44);
    obstacles.push({x,z:-s,r:.19});
    cylinder([0,.105,0],.174,.187,.21,0x59564b);
    for (let j=0;j<5;j++) cylinder([0,.37+.105*j,0],.158,.159,.106,j%2?0xe6b836:0x20201d);
    for(const h of [3.76,4.04,4.45,5.55,5.8,7.12,8.22]) {
      const r=.164-h*.0076;
      cylinder([0,h,0],r,r,.063,0x49403b,'iron');
      box([0,h,-r],[.13,.09,.045],rust,'iron');
    }
    for (const h of [7.12,8.22]) {
      box([-d*.48,h,.12],[1.92,.081,.079],0x51493d,'iron');
      rod([0,h-.58,.101],[-d*1.15,h,.12],.024,rust);
      for (let j=0;j<4;j++) {
        const u=-d*(j*.55-.33);
        rod([u,h,.12],[u,h+.24,.12],.023,black);
        for (let l=0;l<3;l++) cylinder([u,h+.117+l*.046,.12],.049,.078,.045,0x8d9384,'paint',8);
      }
    }
    box([-d*.205,3.95,.03],[.258,.41,.2],0x4f584e);
    box([-d*.34,3.95,.03],[.021,.37,.178],0x728075);
    ring([-.18*d,5.24,.09],.296,.034,black,'matte','z');
    tube([[0,5.79,0],[-.14*d,5.55,.07],[-.16*d,4.59,.08],[-.19*d,4.11,.06]],.018,black);
    if (lamp) {
      tube([[0,4.45,0],[-.37*d,4.6,0],[-1.13*d,4.89,0],[-1.47*d,4.91,0],[-1.52*d,4.77,0]],.038,0x777262);
      rod([0,4.04,0],[-1.07*d,4.87,0],.021,rust);
      tube([[0,5.55,0],[-.65*d,4.64,.044],[-1.47*d,4.86,0]],.009,black);
      const u=-1.52*d;
      cylinder([u,4.71,0],.071,.074,.15,0x4a4e42,'iron');
      cylinder([u,4.602,0],.076,.259,.113,0x295247,'paint',24);
      ring([u,4.542,0],.253,.013,0x26352f,'paint','y');
      cylinder([u,4.54,0],.24,.23,.013,0xffb34d,'lit',24);
      oval([u,4.503,0],[.097,.092,.097],0xffce88,'hot');
      lights.push({x:x+u,y:4.42+y,z:-s,color:0xffa74e,power:31});
    }
    const adverts = [
      ['疏通','#cdc8a0','#412c24','下 水 道|修理水管|上门服务|传呼 126|呼 76182'],
      ['修理','#e0c693','#852923','彩电冰箱|洗衣机|家电维修|上门服务|电 376281'],
      ['出租','#ccc6a8','#37332e','单 间|有 水 电|价格面议|联 系|电 812579'],
    ];
    for(let j=0;j<3;j++) {
      const [title,bg,ink,sub] = adverts[(i+j)%3];
      const h=1.04+j*.355;
      const a=-d*(.21+j*.63+rand()*.45);
      add(new T.CylinderGeometry(.163-h*.0077,.166-h*.0077,.337,9,1,true,a-.79,1.58),
        0xe9e2d1,[0,h,0],undefined,undefined,label(title,bg,ink,sub));
    }
  }
  begin();
  function wire(a,b,sag,r) {
    const points=[];
    for(let j=0;j<=8;j++) {
      const t=j/8;
      const p=V(a).lerp(V(b),t);
      p.y-=4*sag*t*(1-t);
      points.push(p.toArray());
    }
    tube(points,r,0x16151b,'matte',14,4);
  }
  for (let i=1; i<poles.length; i++) {
    const a=poles[i-1], b=poles[i];
    for(let j=0;j<8;j++) {
      const h=(j<4?7.36:8.46);
      const anchor = p=>[p.x-p.d*.48+(j%4-1.5)*.55,h+p.y,-p.s+.12];
      wire(anchor(a),anchor(b),.54+rand()*.42,.014);
    }
    for(let j=0;j<5;j++) {
      const anchor=p=>[p.x+(j-2)*.056,5.8+p.y-j*.061,-p.s];
      wire(anchor(a),anchor(b),j===4?.79:.49+.034*j,j===1?.042:.016);
    }
    for(let j=0;j<7;j++) {
      const s=a.s+1+(b.s-a.s-2)*rand(), side=j%2?-1:1;
      const p=j<4?a:b;
      wire([p.x,5.65+rand()*.26,-p.s],[spec.center(s)+side*3.15,4.13+rand()*1.78,-s],.32+rand()*.58,.012);
    }
  }
}

// Axles are along X. The carrier trike shares the same front end and crank.
function bicycle(k, frame, basket, trike) {
  const {box,oval,rod,ring,tube,shadow}=k;
  function wheel(x,z) {
    const y=.353;
    ring([x,y,z],.329,.024,rubber,'matte','x',40);
    ring([x,y,z],.307,.013,chrome,'iron');
    rod([x-.067,y,z],[x+.067,y,z],.031,chrome);
    for(let j=0;j<28;j++) {
      const a=j*TAU/28, d=j%2?1:-1;
      rod([x+d*.037,y+.022*Math.sin(a+d),z+.022*Math.cos(a+d)],
        [x,y+.305*Math.sin(a),z+.305*Math.cos(a)],.0017,0xb7afa2);
    }
    const pts=Array.from({length:9},(_,i)=>[x,y+Math.sin(i*.36+.12)*.384,z+Math.cos(i*.36+.12)*.384]);
    tube(pts,.026,frame,'paint',18);
    for(const d of [-1,1]) rod([x+d*.055,y,z],[x,y+.13,z-.355],.0045,chrome);
    shadow(x,0,z,.15,.47);
  }
  wheel(0,.56);
  if(trike) {
    shadow(0,0,-.64,.73,1.19);
    for (const d of [-1,1]) wheel(d*.47,-.61);
    rod([-.49,.353,-.61],[.49,.353,-.61],.036,black);
    for(const d of [-1,1]) rod([d*.28,.353,-.61],[0,.296,-.063],.018,frame);
    box([0,.45,-.72],[.84,.08,1.06],0x533728);
    for(const d of [-1,1]) {
      box([d*.408,.625,-.72],[.031,.325,1.04],0x4c7063,'paint');
      box([0,.625,-.72+d*.52],[.84,.325,.029],0x53796c,'paint');
      for(let i=0;i<5;i++) box([d*.427,.625,-1.21+i*.245],[.019,.325,.035],0x293f37,'iron');
      box([d*.415,.802,-.72],[.04,.037,1.1],rust,'iron');
      box([d*.28,.639,-1.26],[.124,.057,.018],0xab201b,'paint');
    }
  } else {
    wheel(0,-.55);
    for(const d of [-1,1]) {
      rod([d*.055,.353,-.55],[0,.79,-.197],.012,frame);
      rod([d*.055,.353,-.55],[d*.044,.296,-.063],.013,frame);
      rod([d*.067,.353,-.55],[d*.084,.811,-.715],.009,chrome);
      rod([d*.084,.811,-.843],[d*.084,.811,-.243],.012,chrome);
    }
    for(let i=0;i<6;i++) rod([-.084,.811,-.843+i*.116],[.084,.811,-.843+i*.116],.008,chrome);
    box([0,.752,-.847],[.096,.049,.024],0xb11b09,'paint');
    box([.066,.326,-.305],[.036,.112,.463],frame,'paint',[.12,0,0]);
    ring([.073,.296,-.063],.093,.011,chrome,'iron');
    rod([.051,.296,-.063],[.071,.296,-.063],.094,frame);
  }
  rod([0,.296,-.063],[0,.914,-.218],.021,frame);
  rod([0,.296,-.063],[0,.737,.399],.021,frame);
  rod([0,basket?.48:.869,-.19],[0,.874,.367],.019,frame);
  rod([0,.737,.399],[0,.925,.355],.025,frame);
  rod([0,.892,-.21],[0,.974,-.236],.017,chrome);
  oval([0,.992,-.232],[.102,.041,.124],0x32221c);
  oval([0,.991,-.126],[.049,.03,.092],0x32221c);
  for(const d of [-1,1]) {
    tube([[d*.058,.353,.56],[d*.043,.473,.482],[d*.039,.704,.407],[0,.76,.394]],.015,frame);
    rod([d*.083,.296,-.063],[d*.083,.296+d*.105,-.063+d*.119],.011,chrome);
    box([d*.13,.296+d*.105,-.063+d*.119],[.12,.022,.073],rubber);
    box([d*.13,.296+d*.105,-.063+d*.119+.037],[.075,.012,.004],0xeaa02a);
    tube([[0,1.051,.344],[d*.126,1.09,.345],[d*.231,1.13,.287],[d*.27,1.14,.111]],.012,chrome);
    rod([d*.249,1.135,.212],[d*.272,1.14,.1],.018,rubber);
    rod([d*.219,1.093,.249],[d*.249,1.091,.13],.007,chrome);
  }
  rod([0,.874,.367],[0,1.052,.344],.016,chrome);
  oval([.179,1.14,.305],[.034,.025,.034],chrome,'iron');
  tube([[-.216,1.094,.216],[-.106,.91,.49],[0,.824,.438],[0,.718,.394]],.004,black);
  const foot=[-.129,.015,-.203];
  rod([-.033,.296,-.063],foot,.011,chrome);
  box(foot,[.037,.03,.069],rubber);
  shadow(foot[0],0,foot[2],.056,.082);
  shadow(0,0,0,.228,.964);
  if (basket) {
    for (let i=0;i<8;i++) {
      const y=.781+i*.033, w=.143+i*.007, l=.108+i*.004;
      for(const d of [-1,1]) {
        rod([-w,y,.576+d*l],[w,y,.576+d*l],.004,black);
        rod([d*w,y,.576-l],[d*w,y,.576+l],.004,black);
      }
    }
    for(let i=0;i<11;i++) for(const d of [-1,1]) {
      const t=i/5-1;
      rod([.143*t,.781,.576+d*.108],[.192*t,1.012,.576+d*.136],.003,black);
      rod([d*.143,.781,.576+.108*t],[d*.192,1.012,.576+.136*t],.003,black);
    }
    rod([0,.75,.427],[0,.78,.66],.012,black);
  }
}

function courtyards(k,spec,rand,obstacles) {
  const {begin,box,rod,cylinder,tube,ring,shadow,add}=k;
  const colors=[0x9f5a3a,0x824736,0x9a7b62,0xa46449,0x57534b,0x405749];
  const palette=[0x4a6729,0x788742,0x49572a,0x6d8239,0x45542a,0x6e8b46,0x254929];
  const choose=items=>items[Math.floor(rand()*items.length)];
  function at(s,d,r) {
    const x=spec.center(s)+d*(2.337+.046*rand());
    begin(x,.1,-s,rand()*.42);
    shadow(0,0,0,r*1.94,r*2.16);
    obstacles.push({x,z:-s,r});
  }
  // Folded leaf strips have an arched midrib and sag towards their ends.
  function plant(r,flower) {
    const col=choose(colors), h=r*(1.22+rand()*.44);
    cylinder([0,h*.5,0],r*.96,r*.67,h,col);
    cylinder([0,h*.946,0],r*1.04,r*1.03,h*.16,col);
    cylinder([0,h*1.03,0],r*.91,r*.91,.009,0x31281f);
    cylinder([0,.015,0],r*.714,r*.73,.03,0x593e32);
    for(let j=0;j<34;j++) {
      const a=2.4*j, width=r*(.06+rand()*.33), length=r*(1.4+rand()*1.54);
      const verts=[],idx=[],spread=.2+rand()*.62, drop=.31+rand()*.48;
      for(let i=0;i<=6;i++){
        const t=i/6, w=width*(.025+Math.sin(PI*t)**.74);
        const rad=length*t*spread, y=h+length*(t-t*t*drop)*1.75;
        for(const d of [-1,0,1]) verts.push(Math.cos(a)*rad+d*w*Math.sin(a),y-Math.abs(d)*w*.43,Math.sin(a)*rad-d*w*Math.cos(a));
        const q=i*3;
        if(i>0)idx.push(q-3,q-2,q,q-2,q+1,q,q-2,q-1,q+1,q-1,q+2,q+1);
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(verts,3));
      g.setIndex(idx);
      g.computeVertexNormals();
      add(g,choose(palette),undefined,undefined,undefined,'leaf');
    }
    if (flower) {
      const bloom=new T.IcosahedronGeometry(.026);
      for(let i=0;i<7;i++) {
        const p=[r*Math.sin(i*2.4),h+r*(1.48+rand()*.66),r*Math.cos(i*2.4)];
        rod([0,h,0],p,.004,0x3c5b2f,'matte');
        add(bloom,choose([0xff9795,0xd44246,0xde4145,0xf06566]),p);
      }
    }
  }
  for(const [s,d,count] of [
    [-7,1,2],[-1.53,1,3],[.77,-1,3],[1.3,1,2],[4.27,1,1],[4.2,-1,2],
    [5.83,1,3],[11.75,-1,2],[12.33,1,1],[17.1,-1,3],[18.4,1,2],
    [22.2,-1,1],[26.5,1,2],[29,-1,2],[37,1,1],[43,-1,2],[49,1,2],
  ]) {
    for(let j=0;j<count;j++) {
      const r=.107+rand()*.087;
      at(s+.427*j,d,r);
      plant(r,rand()<.3);
    }
  }
  function stool() {
    for (const d of [-1,1]){
      for(const f of [-1,1]) box([.111*d,.15,.159*f],[.037,.313,.04],0x864b2d,'matte',[f*-.13,0,.15*d]);
      box([.117*d,.1,0],[.024,.025,.318],0x61381f);
      box([0,.169,d*.147],[.227,.025,.025],0x9c603b);
      box([d*.079,.323,0],[.154,.043,.407],0x985b37);
    }
  }
  function bucket(red) {
    const c=red?0xa52724:0x1e6269;
    cylinder([0,.132,0],.146,.111,.264,c,'paint');
    ring([0,.26,0],.146,.009,c,'paint','y',18);
    cylinder([0,.264,0],.138,.138,.002,0x323c3d,'glass');
    tube([[-.146,.23,0],[-.125,.206,.105],[0,.183,.158],[.125,.206,.105],[.146,.23,0]],.005,chrome);
    rod([-.05,.183,.158],[.05,.183,.158],.012,black);
  }
  function stove() {
    cylinder([0,.22,0],.172,.185,.413,0x533932,'iron');
    cylinder([0,.028,0],.187,.188,.056,0x282326,'iron');
    cylinder([0,.414,0],.185,.185,.039,0x383232,'iron');
    ring([0,.43,0],.128,.02,0x825033,'matte','y',16);
    cylinder([0,.437,0],.115,.115,.006,0x221b1b);
    box([0,.117,.18],[.16,.099,.009],black);
    for (const d of [-1,1]) {
      box([d*.19,.354,0],[.073,.022,.096],0x322828,'iron');
      for (const f of [-1,1]) box([d*.109,.458,f*.105],[.031,.068,.034],black,'iron');
    }
  }
  function coals() {
    for(let j=0;j<2;j++) for(let f=0;f<2;f++) {
      const x=j*.155-.0775,z=f*.155-.0775,n=2+Math.floor(rand()*4);
      for(let i=0;i<n;i++) cylinder([x,i*.076+.038,z],.073,.074,.075,choose([0x262325,0x373334,0x403a37]));
      for(let i=0;i<12;i++) {
        const angle=i*TAU/9,rad=i<9?.05:.021;
        cylinder([x+Math.sin(angle)*rad,n*.076,z+Math.cos(angle)*rad],.009,.009,.002,0x100e0f,'matte',6);
      }
    }
  }
  for(const [s,d,place] of [
    [-5.1,-1,stove],[-5.56,-1,coals],[-.51,-1,bucket],[1.86,-1,stove],[2.32,-1,coals],
    [3.62,-1,stool],[5.42,1,stool],[7.29,1,bucket],[9.29,1,stool],[12.69,-1,stool],
    [16.85,1,coals],[17.31,1,stove],[18.43,-1,bucket],[19.61,-1,bucket],[20.19,-1,stool],
    [24.9,-1,stool],[32.41,-1,coals],[33.11,-1,stove],[40.17,1,bucket],[47.21,-1,stool],
  ]) {
    at(s,d,.177);
    place(rand()<.56);
  }
  // Reused bricks retain soil around the tree in the paved side lane.
  const tx=spec.center(15.46)+9.59;
  begin(tx,.1,-15.4);
  box([0,.034,0],[.96,.07,.96],0x36291b);
  for(let i=0;i<4;i++){
    begin(tx,.1,-15.4,i*PI/2);
    for(let j=0;j<4;j++){
      box([-.42+j*.24,.054,.48],[.232,.108,.117],choose([0x805342,0x96593c,0x654838]));
    }
  }
  for(const [dx,z,r] of [[-.78,-15.58,.18],[-.68,-15.22,.124],[.72,-15.55,.12],[.74,-13.23,.184]]){
    begin(tx+dx,.1,z);
    shadow(0,0,0,r*2,r*2);
    plant(r,dx<0);
  }
}
