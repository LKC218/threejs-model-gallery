import { chromium } from 'playwright';
import * as esbuild from 'esbuild';
import { existsSync } from 'node:fs';
import { readFile,mkdir,writeFile } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { zipSync } from 'three/addons/libs/fflate.module.js';
import { buildProduction } from '../build.mjs';

// 此函数随离线 HTML 一起运行，资源从当前文件读入。
async function startOffline(encodedScript) {
  const status=document.getElementById('status');
  if(typeof DecompressionStream!=='function'){
    status.textContent='请使用支持本地解压的新版 Chrome 或 Edge 打开展台。';
    return;
  }
  try{
    const bytes=Uint8Array.from(atob(encodedScript),character=>character.charCodeAt(0));
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const script=document.createElement('script');
    script.textContent=await new Response(stream).text();
    document.body.append(script);
  }catch(error){
    status.textContent='展台数据解压失败，请重新获取完整的 HTML 文件。';
    console.error(error);
  }
}

const {values}=parseArgs({options:{reference:{type:'string'},out:{type:'string',default:'交付/D350运输车'},display:{type:'boolean'}}});
const out=resolve(values.out);
const source=values.reference?await readFile(values.reference):null;
const deliverables=new Map();
const errors=[];
await buildProduction();
const server=await esbuild.context({stdin:{contents:''},write:false});
let browser;
try {
  const {port}=await server.serve({servedir:'dist',host:'127.0.0.1',port:0});
  const channel=process.env.EXHIBIT_BROWSER_CHANNEL||
    (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'chrome':undefined);
  browser=await chromium.launch({channel,args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:2200,height:1650},deviceScaleFactor:1,locale:'zh-CN'});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
  const base='http://127.0.0.1:'+port+'/carrier.html';
  async function enter(query='') {
    await page.goto(base+'?capture=1&'+query);
    await page.locator('#carrier[data-ready="true"]').waitFor();
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  }
  async function take(query) { await enter(query);return page.screenshot({type:'png'}); }

  async function captureChannels() {
    await page.setViewportSize({width:1040,height:780});
    await enter();
    const panels=[];
    const select=page.locator('#channel');
    for (const channel of ['beauty','albedo','normal','roughness','metalness','ao','depth','wire']) {
      const frame=await page.locator('#carrier').getAttribute('data-frame');
      await select.selectOption(channel,{force:true});
      if(channel==='beauty') await page.evaluate(()=>document.querySelector('#wire').click());
      if(channel==='albedo') await page.evaluate(()=>document.querySelector('#wire').click());
      await page.waitForFunction(previous=>document.querySelector('#carrier').dataset.frame!==previous,frame);
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      const label=channel==='beauty'?'成片叠加线框':await select.locator('option:checked').innerText();
      const shot=await page.screenshot({type:'png'});
      panels.push({label,image:shot.toString('base64')});
    }
    const sheet=await page.evaluate(async panels=>{
      const canvas=document.createElement('canvas'),width=520,height=390,caption=47;
      canvas.width=width*4;canvas.height=(height+caption)*2;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#222a30';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.font='600 21px "Microsoft YaHei",sans-serif';
      for (const [i,panel] of panels.entries()) {
        const img=new Image();img.src='data:image/png;base64,'+panel.image;await img.decode();
        const x=i%4*width,y=Math.floor(i/4)*(height+caption);
        ctx.fillStyle='#f7eedd';ctx.fillText(panel.label,x+16,y+31);
        ctx.drawImage(img,x,y+caption,width,height);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    },panels);
    return Buffer.from(sheet,'base64');
  }

  async function captureStudioViewsAndTiming() {
    // 同一页的输出缓冲作为所有图版的来源，避免图版与实时材质分叉。
    const hero=await take('view=hero');
    deliverables.set('参考机位.png',hero);
    deliverables.set('正侧视图.png',await take('view=side'));
    deliverables.set('车尾视图.png',await take('view=rear'));
    const off=await take('view=hero&effects=off');
    async function sheet(mode,images) {
      const result=await page.evaluate(async({mode,images})=>{
        const pics=await Promise.all(images.map(url=>new Promise((ok,fail)=>{
          const img=new Image();img.onload=()=>ok(img);img.onerror=fail;img.src=url;
        })));
        const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
        const compare=mode==='effects',panel=compare?990:750, height=panel*.75;
        canvas.width=panel*(compare?2:3);canvas.height=Math.ceil(height)+(compare?246:0)+56;
        ctx.fillStyle='#272423';ctx.fillRect(0,0,canvas.width,canvas.height);
        const label=(x,t)=>{ctx.font='600 22px "Microsoft YaHei",sans-serif';ctx.fillStyle='#fbefde';ctx.fillText(t,x,35);};
        if(compare) {
          for(let i=0;i<2;i++) {
            const x=i*panel;
            label(x+20,i===0?'基础渲染':'环境遮蔽与灯光辉光');
            ctx.drawImage(pics[i],x,56,panel,height);
            // 放大同一处车头与轮眉，保留暗部和高光的可比性。
            ctx.drawImage(pics[i],62,640,1170,292,x,56+height+2,panel,244);
          }
        } else {
          label(18,'原始参考');label(panel+18,'三维灰模');label(2*panel+18,'轮廓叠图 · 青线为灰模外缘');
          ctx.drawImage(pics[0],0,56,panel,height);ctx.drawImage(pics[1],panel,56,panel,height);
          ctx.drawImage(pics[0],2*panel,56,panel,height);
          const layer=document.createElement('canvas');layer.width=panel;layer.height=Math.ceil(height);
          const lc=layer.getContext('2d',{willReadFrequently:true});lc.drawImage(pics[2],0,0,panel,height);
          const mask=lc.getImageData(0,0,layer.width,layer.height);
          lc.drawImage(pics[1],0,0,panel,height);const overlay=lc.getImageData(0,0,layer.width,layer.height);
          for(let y=0;y<layer.height;y++)for(let x=0;x<panel;x++) {
            const idx=(y*panel+x)*4;const inside=mask.data[idx]>120;
            overlay.data[idx+3]=inside?72:0;
            if(inside && (mask.data[idx-8]<120||mask.data[idx+8]<120||
              mask.data[idx-panel*8]<120||mask.data[idx+panel*8]<120)) {
              overlay.data.set([75,243,218,255],idx);
            }
          }
          lc.putImageData(overlay,0,0);ctx.drawImage(layer,2*panel,56);
        }
        return canvas.toDataURL('image/png').split(',')[1];
      },{mode,images:images.map(b=>'data:image/'+(b[0]===0xff?'jpeg':'png')+';base64,'+b.toString('base64'))});
      return Buffer.from(result,'base64');
    }
    deliverables.set('后期开关对照.png',await sheet('effects',[off,hero]));
    const gray=await take('mode=blockout');
    if(source) deliverables.set('参考图与灰模叠图.png',await sheet('gray',[source,gray,await take('mode=matte')]));
    else deliverables.set('灰模.png',gray);

    // 使用同一正式场景、输入处理器和后期管线，记录连续环绕时完成帧之间的墙钟间隔。
    await page.setViewportSize({width:1920,height:1080});await enter('view=hero');
    async function orbitSample() {
      return page.evaluate(async()=>{
        const el=document.querySelector('#carrier'), gl=el.getContext('webgl2');
        const tick=()=>new Promise(done=>requestAnimationFrame(done));
        const samples=[];let previous=0;
        for(let i=0;i<104;i++) {
          const frame=el.dataset.frame;
          el.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));
          while(frame===el.dataset.frame) await tick();
          gl.finish();
          const now=performance.now();
          if(i>=14) samples.push(now-previous);
          previous=now;
        }
        samples.sort((a,b)=>a-b);
        const v=p=>Number(samples[Math.ceil(samples.length*p)-1].toFixed(2));
        return {采样帧数:samples.length,中位帧间隔毫秒:v(.5),P95帧间隔毫秒:v(.95)};
      });
    }
    const device=await page.evaluate(()=>{
      const gl=document.querySelector('canvas').getContext('webgl2'),dbg=gl.getExtension('WEBGL_debug_renderer_info');
      return {渲染器:dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
        浏览器:navigator.userAgent,绘图缓冲:[gl.drawingBufferWidth,gl.drawingBufferHeight],像素比:devicePixelRatio};
    });
    const onTiming=await orbitSample();
    await enter('view=hero&effects=off');const offTiming=await orbitSample();
    if(errors.length)throw new Error(errors.join('\n'));
    const report={记录时间:new Date().toISOString(),...device,
      测量方式:'本机浏览器无头模式，逐帧发送右方向键；预热14帧，以 performance.now 与 gl.finish 记录相邻完成帧间隔。包含浏览器调度与垂直同步。',
      开启后期:onTiming,关闭后期:offTiming};
    deliverables.set('渲染测量.json',JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report,null,2));
  }
  if (!values.display) await captureStudioViewsAndTiming();
  deliverables.set('渲染通道与线框.png',await captureChannels());
  const packed=await esbuild.build({entryPoints:['src/exhibits/carrier/main.js'],outdir:'viewer',write:false,
    bundle:true,minify:true,format:'iife',target:'es2022',loader:{'.woff2':'dataurl'},legalComments:'inline'});
  const inlineCss=packed.outputFiles.find(file=>file.path.endsWith('.css')).text;
  const scriptBytes=packed.outputFiles.find(file=>file.path.endsWith('.js')).contents;
  const compressedScript=gzipSync(scriptBytes,{level:9}).toString('base64');
  const [template,threeLicense,fontLicense]=await Promise.all([
    readFile('pages/carrier.html','utf8'),readFile('node_modules/three/LICENSE','utf8'),
    readFile('node_modules/@fontsource/barlow-condensed/LICENSE','utf8')]);
  const portable=template.replace('<link rel="stylesheet" href="./carrier.css">',()=>'<style>'+inlineCss+'</style>')
    .replace('<script type="module" src="./carrier.js"></script>',()=>'<script>('+startOffline.toString()+')("'+compressedScript+'");</script>')
    .replace('</html>',()=>'<!--\n'+threeLicense+'\n'+fontLicense+'\n-->\n</html>');
  deliverables.set('D350运输车.html',portable);
  deliverables.set('D350运输车-仅互动展台.zip',zipSync({'D350运输车.html':Buffer.from(portable)},{level:9}));
  const animatedName='D350运输车-动画版.html';
  const animated=portable.replace('<select id="motion-clip">','<select id="motion-clip" data-autoplay-clip="tour">');
  deliverables.set(animatedName,animated);
  deliverables.set('D350运输车-动画版.zip',zipSync({[animatedName]:Buffer.from(animated)},{level:9}));
  await mkdir(out,{recursive:true});
  for(const [name,data] of deliverables) await writeFile(join(out,name),data);
  await page.route(/^https?:/,route=>route.abort());
  await page.goto(pathToFileURL(join(out,'D350运输车.html')).href);
  await page.locator('#carrier[data-ready="true"]').waitFor();
  await page.getByRole('button',{name:'车尾视图'}).click();
  await page.locator('#carrier[data-view="rear"]').waitFor();
  const display=page.getByRole('combobox',{name:'显示通道'});
  await display.selectOption('normal');
  await page.getByRole('button',{name:'叠加线框'}).click();
  await page.locator('#carrier[data-channel="normal"][data-wire="true"]').waitFor();
  await display.selectOption('wire');
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  for(const [clip,time] of [['arrival',7],['crossing',8.5],['unloading',10],['tour',36]]){
    await page.locator('#motion-clip').selectOption(clip);
    await page.getByRole('slider',{name:'车辆动画时间'}).fill(String(time));
    await page.locator('#carrier[data-clip="'+clip+'"]').waitFor();
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  }
  await display.selectOption('beauty');
  await page.locator('#carrier[data-view="tour"]').waitFor();
  await page.getByRole('button',{name:'播放',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#motion-time').valueAsNumber>36.15);
  await page.getByRole('button',{name:'暂停',exact:true}).click();
  await page.goto(pathToFileURL(join(out,animatedName)).href);
  await page.locator('#carrier[data-ready="true"][data-clip="tour"][data-view="tour"]').waitFor();
  await page.waitForFunction(()=>document.querySelector('#motion-time').valueAsNumber>.2);
  await page.getByRole('button',{name:'暂停',exact:true}).click();
  if(errors.length)throw new Error(errors.join('\n'));
  console.log('已验证离线展台的机位、通道、线框、四段动画以及动画版的首次自动播放。');
} finally {await browser?.close();await server.dispose();}

