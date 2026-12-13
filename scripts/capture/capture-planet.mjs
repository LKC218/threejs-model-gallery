import * as esbuild from 'esbuild';
import { chromium } from 'playwright';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { checkPlanetPaper } from '../verify/check-planet-paper.mjs';
import { checkCabinetSeat } from '../verify/check-planet-drawers.mjs';

const out=resolve('交付/星球二');
await mkdir(out,{recursive:true});
const build=await esbuild.build({
  entryPoints:['src/exhibits/planet/main.js'],bundle:true,format:'iife',target:'es2022',minify:true,
  loader:{'.fbx':'binary','.woff2':'dataurl'},outdir:'viewer',write:false,legalComments:'eof'
});
const html=await readFile('pages/planet.html','utf8');
const script=build.outputFiles.find(file=>file.path.endsWith('.js')).text.replace(/<\/script/gi,'<\\/script');
const style=build.outputFiles.find(file=>file.path.endsWith('.css')).text;
const license=await readFile('node_modules/three/LICENSE','utf8');
const file=join(out,'星球二.html');
await writeFile(file,html
  .replace('<link rel="stylesheet" href="./planet.css">',()=>'<style>'+style+'</style>')
  .replace('<script type="module" src="./planet.js"></script>',
    ()=>'<script>'+script+'</script>\n<!--\n'+license+'\n-->'));
const browser=await chromium.launch({
  channel:process.env.EXHIBIT_BROWSER_CHANNEL||(existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'chrome':undefined),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
try {
  const page=await browser.newPage({viewport:{width:980,height:1000},deviceScaleFactor:1});
  await page.context().setOffline(true);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text());});
  await page.goto(pathToFileURL(file).href+'?inspect');
  await page.waitForFunction(()=>document.querySelector('#stage')?.dataset.ready==='true'||document.querySelector('#status')?.innerText.includes('未能'));
  assert.deepEqual(errors,[]);
  assert.equal(await page.locator('#stage').getAttribute('data-ready'),'true');
  const hide=await page.addStyleTag({content:'nav,#reset,#controls,#actions,header{visibility:hidden}'});
  async function snap(name) {
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    await page.screenshot({path:join(out,name),timeout:60000});
  }
  await snap('组合场景.png');
  for(const [name,eye] of [['球背纸带连接.png',[12.6,8.1,-17.3]],['纸带右侧视角.png',[22,3.9,-4.5]]]){
    await page.evaluate(eye=>{const {camera,controls,draw}=planetInspection;camera.position.set(...eye);controls.update();draw();},eye);
    await snap(name);
  }
  await page.locator('canvas').focus();await page.keyboard.press('r');
  const audit=await page.evaluate(()=>{
    const {planet,camera}=window.planetInspection;
    const {globe}=planet;
    const v=camera.position.clone();
    let outer=0,inner=Infinity,triangles=0,maps=0,seam=0;
    globe.traverse(o=>{
      if(!o.isMesh)return;
      const g=o.geometry,p=g.attributes.position;
      const total=g.index?g.index.count:p.count;
      triangles+=total/3;
      for(let i=0;i<p.count;i++){
        const r=v.fromBufferAttribute(p,i).length();outer=Math.max(outer,r);inner=Math.min(inner,r);
      }
      if(g.index){
        const cols=o.name.includes('纸带')||o.name.includes('波带')?240:160;
        for(let i=0;i<p.count;i+=cols+1){
          const first=v.fromBufferAttribute(p,i).clone();
          seam=Math.max(seam,first.distanceTo(v.fromBufferAttribute(p,i+cols)));
        }
      }
    });
    planet.world.traverse(o=>{if(o.isMesh&&(o.material.normalMap||o.material.bumpMap||o.material.displacementMap))maps++;});
    const radius=globe.userData.radius;
    const surfaceOffset=(part,x,y,z)=>v.set(x,y,z).applyMatrix4(part.matrixWorld).length()-radius;
    const cabinetBottom=surfaceOffset(planet.cabinet,0,0,0);
    const footOffsets=planet.board.userData.feet.map(p=>surfaceOffset(planet.board,...p));
    return {diameter:2*outer,radialRange:outer-inner,reference:2*radius,seam,triangles,maps,cabinetBottom,footOffsets,
      footCount:planet.board.userData.feet.length,upperDrawer:!!planet.cabinet.getObjectByName('上抽屉滑轨'),hinge:!!planet.safe.getObjectByName('门铰轴')};
  });
  assert.ok(Math.abs(audit.diameter-audit.reference)<0.0001);
  assert.ok(audit.radialRange>0.045 && audit.seam<0.00001);
  console.log(JSON.stringify(audit,null,2));
  assert.ok(audit.footCount===4 && audit.upperDrawer && audit.hinge && audit.maps===0);
  assert.ok(audit.footOffsets.every(n=>n<0 && n> -0.12));
  const seat=await checkCabinetSeat(page);
  console.log('组合柜底支撑与活动抽屉净距',seat);
  assert.ok(seat.seat>=0 && seat.seat<0.008 && Math.abs(seat.support[0])<1.14 && Math.abs(seat.support[2])<0.94);
  assert.ok(seat.drawerClearance>0.15,'组合场景中球面进入活动抽屉的空间');
  console.log('纸带与实际网格检查',await checkPlanetPaper(page));
  const initial=await page.evaluate(()=>window.planetInspection.camera.quaternion.toArray());
  await page.mouse.move(450,480);await page.mouse.down();await page.mouse.move(850,525,{steps:8});await page.mouse.up();
  assert.notDeepEqual(await page.evaluate(()=>window.planetInspection.camera.quaternion.toArray()),initial);
  await page.mouse.wheel(0,-280);
  await page.waitForFunction(()=>window.planetInspection.camera.zoom>1);
  await page.locator('canvas').focus();await page.keyboard.press('r');
  await page.waitForFunction(()=>window.planetInspection.camera.zoom===1);
  await hide.evaluate(el=>el.remove());
  await page.setViewportSize({width:1440,height:920});
  await page.getByRole('button',{name:'模块四视图'}).click();
  assert.equal(await page.locator('.cell').count(),12);
  const clean=await page.addStyleTag({content:'nav,#reset{visibility:hidden}#views{bottom:35px}'});
  await snap('三个模块四视图.png');
  await clean.evaluate(el=>el.remove());
  await page.setViewportSize({width:1240,height:690});
  await page.getByRole('button',{name:'球面小样'}).click();
  assert.equal(await page.locator('.cell').count(),2);
  const sampleStyle=await page.addStyleTag({content:'nav,#reset{visibility:hidden}#views{bottom:28px}'});
  await snap('球面纸层双光照.png');
  await sampleStyle.evaluate(el=>el.remove());
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'组合场景'}).click();
  await page.getByRole('button',{name:'恢复构图'}).click();
  assert.deepEqual(errors,[]);
} finally {await browser.close();}

