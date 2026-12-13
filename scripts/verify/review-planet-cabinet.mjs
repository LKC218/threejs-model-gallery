import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {chromium} from 'playwright';
import {checkCabinetSeat,checkDrawers} from './check-planet-drawers.mjs';
import {checkPlanetPaper,checkBoardNotes} from './check-planet-paper.mjs';
import {FEED_PERIOD,NOTE_PERIOD} from '../../src/exhibits/planet/motion.js';

const {values}=parseArgs({options:{baseline:{type:'string'},reference:{type:'string'},page:{type:'string'},out:{type:'string'},cycle:{type:'boolean'}}});
const out=resolve(values.out??'交付/星球二'),current=resolve(values.page??'交付/星球二/星球二.html');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:process.env.EXHIBIT_BROWSER_CHANNEL||
  (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'chrome':undefined),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const p=await browser.newPage({viewport:{width:744,height:832},deviceScaleFactor:1.5}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));await p.context().setOffline(true);
  async function open(file){
    await p.goto(pathToFileURL(resolve(file)).href+'?inspect');
    await p.locator('#stage[data-ready=true]').waitFor();
  }
  const pauseFrame=()=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  async function view(key){
    await p.evaluate(key=>{
      const {camera,planet,controls,draw}=planetInspection,scale=241/planet.globe.userData.radius;
      const dir=camera.position.clone().set(0,0,1);
      if(key==='main'){
        controls.target.set(7/scale,21/scale,0);camera.zoom=14.15*scale/832;
      }else{
        const isBoard=key==='board',item=isBoard?planet.board:planet.cabinet;
        controls.target.copy(item.localToWorld(camera.position.clone().set(...(isBoard?[0,2.1,0]:[0,0.95,0.25]))));
        dir.set(...(isBoard?[0.32,0.18,1]:[-0.58,0.38,1.55])).applyQuaternion(item.quaternion);
        camera.zoom=isBoard?2.9:2.8;
      }
      camera.position.copy(controls.target).addScaledVector(dir.normalize(),23);
      camera.updateProjectionMatrix();controls.update();draw();
    },key);
    await pauseFrame();
  }
  const mainCrop={x:409,y:143,width:242,height:246},detailCrop={x:100,y:156,width:544,height:520};
  async function shot(clip){
    await pauseFrame();
    return (await p.screenshot({clip,style:'header,nav,#actions,#parts,#controls,#reset{visibility:hidden!important}'})).toString('base64');
  }
  async function sheet(file,cols,frames){
    const data=await p.evaluate(async({cols,frames})=>{
      const w=354,h=338,gap=10,title=38;
      const c=document.createElement('canvas');c.width=cols*(w+gap)+gap;c.height=Math.ceil(frames.length/cols)*(h+title+gap)+gap;
      const ctx=c.getContext('2d');ctx.fillStyle='#f5ecde';ctx.fillRect(0,0,c.width,c.height);
      for(const [i,[name,b64,crop]] of frames.entries()){
        const im=new Image();im.src='data:image/png;base64,'+b64;await im.decode();
        const r=crop??{x:0,y:0,width:im.width,height:im.height},s=Math.min(w/r.width,h/r.height);
        const x=gap+(i%cols)*(w+gap),y=gap+Math.floor(i/cols)*(h+title+gap);
        ctx.fillStyle='#464351';ctx.font='600 18px "Microsoft YaHei", sans-serif';ctx.fillText(name,x+4,y+25);
        ctx.drawImage(im,r.x,r.y,r.width,r.height,x+(w-r.width*s)/2,y+title+(h-r.height*s)/2,r.width*s,r.height*s);
      }
      return c.toDataURL().split(',')[1];
    },{cols,frames});
    await writeFile(join(out,file),Buffer.from(data,'base64'));
  }
  const compare=[];
  if(values.baseline){
    await open(values.baseline);await view('main');compare.push(['修复前 · 组合主视角',await shot(mainCrop)]);
    await view('side');compare.push(['修复前 · 屉口侧下缘',await shot(detailCrop)]);
    console.log('原版',await checkCabinetSeat(p));
  }
  await open(current);await view('main');
  const main=await shot(mainCrop),seat=await checkCabinetSeat(p);
  assert.ok(seat.seat>=0 && seat.seat<0.008 && Math.abs(seat.support[0])<1.14 && Math.abs(seat.support[2])<0.94);
  assert.ok(seat.drawerClearance>0.15);assert.deepEqual(await checkDrawers(p),[]);
  console.log('新版',seat);
  await view('side');const side=await shot(detailCrop);
  if(values.reference && values.baseline){
    await p.selectOption('#clip','feed');
    await p.evaluate(()=>planetInspection.windAt(2.35));
    const extended=await shot(detailCrop);
    await sheet('柜体贴球视觉审核.png',3,[
      ['图 3 · 参考机位',(await readFile(values.reference)).toString('base64'),mainCrop],compare[0],['修复后 · 组合主视角',main],
      compare[1],['修复后 · 屉口侧下缘',side],['修复后 · 送纸最远处',extended]
    ]);
  }
  const storyboard=[];
  for(const [clip,period,key,times] of [['feed',FEED_PERIOD,'main',[0,2.35,4.1]],['notes',NOTE_PERIOD,'board',[0,1,3.23]]]){
    await p.selectOption('#clip',clip);await view(key);
    const ui=p.locator('#play');await ui.click();await p.waitForFunction(()=>document.querySelector('#play').textContent.startsWith('暂停'));await ui.click();
    const setTime=t=>p.evaluate(t=>planetInspection.windAt(t),t);
    const position=()=>p.evaluate(()=>{const {planet:p}=planetInspection;
      return {rail:p.cabinet.getObjectByName('上抽屉滑轨').position.z,
        note:Array.from(p.board.getObjectByName('便签与图钉1').getObjectByName('微卷便签').geometry.attributes.position.array),
        paper:Array.from(p.ribbon.geometry.attributes.position.array)};});
    await setTime(0);const rest=await position();
    for(const [i,t] of times.entries()){
      await setTime(t);
      const label=(clip==='feed'?['送纸 · 静态','送纸 · 全伸','送纸 · 回收']:['便签 · 静态','便签 · 左侧翻角','便签 · 右下翻角'])[i];
      storyboard.push([label,await shot(key==='main'?mainCrop:detailCrop)]);
      if(i===1){
        const state=await position();
        if(clip==='feed'){
          assert.ok(state.rail-rest.rail>0.45);assert.notDeepEqual(state.paper,rest.paper);
        }else{assert.notDeepEqual(state.note,rest.note);assert.deepEqual(state.paper,rest.paper);}
      }
    }
    assert.equal(new Set(storyboard.slice(-3).map(row=>row[1])).size,3);
    if(values.cycle){
      const steps=Math.round(period*10);
      for(let i=0;i<=steps;i++){
        await p.evaluate(t=>planetInspection.windAt(t,false),period*i/steps);
        if(clip==='feed')await checkPlanetPaper(p);else await checkBoardNotes(p);
      }
      console.log(clip==='feed'?'抽屉送纸':'便签翻角',steps+1,'个姿态的实际三角面检查通过');
    }
    await setTime(period);assert.deepEqual(await position(),rest);
    await p.locator('#still').click();
  }
  await sheet('抽屉送纸与便签翻角.png',3,storyboard);
  await p.setViewportSize({width:390,height:844});await p.selectOption('#clip','feed');
  await p.locator('#play').click();await p.selectOption('#clip','notes');
  assert.equal(await p.locator('#play').textContent(),'暂停翻角');
  await p.locator('#play').click();await p.locator('#still').click();assert.deepEqual(errors,[]);
}finally{await browser.close();}
