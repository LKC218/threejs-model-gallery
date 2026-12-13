// A shallow, open-front neighbourhood grocery. Shelves, cartons, display case
// and pavement crates sit at independent depths so the view changes on foot.
export function generalStore(kit,{print}) {
  const {box,ellipse,rod,light,rand,pick} = kit;
  const both=[-1,1], iron=0x534437, aged=0xb09a72, white=0xdad6ba;
  const labels=[0x9b3423,0xe4b541,0xd17e43,0x326261,0xb34021,0xe8dec5,0x8d331c,0x236569];
  // Hand-painted fascia, striped canvas shade, sagging scallops and struts.
  box('wood',aged,0,3.174,.053,5.003,.807,.137);
  print('shop',0,3.174,.126,4.945,.749);
  const count=24;
  for(let i=0;i<count;i++) {
    const x=(i-(count-1)/2)*.21;
    const paint=i%2 ? pick([0xe3ceae,0xd9c2a5]) : pick([0x9f3020,0xb13e2f]);
    box('plain',paint,x,2.606,.65,.21,.032,1.357,[.236,0,0]);
    box('plain',paint,x,2.371,1.306,.209,.162,.031);
    ellipse('plain',paint,x,2.303,1.306,.21,.078,.028);
  }
  for(const k of both) {
    rod('metal',iron,k*2.448,1.962,.052,k*2.448,2.42,1.307,.019);
    rod('metal',iron,k*2.448,2.757,.04,k*2.448,2.42,1.307,.022);
    box('wood',aged,k*2.207,1.427,-.051,.137,2.63,.238);
    box('wood',0xd6bb91,k*1.976,1.407,-.17,.356,2.579,.105,[0,k*.695,0]);
    print(k>0?'soda':'ice',k*2.484,1.467,.009,.277,k>0?1.116:.679);
    // Both faces of the projecting lightbox are readable when retracing the lane.
    print('phone',-2.756+k*.067,2.391,1.589,.342,1.353,[0,k*Math.PI/2,0],2.06);
  }
  box('metal',iron,-2.756,2.391,1.589,.126,1.388,.397);
  for(const h of [1.832,2.927]) rod('metal',iron,-2.756,h,0,-2.756,h,1.413,.021);
  rod('metal',iron,-2.756,3.341,0,-2.756,2.927,1.407,.013);
  box('metal',iron,0,2.407,1.291,5.02,.035,.033);
  box('plain',0x97a194,0,.133,-1.531,4.583,.117,3.391);
  box('plaster',0xbfb49a,0,1.408,-2.719,4.691,2.764,.107);
  box('plain',white,0,2.749,-1.55,4.828,.071,3.334);
  for(const k of both) box('plaster',0xd6c999,k*2.287,1.408,-1.477,.119,2.762,2.53);
  print('poster',2.222,1.751,-1.268,.676,1.044,[0,-Math.PI/2,0]);

  // Fluorescent tubes over the sweets, tungsten bulb by the entrance.
  for(const x of [-.993,.993]) {
    box('plain',0xd8d0bd,x,2.637,-.233,1.269,.069,.168);
    for(const z of [-.286,-.182]) box('lit',0xcff8e7,x,2.589,z,1.17,.034,.031,null,6.8);
  }
  rod('plain',iron,-1.86,2.596,.359,-1.86,2.295,.359,.012);
  ellipse('lit',0xffcd82,-1.86,2.266,.359,.091,.13,.091,null,5.3);
  light(-1.57,2.086,.438,0xffb264,6.6);
  light(.541,2.228,-.697,0xcdffec,12);
  light(.744,2.121,.707,0xffda97,6.8);

  function bottle(x,y,z,tint) {
    const glass=pick([0x16352a,0x33241b,0x6c3715]);
    rod('glass',glass,x,y,z,x,y+.184,z,.037);
    rod('glass',glass,x,y+.169,z,x,y+.275,z,.017);
    rod('plain',tint,x,y+.053,z,x,y+.129,z,.038);
    print('pack'+(tint===0xccab68?11:10),x,y+.093,z+.0385,.055,.066);
    rod('metal',aged,x,y+.272,z,x,y+.288,z,.019);
  }
  box('wood',0x978977,0,1.296,-2.53,4.12,2.16,.047);
  for(let i=-2;i<=2;i++) box('wood',aged,i*.998,1.286,-2.35,.052,2.24,.399);
  for(let i=0;i<6;i++) {
    const y=.411+i*.381;
    box('wood',0xffe4ba,0,y,-2.316,4.088,.055,.461);
    if(i===5) break;
    for(let j=-2;j<2;j++) {
      const label=pick(labels);
      const height=.157+rand()*.135;
      for(let n=0;n<6;n++) {
        const x=j*.998+.106+n*.155;
        if(i===2&&j<0) {
          bottle(x,y+.027,-2.227,label);
          continue;
        }
        const color=rand()>.72?pick(labels):label;
        const size=height*(.78+.18*Math.cos(i*9+j*33+n*15));
        const index=(i*3+j+2+Math.floor(n/3))%12;
        if(index===0||index===8) {
          rod('plain',color,x,y+.027,-2.229,x,y+.027+size,-2.229,.068);
          rod('metal',aged,x,y+.027+size,-2.229,x,y+.044+size,-2.229,.07);
          print('pack'+index,x,y+.027+size*.5,-2.16,.1,size*.86);
        } else {
          box('plain',color,x,y+.027+size*.5,-2.229,.131,size,.152);
          print('pack'+index,x,y+.027+size*.5,-2.151,.131,size);
        }
      }
    }
  }
  print('calendar',1.755,1.827,-2.078,.357,.532);
  // Glazed countertop with two rows of cigarette packs.
  const cx=.47;
  box('wood',aged,cx,.351,-.045,2.83,.458,.579);
  box('shelfGlass',0xffffff,cx,.782,.234,2.812,.455,.011);
  box('shelfGlass',0xffffff,cx,1.003,-.04,2.813,.019,.558);
  box('plain',0x455650,cx,.782,-.326,2.812,.455,.021);
  box('metal',0xcbbda2,cx,1.004,-.336,2.825,.038,.031);
  box('lit',0xb4e6db,cx,1.023,.262,2.825,.009,.014,null,.78);
  for(const x of [-.929,.001,.932,1.857]) {
    box('metal',0xdcd2bb,x,.783,.244,.048,.51,.038);
    box('plain',0xf3e2cf,x,.783,.267,.011,.51,.011);
    box('metal',0xcabfa7,x,1.004,-.046,.046,.039,.583);
    box('metal',0xcabfa7,x,.783,-.326,.038,.494,.023);
  }
  for(const x of [-.929,1.857]) box('shelfGlass',0xffffff,x,.781,-.045,.017,.436,.565);
  for(const y of [.561,.776,1.004]) {
    box('metal',0xc5ccbb,cx,y,.248,2.83,.038,.042);
    if (y>.9) break;
    box('plain',white,cx,y,-.041,2.816,.017,.522);
    for(let j=0;j<21;j++) {
      const x=-.847+j*.13;
      const color=pick(labels);
      const height=.149+.023*Math.sin(j*7.118);
      box('plain',color,x,y+.009+height*.5,.147,.107,height,.105);
      print('pack'+((Math.floor(j/2)+(y>.6?3:0))%12),x,y+.009+height*.5,.201,.107,height);
    }
  }
  print('ad',cx,.364,.251,1.181,.363);
  for(let j=0;j<8;j++) bottle(.851+j*.119,1.014,-.17,pick(labels));
  box('plain',white,-1.436,.602,-1.266,.937,.845,.666);
  box('metal',0x466957,-1.436,1.034,-1.266,.965,.078,.724);
  for (const x of [-1.884,-.988]) box('metal',0x617870,x,.612,-.929,.021,.864,.019);
  box('plain',0xa4b8af,-1.436,1.083,-1.265,.887,.02,.637);
  for (const x of [-1.783,-1.089]) box('metal',white,x,1.111,-1.265,.036,.045,.167);
  for(let j=0;j<8;j++) box('metal',iron,-1.156,.314+j*.023,-.929,.193,.01,.016);
  print('cold',-1.436,.688,-.928,.527,.33);
  // Push-button landline and the coiled receiver cord beside the sweets jars.
  box('plain',0x93241b,-.687,1.075,-.018,.289,.121,.234,[.29,0,0]);
  box('plain',0x832219,-.687,1.169,-.094,.362,.061,.061);
  for(const x of [-.827,-.547]) ellipse('plain',0xac281c,x,1.151,-.094,.093,.088,.104);
  for(let i=0;i<4;i++) for(let j=-1;j<=1;j++)
    box('plain',white,-.687+j*.041,1.137-.01*i,-.011+.03*i,.03,.018,.023,[.29,0,0]);
  let previous=[-.836,1.14,-.096];
  for(let i=1;i<=32;i++) {
    const t=i/32;
    const point=[-.836-.198*Math.sin(Math.PI*t)+.009*Math.cos(i*2),
      1.14-.055*t-.353*Math.sin(Math.PI*t),-.096+.139*t+.009*Math.sin(i*2)];
    rod('plain',iron,...previous,...point,.007);
    previous=point;
  }
  for(let j=0;j<3;j++) {
    const x=-.272+j*.221, h=.259+.035*Math.cos(j*3.7);
    rod('shelfGlass',0xffffff,x,1.014,-.023,x,1.014+h,-.023,.096);
    rod('metal',j===1?0xb72213:0xb68c4b,x,1.014+h,-.023,x,1.042+h,-.023,.091);
    for(let i=0;i<26;i++){
      const a=i*2.3999;
      box('plain',labels[(i*3+j)%8],x+.061*Math.sin(a),1.042+i*(h-.062)/26,-.023+.061*Math.cos(a),
        .047,.036,.052,[a,a,0]);
    }
  }
  for(const k of both) {
    const x=k*1.753;
    const z=.467;
    const y=.095;
    const plastic=k<0?0x864124:0x1a665d;
    box('plain',plastic,x,y+.063,z,.524,.122,.326);
    for(const v of both) {
      box('plain',plastic,x,y+.204,z+v*.148,.52,.071,.035);
      box('plain',plastic,x+v*.247,y+.17,z,.034,.169,.321);
      for(let j=-3;j<=3;j++) box('plain',plastic,x+j*.069,y+.136,z+v*.148,.028,.092,.032);
    }
    for(let j=-2;j<=2;j++) for(const v of both)
      bottle(x+j*.092,y+.116,z+v*.058,0xccab68);
  }
}
