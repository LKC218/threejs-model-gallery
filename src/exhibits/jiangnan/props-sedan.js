import * as T from 'three';

// Three-box saloon, in metres. The wheel centres and arches share a wheelbase.
export function buildSedan(scene,kit,spec,lights,obstacles) {
  const car=new T.Group();
  car.name='桑塔纳';
  car.userData.moving=true;
  scene.add(car);
  const k=kit(car), anchors=[];
  const {add,box,rod,ring,tube,shadow,label}=k;
  const body=0x172a35, trim=0x19181a, glass=0x263e4d, alloy=0xada89a;
  function mount(container,local,fields) {
    const anchor={...fields};
    container.push(anchor);
    anchors.push({anchor,local});
  }
  for (let i=-2; i<=2; i++) {
    mount(obstacles,[0,0,i*.74],{r:.86});
  }
  shadow(0,0,0,1.43,3.8);
  shadow(0,0,1.55,1.22,1.39);
  shadow(0,0,-1.55,1.22,1.39);
  const axles=[-1.273,1.273].map(z=>{
    const group=new T.Group();
    group.position.set(0,.31,z);
    car.add(group);
    return {group,wheel:kit(group)};
  });
  const section=new T.Shape();
  // Rotate the profile from XY to -ZY. Each cutout is open at the sill.
  section.moveTo(-2.18,.235);
  for(const a of [-1.273,1.273]) {
    section.lineTo(a-.35,.235);
    section.lineTo(a-.35,.309);
    section.absarc(a,.309,.35,Math.PI,0,true);
    section.lineTo(a+.35,.235);
  }
  section.lineTo(2.18,.235);
  section.lineTo(2.207,.82);
  section.lineTo(1.12,.89);
  section.lineTo(-.87,.875);
  section.lineTo(-2.166,.723);
  section.closePath();
  const shell=new T.ExtrudeGeometry(section,{depth:1.615,bevelThickness:.023,bevelSize:.022,bevelSegments:3,curveSegments:10});
  shell.translate(0,0,-.8075).rotateY(Math.PI/2);
  add(shell,body,undefined,undefined,undefined,'coach');
  box([0,.412,0],[1.38,.43,3.94],trim);
  for (const d of [-1,1]) {
    for (const {group,wheel} of axles) {
      const z=group.position.z;
      const hub=[.729*d,.31,z];
      shadow(hub[0],0,z,.32,.54);
      ring(hub,.25,.06,trim,'matte','x',40);
      rod([.637*d,.31,z],[.812*d,.31,z],.277,0x201f22,'matte',new T.CylinderGeometry(1,1,1,36));
      rod([.81*d,.31,z],[.819*d,.31,z],.168,alloy,'iron',new T.CylinderGeometry(1,1,1,32));
      ring([.816*d,.31,z],.162,.014,alloy,'iron');
      ring([.816*d,.31,z],.229,.003,0x454044);
      ring([.819*d,.31,z],.068,.006,0x555252,'iron');
      for (let i=0;i<12;i++) {
        const a=i*Math.PI/6;
        wheel.box([.821*d,Math.cos(a)*.124,Math.sin(a)*.124],[.006,.039,.032],trim,'matte',[a,0,0]);
      }
      const arch=Array.from({length:15},(_,i)=>[d*.826,.309+.345*Math.sin(i*Math.PI/14),z+.345*Math.cos(i*Math.PI/14)]);
      tube(arch,.012,trim,'matte',20);
    }
    // Bumpers wrap around the quarter panels.
    box([0,.38,d*2.195],[1.696,.19,.112],trim);
    box([0,.406,d*2.255],[1.68,.012,.012],alloy,'iron');
    box([0,.262,d*2.196],[1.55,.07,.071],body,'paint');
    for (const j of [-1,1]) {
      box([.835*j,.38,1.972*d],[.049,.189,.455],trim);
      box([.858*j,.406,1.972*d],[.007,.011,.455],alloy,'iron');
    }
    box([d*.837,.44,0],[.024,.048,1.83],trim);
    for (const z of [-.91,-.103,.84]) box([d*.831,.554,z],[.003,.604,.009],0x090a0b);
    for (const z of [-.809,.005]) box([d*.841,.751,z],[.025,.041,.159],trim);
    box([d*.838,.845,-.129],[.015,.017,2.521],alloy,'iron');
    box([d*.86,.963,.742],[.19,.049,.049],trim);
    box([d*.935,.99,.713],[.177,.114,.092],trim);
    box([d*.935,.993,.664],[.148,.086,.005],0x879293,'glass');
    box([d*.577,.608,2.202],[.421,.196,.04],trim);
    box([d*.552,.608,2.226],[.309,.154,.023],0xffbf74,'lit');
    box([d*.552,.614,2.24],[.218,.099,.009],0xffdb99,'hot');
    for (let j=-4;j<=4;j++)
      box([d*.552+j*.032,.615,2.248],[.004,.136,.003],0xffad5e,'lit');
    box([d*.765,.608,2.218],[.084,.148,.041],0xf18420,'paint');
    box([d*.56,.631,-2.225],[.477,.19,.042],trim);
    box([d*.566,.652,-2.25],[.451,.103,.015],0x981711,'lit');
    box([d*.747,.565,-2.25],[.089,.053,.016],0xe07221,'paint');
    mount(lights,[d*.552,.536,3.15],{color:0xffda99,power:5.6});
    // Creases along the bonnet, and a dark channel bordering each fender.
    rod([d*.681,.747,2.154],[d*.665,.891,.963],.005,0x0e111b);
    rod([d*.639,.75,2.154],[d*.614,.89,.963],.011,body,'coach');
    box([d*.374,1.066,-.107],[.455,.402,.137],0x3f352e,'matte',[-.18,0,0]);
    box([d*.374,1.251,-.133],[.263,.146,.106],0x292a2d);
    box([d*.38,1.318,.307],[.446,.086,.047],0x1b2226);
  }
  // Glasshouse with swept A/C pillars and narrower roof.
  const quad=(a,b,c,d,col,kind)=>{
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c,...d],3));
    g.setIndex([0,1,2,0,2,3]);
    g.computeVertexNormals();
    add(g,col,undefined,undefined,undefined,kind);
  };
  const roof= d=>[d*.675,1.365,-.888], top=d=>[d*.675,1.365,.352];
  const foot=d=>[d*.811,.856,-1.481], toe=d=>[d*.811,.861,.963];
  quad(toe(-1),toe(1),top(1),top(-1),glass,'window');
  quad(foot(1),foot(-1),roof(-1),roof(1),glass,'window');
  box([0,.914,.696],[1.47,.073,.289],trim);
  box([0,1.309,.325],[.059,.097,.038],trim);
  box([0,1.277,.347],[.237,.064,.058],trim);
  ring([.381,1.016,.534],.154,.018,trim,'matte','z');
  rod([.381,1.016,.534],[.381,.89,.81],.029,trim);
  rod([.235,1.016,.534],[.527,1.016,.534],.018,trim);
  box([0,1.38,-.265],[1.366,.05,1.265],body,'paint');
  for (const d of [-1,1]) {
    const side=[toe(d),foot(d),roof(d),top(d)];
    if (d<0) side.reverse();
    quad(...side,glass,'window');
    rod(foot(d),roof(d),.072,body,'paint');
    rod(toe(d),top(d),.041,body,'paint');
    rod(top(d),roof(d),.031,body,'paint');
    rod([.822*d,.865,-.103],[.686*d,1.365,-.103],.044,trim,'paint');
    rod([.819*d,.865,-.956],[.683*d,1.365,-.806],.016,trim,'paint');
    rod(foot(d),toe(d),.014,trim);
  }
  for(const j of [-.54,.07]) rod([j,.921,.917],[j+.51,.98,.858],.009,trim);
  box([0,.606,2.2],[.778,.202,.043],0x0b0d10);
  for (let i=0;i<6;i++) box([0,.533+i*.029,2.226],[.751,.011,.021],0x474746,'iron');
  ring([0,.608,2.248],.068,.007,alloy,'iron','z');
  for(const d of [-1,1]) {
    rod([d*.023,.667,2.248],[0,.612,2.248],.007,alloy);
    rod([d*.059,.628,2.248],[d*.028,.554,2.248],.007,alloy);
    rod([d*.028,.554,2.248],[0,.605,2.248],.007,alloy);
    const number=new T.PlaneGeometry(.44,.14);
    if (d<0) number.rotateY(Math.PI);
    add(number,0x183a79,[0,.375,d*2.267],undefined,undefined,label('苏E·32617','#11368c','#e3e9d9'));
  }
  k.finish();
  for (const a of axles) a.wheel.finish();
  const sample=new T.Vector3();
  function update(t) {
    const phase=t<0?1:Math.min(t/12,1), distance=3*(1-(1-phase)**2);
    const s=34-distance;
    car.position.set(spec.center(s)+.49,0,-s);
    car.rotation.y=Math.atan((spec.center(s-.5)-spec.center(s+.5)));
    for (const a of axles) a.group.rotation.x=distance/.31;
    car.updateMatrix();
    for(const {anchor,local} of anchors){
      sample.fromArray(local).applyMatrix4(car.matrix);
      anchor.x=sample.x; anchor.z=sample.z;
      if(anchor.color) anchor.y=sample.y;
    }
  }
  update(-1);
  return update;
}
