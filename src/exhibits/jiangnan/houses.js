import { houseKit } from './houses-kit.js';
import { housePrints } from './houses-print.js';
import { generalStore } from './houses-shop.js';

const both = [-1,1];
const dark = 0x272624, rust = 0x573825, ivory = 0xe9e4d7;
const halfPi = Math.PI/2;
const green = 0x36584e;

export function buildHouses(scene,spec,mats) {
  const kit = houseKit(scene,mats);
  const {box,ellipse,rod,attic,locate,light,rand,pick} = kit;
  const prints = housePrints(kit);
  const {print,curtain} = prints;
  let near = false;

  function roof(w,h,d,type,tint,flat) {
    if (flat) {
      box('concrete',ivory,0,h,-d/2+.14,w+.13,.19,d+.52);
      box(type,tint,0,h+.27,-.15,w,.46,.3);
      box('concrete',0xc8c2af,0,h+.51,-.15,w+.06,.065,.36);
      for (const k of both) box(type,tint,k*(w/2-.15),h+.27,-d/2,.3,.46,d);
      return;
    }
    const pitch=.32+rand()*.10, rise=d*.5*pitch;
    attic(type,tint,0,h-.03,-d*.5,w,rise+.05,d);
    const ext=.46+rand()*.18, span=d/2+ext;
    for (const k of both) {
      const angle=k*Math.atan(pitch);
      box('tile',0xd1d4df,0,h+rise-span*pitch*.5,-d/2+k*span/2,
        w+.15,.15,Math.hypot(1,pitch)*span,[angle,0,0]);
      box('wood',0x8a8274,0,h-ext*pitch-.09,-d/2+k*span,w+.17,.13,.12);
      const count=Math.ceil(w/(near?.175:.235));
      for (let j=0;j<count;j++) {
        const x=-w/2+(j+.5)*w/count;
        const tone=pick([0x454541,0x363a3d,0x4e4a42,0x3b4042]);
        const end=span+rand()*.05;
        rod('plain',tone,x,h+rise+.07,-d/2,x,h-end*pitch+rise+.07,-d/2+k*end,.069);
        if (k===1 && j%2===0) {
          box('wood',0xbda790,x,h-.19-ext*pitch/2,ext/2,.095,.105,ext+.15,[angle,0,0]);
        }
      }
    }
    box('moss',0xb7b5aa,0,h+rise+.17,-d/2,w+.24,.245,.25);
    rod('plain',0x414245,-w/2-.16,h+rise+.31,-d/2,w/2+.16,h+rise+.31,-d/2,.107);
  }

  function downpipe(x,h,gable=false) {
    const paint=gable?0x6d7068:pick([0x777d78,0xa7a293,0x4b504e,0x806757]);
    rod('plain',paint,x,.25,.105,x,h-.39,.105,.054);
    rod('plain',paint,x,h-.39,.105,x,h-.22,.53,.054);
    rod('plain',paint,x,.25,.105,x,.115,.245,.054);
    for(let y=.41;y<h-.45;y+=1.35) {
      rod('metal',dark,x,y,.105,x,y+.053,.105,.062);
      box('metal',rust,x,y+.025,.035,.13,.03,.065);
    }
    if(gable) box('plain',paint,x,h-.242,.269,.157,.102,.577);
    else {
      box('plain',paint,0,h-.23,.56,Math.abs(x)*2+.3,.085,.145);
      for (let j=-2;j<=2;j++) {
        box('metal',rust,x*j*.44,h-.283,.31,.045,.028,.641);
        box('metal',rust,x*j*.44,h-.226,.639,.045,.116,.026);
      }
    }
  }

  function aerial(x,h,z) {
    rod('metal',0x484343,x,h-.5,z,x,h+2.28,z,.023);
    rod('metal',dark,x-.91,h+2.04,z-.36,x+.91,h+2.04,z+.36,.016);
    for (let j=-4;j<=4;j++) {
      const v=.39-j*.033;
      rod('metal',0x554f46,x+j*.21+v*.4,h+2.06,z+j*.084-v,
        x+j*.21-v*.4,h+2.06,z+j*.084+v,.009);
    }
    for (const k of both) rod('metal',dark,x,h+1.46,z,x+k*1.55,h-.26,z,.006);
  }

  function windowBay(x,y,z,w,h,frame,lit,grille=false,back=false) {
    const side=back?-1:1;
    const inset = z - side*.13;
    if (lit>=0) {
      curtain(lit,x,y,inset,w+.01,h+.01,back?[0,Math.PI,0]:null,
        lit===3?.71:1.05+rand()*.92);
      if (!back) light(x,y,z+.42,lit===2?0xa9e2ef:lit===3?0x7faaff:0xffae64,
        lit===3?1.15:lit===2?2.65:3.75);
    } else box('glass',pick([0x253038,0x34414a,0x171d24,0x20201e]),x,y,inset-side*.025,w,h,.05);
    for(const k of both) {
      box('plain',frame,x+k*(w/2-.04),y,z-side*.048,.083,h,.14);
      box('plain',frame,x,y+k*(h/2-.035),z-side*.038,w-.16,.076,.14);
    }
    const panes=Math.max(2,Math.round(w/.48));
    for(let j=1;j<panes;j++) box('plain',frame,x-w/2+w*j/panes,y,z-side*.065,j%2?.037:.061,h-.1,.081);
    for (const fy of [h*.23,-h*.12]) box('plain',frame,x,y+fy,z-side*.03,w-.13,.033,.043);
    box('concrete',0xd2cbb7,x,y-h/2-.036,z+side*.017,w+.18,.078,.29);
    box('concrete',0xb5afa3,x,y+h/2+.035,z+side*.005,w+.115,.087,.22);
    if(!grille || back) return;
    for(let j=0;j<=12;j++) box('metal',0x343c37,x+w*(j/12-.5),y,z+.16,.015,h+.13,.015);
    for(const fy of [-.47,-.12,.16,.47]) box('metal',dark,x,y+fy*h,z+.17,w+.08,.022,.022);
    for(const k of both) for(const v of both)
      box('metal',dark,x+k*w/2,y+v*h*.46,z+.09,.027,.026,.19);
  }

  function entrance(x,id,frame,festive,lit) {
    box('concrete',ivory,x,.065,.085,1.62,.15,.5);
    box('concrete',0xd5cebb,x,.155,-.052,1.44,.045,.265);
    box('wood',0x594b3f,x,1.22,-.19,1.31,2.13,.09);
    for(let i=0;i<10;i++) {
      box('wood',pick([0xd2bfa9,0xe7cdb0,0xc9b293]),x-.54+.12*i,1.105,-.125,.117,1.88,.068);
    }
    for(const k of both) {
      box('plain',frame,x+k*.605,1.17,-.038,.085,2.22,.149);
      for(const y of [.32,.93,1.9]) box('wood',0xd8bc98,x+k*.28,y,-.064,.55,.115,.055);
      box('wood',0xf3e2cd,x+k*.032,1.115,-.053,.055,1.93,.054);
      ellipse('metal',0x997042,x+k*.085,1.09,-.025,.065,.065,.07);
      if (festive) print('poem'+(k+1)/2,x+k*.761,1.337,.009,.161,1.72,[0,0,k*.012]);
    }
    for (const y of [2.06,2.41]) box('plain',frame,x,y,-.024,1.4,.1,.181);
    if(lit) curtain(0,x,2.245,-.084,1.21,.315,null,1.4);
    else box('glass',0x34342d,x,2.245,-.092,1.21,.315,.035);
    for(let j=-2;j<=2;j++) box('plain',frame,x+j*.225,2.245,-.017,.036,.31,.07);
    if (festive) {
      print('paper',x,2.56,.009,.79,.16);
      print('fortune',x-.275,1.47,-.081,.3,.3,[0,0,.7854]);
    }
    box('metal',0x45423a,x+.994,1.94,.015,.25,.211,.034);
    print('number'+id,x+.994,1.94,.035,.241,.2);
    box('concrete',0xcac4b7,x,2.765,.214,1.96,.1,.62,[.105,0,0]);
    if(lit) {
      box('metal',dark,x,2.667,.363,.054,.097,.055);
      ellipse('lit',0xffc273,x,2.561,.363,.09,.147,.09,null,5);
      ellipse('metal',green,x,2.627,.363,.249,.066,.249);
      light(x,2.39,.49,0xffae5d,5.6);
    }
  }

  function meter(x,w) {
    box('metal',0x787966,x,1.78,.08,.332,.55,.15);
    box('plain',0x31383a,x,1.855,.159,.21,.191,.022);
    box('plain',0xaba68f,x,1.873,.174,.145,.056,.013);
    for(let k=0;k<4;k++) box('metal',dark,x,1.63-k*.024,.161,.145,.009,.019);
    rod('plain',0x827d6f,x,2,.052,x,2.96,.052,.017);
    rod('plain',dark,x,1.52,.079,x-.028,1,.079,.009);
    rod('plain',dark,x-.028,1,.079,x-.118,1.49,.079,.009);
    if (w) {
      // The conduit meets the supply line just below the concrete floor band.
      for (let i=-1;i<=1;i++) {
        const y=2.89+i*.024;
        rod('plain',dark,x,y,.061,-w*.24,y-.043,.091,.009);
        rod('plain',dark,-w*.24,y-.043,.091,-w*.49,y+.07,.062,.009);
        rod('plain',dark,x,y,.061,w*.259,y-.092,.077,.009);
        rod('plain',dark,w*.259,y-.092,.077,w*.48,y+.008,.074,.009);
      }
      for(const k of both) box('plain',0x615547,k*.482*w,2.923,.051,.093,.212,.13);
    }
  }

  function airConditioner(x,y) {
    box('plain',0xc2bdaa,x,y,.238,.854,.56,.319);
    for(const k of both) {
      box('metal',rust,x+k*.288,y-.298,.21,.04,.038,.42);
      rod('metal',rust,x+k*.288,y-.51,.008,x+k*.288,y-.302,.37,.016);
    }
    const fx=x-.109;
    rod('plain',0x353734,fx,y,.39,fx,y,.404,.226);
    for(let i=0;i<4;i++) {
      const a=i*halfPi+.51;
      ellipse('plain',0x76786f,fx+.112*Math.cos(a),y+.112*Math.sin(a),.41,.195,.081,.014,[0,0,a+.3]);
    }
    for(let j=-9;j<=9;j++) box('metal',0xaba99c,fx,y+j*.023,.421,.455,.008,.014);
    for(let j=-3;j<=3;j++) box('metal',0xaaa89c,fx+j*.073,y,.425,.009,.459,.012);
    box('plain',0x253d55,x+.287,y+.111,.404,.131,.042,.012);
    for(let i=0;i<2;i++) rod('plain',0xbfb9a3,x+.39,y-.061*i,.208,x+.59,y+.179-i*.06,0,.022);
  }

  // The pole runs along X. Folded towels hang over it, shirts sit below it
  // on wire hangers. Derive the arrangement from the address, preserving
  // the seeded layout of the houses farther down the street.
  function laundryPiece(x,y,cloth,height,kind) {
    const z=1.05;
    const shirt=kind===0 || kind===2;
    const width=shirt?.422:kind===1?.34:.507;
    const top=shirt?y-.121:y+.029;
    const length=shirt?.494+.23*height:height;
    if(shirt) {
      const hook=[[-.042,-.009],[-.028,.029],[.008,.035],[.036,.009],[.032,-.024],[0,-.056],[0,-.102]];
      for(let i=1;i<hook.length;i++) {
        const [a,b]=hook[i-1],[c,d]=hook[i];
        rod('metal',0x857668,x,y+b,z+a,x,y+d,z+c,.004);
      }
      for(const k of both) {
        rod('metal',0x857668,x,y-.102,z,x+k*.186,y-.164,z,.005);
        const a=k*.59, sleeve=kind===0?.205:.281;
        const sx=x+k*.187+Math.sin(a)*sleeve/2, sy=top-.048-Math.cos(a)*sleeve/2;
        box('plain',cloth,sx,sy,z,.146,sleeve,.049,[0,0,a],.94);
        box('plain',cloth,sx+Math.sin(a)*sleeve*.46,sy-Math.cos(a)*sleeve*.46,z,
          .151,.026,.055,[0,0,a],.67);
        box('plain',cloth,x+k*.048,top-.024,z+.023,.092,.026,.026,[0,0,k*.46],.64);
      }
    } else {
      for(const k of both)
        box('wood',ivory,x+k*width*.38,y+.021,z+.025,.022,.096,.025,[.21,0,k*.105]);
    }
    for(let j=-4;j<=4;j++) {
      const phase=j*1.24+kind, fold=Math.cos(phase);
      const shoulder=shirt?.054*Math.abs(j)/4:0;
      const hem=length+.009*Math.sin(j*1.83+kind);
      const sx=x+j*width/9, sz=z+(shirt?0:.032)+.012*fold;
      const turns=[0,Math.sin(phase)*.31,0];
      box('plain',cloth,sx,top-(hem+shoulder)/2,sz,width/9+.005,hem-shoulder,
        shirt?.051:.025,turns,.91+.09*fold);
      if(kind===1) box('plain',ivory,sx,top-hem+.07,sz,width/9+.005,.022,.03,turns,.76);
    }
  }

  function balcony(x,y,w,laundry,id) {
    box('concrete',0xc9c4b5,x,y,.411,w,.134,.94);
    for(const k of both) {
      box('concrete',0xb2ab99,x+k*(w/2-.186),y-.14,.254,.153,.19,.69);
      box('concrete',ivory,x+k*(w/2-.04),y+.489,.429,.081,.916,.869);
    }
    box('concrete',0xd2cdbf,x,y+.238,.83,w,.41,.114);
    const rail=[green,0x5d4436,0x465562][id%3];
    box('metal',rail,x,y+.951,.833,w,.061,.069);
    const n=Math.ceil(w/.166);
    for(let i=1;i<n;i++) box('metal',rail,x+w*(i/n-.5),y+.67,.835,.022,.54,.022);
    if(id%3===1) box('metal',rail,x,y+.805,.835,w,.022,.026);
    if (!laundry) return;
    for(const k of both) rod('metal',rust,x+k*(w/2-.21),y+1.84,0,x+k*(w/2-.21),y+1.84,1.12,.022);
    rod('wood',ivory,x-w/2,y+1.85,1.05,x+w/2,y+1.85,1.05,.027);
    for(let i=0;i<4;i++){
      const cloth=pick([0xc4c5bb,0x828fa2,0x7d4542,0x79867f,0xe1ccc2]);
      const cx=x+(i-1.5)*.767+Math.sin(id+i)*.05, height=.56+rand()*.446;
      if(i===0 && id%3===0) continue;
      laundryPiece(cx,y+1.85,cloth,height,(id+i)%4);
    }
  }

  function house(w,id,style,shop=false,yard=false) {
    const h=shop?6.14:style===1?6.31:5.55+rand()*.56;
    const d=5.48+rand()*.88;
    const type=style===2?'brick':'plaster';
    const tint=pick([0xcac1af,0xe6dcd2,0xe7e5d8,0xeee8d8,0xd6d3c5]);
    const frame=pick([green,0x453028,0x51382f,0x3d504c,0x48433f]);
    const flat=style===1;
    const floor=shop?3.45:2.98;
    const facing=rand()>.5?1:-1;
    // The end house faces a narrow courtyard between two return walls.
    const door=-facing*(id===27?.79:w*.23), lower=facing*(id===27?.84:w*.197);
    const frontW=id===27?1.24:Math.min(w*.34,2.24);
    // Segment the outer skin around each opening, with masonry reveals.
    function skin(y0,y1,holes) {
      function piece(a,b,c,e) {
        if (b-a>.0001 && e-c>.0001) box(type,tint,(a+b)/2,(c+e)/2,-.149,b-a,e-c,.298);
      }
      let start=-w/2;
      holes.sort((a,b)=>a[0]-b[0]);
      for(const [x,width,bottom,top] of holes) {
        piece(start,x-width/2,y0,y1);
        piece(x-width/2,x+width/2,y0,bottom);
        piece(x-width/2,x+width/2,top,y1);
        start=x+width/2;
      }
      piece(start,w/2,y0,y1);
    }
    for(const k of both) box(type,tint,k*(w/2-.139),h/2-.08,-d/2,.278,h+.16,d-.58);
    box('plaster',0xbfb9ac,0,h/2-.08,-d+.146,w,h+.16,.292);
    box('concrete',ivory,0,floor-.045,-d/2,w,.087,d);
    box('moss',0xb4aea1,0,.056,-d/2,w,.251,d);
    if (shop) {
      skin(-.09,floor,[[0,4.54,.145,2.735]]);
      generalStore(kit,prints);
    } else {
      skin(-.09,floor,[[door,1.29,.15,2.418],[lower,frontW,.894,2.344]]);
      entrance(door,id,frame,id%3!==2 || yard,id%3===0 || id===3);
      windowBay(lower,1.619,0,frontW,1.45,frame,id%4===2?-1:pick([0,1,2,4,5]),id%3!==0);
      for(const k of both) {
        const edge=k*w/2, inside=door+k*.75;
        box('moss',0xd4d0bf,(edge+inside)/2,.204,.018,Math.abs(edge-inside),.446,.069);
        box('concrete',0xc1c0b6,(edge+inside)/2,.444,.027,Math.abs(edge-inside),.049,.081);
      }
      if(near) meter(lower-facing*(frontW/2+.29),w);
      if(id%4===2) airConditioner(lower+.139,.561);
    }
    const upperW=Math.min(2.155,.326*w);
    const sill=floor+.705, top=h-.479;
    const uppers=both.map(k=>[k*w*.228,upperW,sill,top]);
    skin(floor,h,uppers);
    for(const [x] of uppers) {
      windowBay(x,(sill+top)/2,0,upperW,top-sill,frame,rand()>.51?pick([1,2,3,4,5]):-1);
      if(near && style===0) {
        for(const k of both) {
          const sx=x+k*(upperW/2+.215);
          box('wood',0x907766,sx,(sill+top)/2,.078,.361,top-sill,.069,[0,-k*.275,0]);
          for(const y of [sill+.158,top-.158])
            box('wood',0xc9b398,sx,y,.112,.366,.064,.04,[0,-k*.275,0]);
        }
      }
    }
    if (!shop && (flat || style===3)) balcony(0,floor,w*.82,near,id);
    else if(!shop) {
      box('concrete',0xbab5a8,0,floor,-.047,w+.04,.13,.229);
      if (id%4===0) airConditioner(-lower,floor+.36);
    }
    if (near || id%2===0) downpipe(w*.5-.198,h);
    roof(w,h,d,type,tint,flat);
    if (id%3===0 || shop) aerial(-w*.224,h+(flat?.065:d*.186),-d*.5);
  }

  function fence(w,id) {
    const h=id%2?1.78:1.62;
    const type=id%2?'moss':'plaster';
    const x=-w*.22;
    for(const k of both) {
      const edge=k*w/2, inside=x+k*.717;
      const m=(edge+inside)/2, span=Math.abs(edge-inside);
      box(type,ivory,m,h/2-.057,-.134,span,h+.118,.268);
      box('moss',0xd3cfc2,m,.176,-.113,span,.427,.335);
      box('tile',0xb4b2ae,m,h+.04,-.145,span,.13,.43);
      for(let i=0;i<span/.179;i++) {
        const xx=m-span/2+.076+i*.179;
        rod('plain',0x51504a,xx,h+.101,-.37,xx,h+.101,.09,.062);
      }
      box('brick',0xc0b8ac,x+k*.784,1.159,-.106,.298,2.45,.414);
      box('concrete',ivory,x+k*.784,2.394,-.106,.333,.091,.476);
    }
    box('wood',0x736052,x,1.138,-.125,1.35,2.149,.083);
    for(let j=-5;j<=5;j++) box('wood',0xe1cbc0,x+j*.114,1.145,-.06,.109,2.127,.058);
    for (const k of both) {
      box('tile',ivory,x,2.433,-.13+k*.238,2.054,.129,.575,[k*.335,0,0]);
      print('poem'+(k+1)/2,x+k*.791,1.327,.105,.162,1.54);
      ellipse('metal',0x967e57,x+k*.108,1.132,.018,.074,.085,.061);
    }
    box('wood',0xb29e81,x,2.266,-.095,1.7,.16,.33);
    print('number'+id,x+.792,2.204,.106,.22,.166);
    print('fortune',x,1.625,-.028,.281,.281,[0,0,.7854]);
  }

  function dormitory(x,z,angle,brick) {
    // Post-war six-storey walk-up seen between the courtyard trees. Keep its
    // roofline to one side of the vanishing point and leave the sunset open.
    locate(x,z,angle);
    box(brick?'brick':'plaster',0xc3b5a2,0,8.576,-4.03,17.52,17.4,8.06);
    box('concrete',0xd6cdbc,0,17.36,-4,17.86,.23,8.47);
    box('concrete',0xb7b4ae,2.38,18.043,-2.929,3.81,1.2,3.176);
    for(let j=0;j<6;j++) {
      const y=.06+j*2.86;
      for(let i=0;i<7;i++) {
        const sx=(i-3)*2.415;
        const warm=rand()<.27;
        box('plain',0x4c453e,sx,y+1.56,.058,1.814,1.528,.127);
        if(warm) curtain(pick([0,1,2,4,5]),sx,y+1.56,.136,1.68,1.42,null,.84);
        else box('glass',0x2b3037,sx,y+1.56,.129,1.68,1.42,.021);
        box('plain',0x554e43,sx,y+1.56,.164,.06,1.445,.067);
        box('concrete',ivory,sx,y+.803,.118,1.981,.11,.343);
        if(i%3===0) {
          box('concrete',0xc1bcac,sx,y,.454,2.311,.134,1.091);
          box('plain',brick?0x77837e:0x8b6d62,sx,y+.541,.936,2.271,.882,.106);
          for (const k of both) box('plain',0x8b8278,sx+k*1.102,y+.541,.429,.106,.882,.975);
        }
      }
    }
    for(const k of both) aerial(k*5.7,17.425,-2.476);
  }

  function alleyYard(k) {
    const metal=0x797873;
    box('moss',0xaaa891,k*2.61,.187,.021,5.165,.399,.062);
    box('concrete',ivory,k*2.61,.407,.038,5.169,.052,.084);
    if (k<0) {
      // A low bamboo bench tucked under the barred side window.
      for (const i of both) for(const j of both) {
        const x=-2.172+i*.475,z=.308+j*.14;
        rod('wood',ivory,x,.088,z,x,.496,z,.033);
      }
      for(const j of both) rod('wood',ivory,-2.67,.256,.308+j*.14,-1.677,.256,.308+j*.14,.027);
      for(let j=-3;j<=3;j++) rod('wood',ivory,-2.744,.495,.308+j*.052,-1.596,.495,.308+j*.052,.029);
      print('notice',-1.131,1.454,.007,.18,.74);
      rod('metal',metal,-3.403,.095,.295,-3.403,.428,.295,.164);
      rod('metal',0xb8b4a5,-3.403,.404,.295,-3.403,.447,.295,.179);
      rod('glass',0x2b3c41,-3.403,.443,.295,-3.403,.45,.295,.152);
      return;
    }
    // Enamel basin on a tubular stand, wood broom and a fading advertisement.
    print('poster',1.089,1.465,.008,.453,.70,[0,0,.049],.71);
    const x=1.586;
    for (const i of both) for(const j of both) {
      rod('metal',metal,x+i*.18,.072,.341+j*.172,x+i*.16,.798,.341+j*.158,.018);
      if(i===1) rod('metal',metal,x+.16,.665,.341+j*.158,x-.16,.665,.341+j*.158,.015);
    }
    rod('plain',ivory,x,.671,.341,x,.793,.341,.225);
    rod('plain',0x9c2b20,x,.793,.341,x,.817,.341,.261);
    rod('plain',ivory,x,.817,.341,x,.82,.341,.237);
    rod('wood',0xfde2ae,2.512,.254,.325,2.246,1.55,.021,.021);
    for(let i=-8;i<=8;i++) {
      rod('wood',0xcab795,2.512,.382,.325,2.544+i*.019,.093,.327+.031*Math.cos(i*3),.019);
    }
    rod('plain',0x873b25,2.46,.339,.325,2.56,.339,.325,.023);
  }

  let id=0;
  for(const side of both) {
    const edges=side<0?[-14,-8,-2,5,11,16,21,28,34,39,46,52,59,65]:
      [-14,-9,-4,1,6,13,16,22,29,35,42,48,53,59,65];
    for(let j=1;j<edges.length;j++) {
      const a=edges[j-1],b=edges[j],s=(a+b)*.5;
      if(side>0 && a===13) continue;
      const slope=(spec.center(b)-spec.center(a))/(b-a);
      const w=Math.hypot(b-a,spec.center(b)-spec.center(a))+.04;
      const angle=Math.atan2(-side,-side*slope);
      const x=spec.center(s)+side*2.85;
      const yard=(side>0&&a===1)||(side<0&&a===16);
      const shop=side<0&&a===5;
      near=s<29;
      locate(x,-s,angle);
      if(yard) {
        box('concrete',0x978b73,0,-.012,-2.3,w+.47,.17,4.56);
        fence(w,id);
        locate(x+side*3.65,-s+side*3.65*slope,angle);
      }
      house(w,id,shop?0:side>0&&a===6?3:pick([0,0,1,2,3]),shop,yard);
      if (side>0 && (b===13 || a===16)) {
        // Turn onto the exposed gable wall of the cross alley. The right
        // facade's local -X points towards increasing street distance.
        const k=b===13?-1:1;
        locate(x+k*w*.5*Math.cos(angle),-s-k*w*.5*Math.sin(angle),angle+k*halfPi);
        const sx=k*2.211;
        box('concrete',0xc5b8a1,sx,1.713,.083,1.49,1.121,.184);
        windowBay(sx,1.713,.315,1.262,.94,green,k<0?1:-1,true);
        downpipe(k*4.957,4.927,true);
        meter(k*.609);
        if(k>0) print('green',k*3.29,1.754,.006,.204,.842);
        alleyYard(k);
      }
      id++;
    }
  }
  // A wall at the far end of the cross alley, and complete the reverse view.
  near=false;
  locate(spec.center(14.5)+11.5,-14.5,-halfPi);
  house(6.7,27,2);
  box('concrete',0x898075,0,-.048,4.53,6.08,.242,8.96);
  for(const k of both) {
    box('moss',0xb8b3a1,k*1.748,1.201,1.856,.267,2.653,3.981);
    box('tile',0xbab2a8,k*1.748,2.572,1.856,.412,.146,4.115);
  }
  for(const k of both) {
    const s=k>0?67:-16;
    locate(spec.center(s),-s,k>0?0:Math.PI);
    house(8.76,k>0?28:29,k>0?0:1);
  }
  dormitory(20.2,-18.75,-1.44,true);
  dormitory(-16.13,-44.62,1.29,false);
  dormitory(17.54,-78.51,-.22,false);
  return kit.finish();
}
