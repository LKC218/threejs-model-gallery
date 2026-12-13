import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {chromium} from 'playwright';
import {checkDrawers} from './check-planet-drawers.mjs';
import {checkPlanetPaper} from './check-planet-paper.mjs';
import {WIND_PERIOD,DRAWER_TRAVEL} from '../../src/exhibits/planet/motion.js';

const {values}=parseArgs({options:{baseline:{type:'string'},reference:{type:'string'},cycle:{type:'boolean'}}});
const out=resolve('交付/星球二');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({
  channel:process.env.EXHIBIT_BROWSER_CHANNEL||(existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'chrome':undefined),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
try{
  const p=await browser.newPage({viewport:{width:680,height:620},deviceScaleFactor:1});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});await p.context().setOffline(true);
  async function open(file){
    await p.goto(pathToFileURL(resolve(file)).href+'?inspect');
    await p.locator('#stage[data-ready=true]').waitFor();
  }
  async function settle(){await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));}
  // 截取真正的离线 WebGL 帧，按钮另做交互测试。
  async function picture(){
    await settle();
    return (await p.screenshot({style:'header,nav,#controls,#parts,#actions,#reset,#finish{visibility:hidden!important}'})).toString('base64');
  }
  async function sheet(name,columns,items,panelWidth=420,panelHeight=365){
    const b64=await p.evaluate(async({items,columns,w,h})=>{
      const c=document.createElement('canvas');c.width=w*columns;c.height=(h+42)*Math.ceil(items.length/columns);
      const ctx=c.getContext('2d');ctx.fillStyle='#f6eddf';ctx.fillRect(0,0,c.width,c.height);
      for(const [i,[label,src]] of items.entries()){
        const img=new Image();img.src='data:image/png;base64,'+src;await img.decode();
        const x=(i%columns)*w,y=Math.floor(i/columns)*(h+42);
        const f=Math.min(w/img.width,h/img.height);
        ctx.drawImage(img,x+(w-img.width*f)/2,y+42+(h-img.height*f)/2,img.width*f,img.height*f);
        ctx.fillStyle='#4c4856';ctx.font='600 17px "Microsoft YaHei",sans-serif';ctx.fillText(label,x+15,y+27);
      }
      return c.toDataURL().split(',')[1];
    },{items,columns,w:panelWidth,h:panelHeight});
    await writeFile(join(out,name),Buffer.from(b64,'base64'));
  }
  async function cabinetFrame(opening){
    // 同一机位分别读取两个版本的真实模型，绕开不同版本的界面布局。
    const src=await p.evaluate(opening=>{
      const {renderer,camera,modelViews}=planetInspection,row=modelViews[2];
      row.scene.updateMatrixWorld(true);const cam=camera.clone();
      row.object??=row.scene.getObjectByName('双层抽屉柜');
      for(const name of ['上','下'])row.object.getObjectByName(name+'抽屉滑轨').position.z=opening;
      const target=row.center.clone().set(0,0.90,0.27);
      cam.position.set(3.45,2.6,8).add(target);cam.lookAt(target);cam.zoom=1;
      cam.left=-1.92;cam.right=1.92;cam.top=1.75;cam.bottom=-1.75;cam.updateProjectionMatrix();
      renderer.setScissorTest(false);renderer.setViewport(0,0,680,620);renderer.render(row.scene,cam);
      const c=document.createElement('canvas');c.width=680;c.height=620;const ctx=c.getContext('2d');
      ctx.fillStyle='#f8f1e4';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(renderer.domElement,0,0);
      return c.toDataURL().split(',')[1];
    },opening);
    return src;
  }
  let oldDrawer;
  if(values.baseline){
    await open(values.baseline);oldDrawer=await cabinetFrame(0);
    console.log('调整前全行程相交',await checkDrawers(p));
  }
  await open(join(out,'星球二.html'));
  assert.deepEqual(await checkDrawers(p),[]);
  const cabinetFrames=[];
  if(oldDrawer)cabinetFrames.push(['调整前 · 双屉闭合',oldDrawer]);
  for(const [label,z] of [['调整后 · 双屉闭合',0],['半开',DRAWER_TRAVEL*0.5],['全开',DRAWER_TRAVEL]])
    cabinetFrames.push([label,await cabinetFrame(z)]);
  if(oldDrawer)await sheet('抽屉修复与全行程.png',2,cabinetFrames);
  await open(join(out,'星球二.html'));
  if(values.cycle){
    let clearance=Infinity;
    for(let i=0;i<=72;i++){
      await p.evaluate(t=>planetInspection.windAt(t),WIND_PERIOD*i/72);
      const a=await checkPlanetPaper(p);clearance=Math.min(clearance,a.clearance);
    }
    await p.evaluate(()=>planetInspection.windAt(0));
    console.log('完整周期 73 个姿态通过，纸带至原球外包络最小净距',clearance);
  }
  const button=name=>p.getByRole('button',{name,exact:true});
  async function clickModel(partIndex,names,localZ=0){
    await settle();
    const point=await p.evaluate(({partIndex,names,localZ})=>{
      const {modelViews,camera,renderer}=planetInspection;
      const item=names.reduce((o,name)=>o.getObjectByName(name),modelViews[partIndex].object);
      const v=item.localToWorld(item.position.clone().set(0,0,localZ)).project(camera);
      const r=renderer.domElement.getBoundingClientRect();
      return {x:r.left+(v.x+1)*r.width/2,y:r.top+(1-v.y)*r.height/2};
    },{partIndex,names,localZ});
    await p.mouse.click(point.x,point.y);
  }
  await p.locator('[data-view=part]').click();
  const frames=[];
  for(const [value,label] of [['board','留言板'],['safe','保险箱'],['cabinet','抽屉柜']]){
    await p.selectOption('#part',value);frames.push([label,await picture()]);
    await p.locator('#detail').click();assert.ok(await p.evaluate(()=>planetInspection.camera.zoom>1));
  }
  await sheet('三个模块单件预览.png',3,frames);
  await p.selectOption('#part','cabinet');
  for(const id of ['上','下']){
    await p.selectOption('#drawer',id);
    await p.locator('#slide').fill('73');await p.locator('#slide').dispatchEvent('input');
    assert.equal(await p.locator('#amount').textContent(),'73%');
  }
  await p.locator('#mechanism').click();await p.waitForFunction(()=>document.querySelector('#amount').textContent==='0%');
  await clickModel(2,['上抽屉滑轨','磨圆木拉手'],0.085);
  await p.waitForFunction(()=>document.querySelector('#drawer').value==='上' && document.querySelector('#amount').textContent==='100%');
  await p.waitForFunction(()=>document.querySelector('#amount').textContent==='0%');
  await p.selectOption('#part','safe');await p.locator('#detail').click();
  await clickModel(1,['旋钮轴'],0.24);
  await p.waitForFunction(()=>Math.abs(planetInspection.modelViews[1].object.getObjectByName('旋钮轴').rotation.z)>.03);
  await p.waitForFunction(()=>planetInspection.modelViews[1].object.getObjectByName('旋钮轴').rotation.z===0);
  async function pose(dir){
    await p.evaluate(dir=>{
      const {camera,controls,draw}=planetInspection;
      camera.position.copy(controls.target).add(camera.up.clone().set(...dir).normalize().multiplyScalar(20));controls.update();draw();
    },dir);
  }
  const lock=[];
  if(values.reference)lock.push(['图 3 · 造型参考',(await readFile(values.reference)).toString('base64')]);
  await pose([0,0,1]);lock.push(['成品 · 正面',await picture()]);await pose([1,0,0]);lock.push(['成品 · 侧面',await picture()]);
  if(values.reference)await sheet('锁盘参考与正侧面.png',lock.length,lock,440,355);

  await pose([0.40,0.24,1]);await p.locator('summary').click();
  const chFrames=[];
  for(const [id,label] of [['beauty','成片'],['clay','白模'],['albedo','基础色'],['ao','SSAO 遮蔽'],['depth','深度'],['normal','几何法线'],['roughness','粗糙度'],['metalness','金属度']]){
    await p.selectOption('#channel',id);chFrames.push([label,await picture()]);
  }
  assert.equal(new Set(chFrames.map(f=>f[1])).size,8);
  await sheet('锁盘八种查看通道.png',4,chFrames,310,260);
  await p.selectOption('#channel','beauty');await p.selectOption('#wire','over');const over=await picture();
  await p.selectOption('#wire','only');const only=await picture();assert.notEqual(over,only);assert.notEqual(over,chFrames[0][1]);
  await sheet('锁盘成片与线框.png',3,[['成片',chFrames[0][1]],['叠加线框',over],['纯线框',only]]);
  await p.selectOption('#wire','off');await p.locator('[data-view=scene]').click();await p.locator('summary').click();
  const sceneFrames=[];await p.locator('#finish').click();sceneFrames.push(['原光',await picture()]);
  await p.locator('#finish').click();sceneFrames.push(['增强纸感成片',await picture()]);
  await p.selectOption('#channel','ao');sceneFrames.push(['SSAO 本身的贡献',await picture()]);
  await sheet('同机位原光成片与遮蔽.png',3,sceneFrames);
  await p.selectOption('#channel','beauty');
  const rest=await p.evaluate(()=>Array.from(planetInspection.planet.ribbon.geometry.attributes.position.array));
  const frame=Number(await p.locator('#stage').getAttribute('data-frame'));
  await button('播放微风').click();
  await p.waitForFunction(start=>Number(document.querySelector('#stage').dataset.frame)>start+2,frame);
  await button('暂停微风').click();
  // 在扰动传播到前弧时续播，确保随后检查的是有形变的一帧。
  await p.evaluate(()=>planetInspection.windAt(2.75));
  await button('继续微风').click();
  await p.waitForFunction(rest=>planetInspection.planet.ribbon.geometry.attributes.position.array.some((v,i)=>Math.abs(v-rest[i])>0.015),rest);
  await p.selectOption('#wireTarget','ribbon');await p.selectOption('#wire','over');await settle();
  const paused=await p.evaluate(()=>({
    pose:planetInspection.camera.matrixWorld.toArray(),v:Array.from(planetInspection.planet.ribbon.geometry.attributes.position.array)
  }));
  await p.selectOption('#channel','clay');await p.selectOption('#wire','only');await settle();
  assert.ok(await p.evaluate(prev=>planetInspection.camera.matrixWorld.toArray().every((n,i)=>n===prev.pose[i]) &&
    planetInspection.planet.ribbon.geometry.attributes.position.array.every((n,i)=>n===prev.v[i]),paused));
  await p.selectOption('#wire','off');await p.selectOption('#channel','beauty');await button('回到静态').click();
  await settle();
  assert.ok(await p.evaluate(({rest,pose})=>planetInspection.camera.matrixWorld.toArray().every((n,i)=>n===pose[i]) &&
    planetInspection.planet.ribbon.geometry.attributes.position.array.every((n,i)=>Math.abs(n-rest[i])<1e-6),{rest,pose:paused.pose}));
  // 在主机位按 0.02 秒间隔测量自由端投影，选取偏移最大与随后的半程回位。
  const tail=await p.evaluate(period=>{
    const {planet,camera,renderer,windAt}=planetInspection,ribbon=planet.ribbon,pos=ribbon.geometry.attributes.position;
    const tip=()=>camera.position.clone().fromBufferAttribute(pos,pos.count-4)
      .lerp(camera.position.clone().fromBufferAttribute(pos,pos.count-2),0.5).applyMatrix4(ribbon.matrixWorld);
    const rect=renderer.domElement.getBoundingClientRect();
    windAt(0,false);const anchor=tip(),base=anchor.clone().project(camera);
    const samples=[];
    for(let i=0;i<=Math.ceil(period*50);i++){
      const t=i/50;windAt(t,false);const v=tip().project(camera);
      samples.push({t,pixels:Math.hypot((v.x-base.x)*rect.width/2,(v.y-base.y)*rect.height/2)});
    }
    const peak=samples.reduce((a,b)=>a.pixels<b.pixels?b:a);
    const returning=samples.find(s=>s.t>peak.t && s.pixels<=peak.pixels*0.5);
    windAt(0);return {anchor:anchor.toArray(),peak,returning};
  },WIND_PERIOD);
  console.log('纸尾主机位最大位移及回落（像素）',tail.peak,tail.returning);
  assert.ok(tail.peak.pixels>2);
  const states=[['静态',0],['纸尾最大扰动',tail.peak.t],['回落途中',tail.returning.t]],keyframes=[];
  for(const close of [false,true]){
    if(close)await p.evaluate(anchor=>{
      const {camera,controls,draw}=planetInspection;
      camera.position.sub(controls.target);controls.target.fromArray(anchor);camera.position.add(controls.target);
      camera.zoom=4;camera.updateProjectionMatrix();controls.update();draw();
    },tail.anchor);
    for(const [label,t] of states){
      await p.evaluate(t=>planetInspection.windAt(t),t);
      keyframes.push([close?'自由端近景 · '+label:label+' · '+t.toFixed(2)+' 秒',await picture()]);
    }
  }
  assert.equal(new Set(keyframes.map(f=>f[1])).size,6);
  await sheet('纸带微风关键帧.png',3,keyframes);
  await button('回到静态').click();await p.locator('summary').click();
  await p.setViewportSize({width:390,height:844});await p.locator('[data-view=part]').click();
  await p.selectOption('#part','safe');await p.locator('summary').click();await p.selectOption('#channel','normal');
  await p.selectOption('#wire','over');await p.locator('summary').click();
  await p.locator('[data-view=scene]').click();await p.locator('[data-view=sheet]').click();assert.equal(await p.locator('.cell').count(),12);
  assert.deepEqual(errors,[]);console.log('单件操作、八通道、线框、冻结姿态、静态回位与窄屏入口通过。');
}finally{await browser.close();}
