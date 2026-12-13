import { chromium } from 'playwright';
import * as esbuild from 'esbuild';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir,readdir,rename,rm,writeFile } from 'node:fs/promises';
import { dirname,join,resolve } from 'node:path';
import { buildProduction } from '../build.mjs';
import { clips,sampleMotion } from '../../src/exhibits/carrier/motion.js';

const out=resolve('交付/D350运输车/动画'),fps=24;
const cache=resolve(dirname(chromium.executablePath()),'../..');
const binary=process.platform==='win32'?'ffmpeg-win64.exe':process.platform==='darwin'?'ffmpeg-mac':'ffmpeg-linux';
const directory=existsSync(cache)?(await readdir(cache)).filter(s=>s.startsWith('ffmpeg-')).sort().at(-1):null;
const encoder=process.env.FFMPEG_PATH || (directory?join(cache,directory,binary):'ffmpeg');
const channel=process.env.EXHIBIT_BROWSER_CHANNEL ||
  (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'chrome':undefined);
const tourOnly=process.argv.includes('--tour');
const names=tourOnly?['tour']:['arrival','crossing','unloading'];
const thumbnails=[];
const middlePeak=station=>{
  let best=0;
  for(let i=0;i<=14*fps;i++){
    if(Math.abs(sampleMotion('crossing',i/fps).x+station)<Math.abs(sampleMotion('crossing',best/fps).x+station))best=i;
  }
  return best;
};
const keyFrames={arrival:[0,6*fps,11*fps],crossing:[0,4.44,6.98].map(middlePeak),unloading:[4.7,9.5,17.95].map(t=>Math.round(t*fps))};
keyFrames.tour=[0,5,10.08,13.23,15.04,23.8,31.5,36,45].map(t=>Math.min(clips.tour.duration*fps-1,Math.round(t*fps)));

await mkdir(out,{recursive:true});await buildProduction();
const server=await esbuild.context({stdin:{contents:''},write:false});
let browser;
try{
  const {port}=await server.serve({host:'127.0.0.1',servedir:'dist',port:0});
  browser=await chromium.launch({channel,args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  async function enter(clip){
    await page.goto('http://127.0.0.1:'+port+'/carrier.html?capture=1&clip='+clip);
    await page.locator('#carrier[data-ready=true]').waitFor();
  }
  for(const clip of names){
    await enter(clip);
    const target=join(out,clips[clip].title+'.webm'),temp=target+'.'+process.pid+'.webm';
    // 浏览器 JPEG 使用全范围，显式转换以便不同版本的编码器输出一致的亮度。
    const child=spawn(encoder,['-hide_banner','-loglevel','error','-f','image2pipe','-c:v','mjpeg','-r',String(fps),
      '-i','pipe:0','-an','-vf','scale=in_range=full:out_range=limited','-color_range','tv',
      '-c:v','libvpx','-pix_fmt','yuv420p','-b:v','2600k','-threads','4','-deadline','realtime','-cpu-used','5','-y',temp],
      {stdio:['pipe','ignore','inherit'],windowsHide:true});
    const finished=once(child,'close');finished.catch(()=>{});
    let ioError;child.stdin.on('error',e=>{ioError=e;});
    try{
      const total=clips[clip].duration*fps;
      for(let i=0;i<total;i++){
        const t=i===total-1?clips[clip].duration:i/fps;
        const data=await page.evaluate(t=>new Promise(done=>{
          const slider=document.querySelector('#motion-time');slider.value=String(t);
          slider.dispatchEvent(new Event('input',{bubbles:true}));
          // 绘图回调之后、浏览器清空缓冲之前，从正式画布读取这一帧。
          requestAnimationFrame(()=>done(document.querySelector('#carrier').toDataURL('image/jpeg',.91).split(',')[1]));
        }),t);
        if(ioError)throw ioError;
        await new Promise((ok,fail)=>child.stdin.write(Buffer.from(data,'base64'),e=>e?fail(e):ok()));
        if(keyFrames[clip].includes(i))thumbnails.push({data,title:clips[clip].title,t,phase:sampleMotion(clip,t).phase});
      }
      child.stdin.end();const [code]=await finished;if(code!==0)throw Error('影片编码失败 '+code);
      if(errors.length)throw Error(errors.join('\n'));
      await rename(temp,target);console.log(clips[clip].title+' '+total+' 帧');
    }finally{if(child.exitCode===null&&!child.killed)child.kill();await rm(temp,{force:true});}
  }
  const sheet=await page.evaluate(async tiles=>{
    const c=document.createElement('canvas'),w=560,h=315,caption=43;c.width=w*3;c.height=(h+caption)*3;
    const ctx=c.getContext('2d');ctx.fillStyle='#282421';ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle='#ffedcf';ctx.font='600 19px "Microsoft YaHei",sans-serif';
    for(const [i,tile] of tiles.entries()){
      const image=new Image();image.src='data:image/jpeg;base64,'+tile.data;await image.decode();
      const x=i%3*w,y=Math.floor(i/3)*(h+caption);
      ctx.fillText(tile.title+'  ·  '+tile.phase+'    '+tile.t.toFixed(1)+' 秒',x+14,y+29);
      ctx.drawImage(image,x,y+caption,w,h);
    }
    return c.toDataURL('image/png').split(',')[1];
  },thumbnails);
  await writeFile(join(out,tourOnly?'连续运镜关键帧.png':'三段动画关键帧.png'),Buffer.from(sheet,'base64'));
  await page.setViewportSize({width:1920,height:1080});
  const performanceReport={};
  for(const clip of names){
    await enter(clip);
    performanceReport[clips[clip].title]=await page.evaluate(async clip=>{
      const el=document.querySelector('canvas'),gl=el.getContext('webgl2');
      const marker=gl.getExtension('WEBGL_debug_renderer_info');
      const slider=document.querySelector('#motion-time');
      slider.value=String(({arrival:3,crossing:3.5,unloading:7.5,tour:9})[clip]);
      slider.dispatchEvent(new Event('input'));document.querySelector('#motion-play').click();
      const tick=()=>new Promise(ok=>requestAnimationFrame(ok));
      const intervals=[];let last=0,frame=el.dataset.frame;
      for(let i=0;i<115;i++){
        if(document.querySelector('#motion-player').dataset.playing==='false')document.querySelector('#motion-play').click();
        do{await tick();}while(el.dataset.frame===frame);
        frame=el.dataset.frame;gl.finish();const now=performance.now();
        if(i>=15)intervals.push(now-last);last=now;
      }
      document.querySelector('#motion-play').click();intervals.sort((a,b)=>a-b);
      return {显卡:marker?gl.getParameter(marker.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
        像素:[gl.drawingBufferWidth,gl.drawingBufferHeight],采样帧数:intervals.length,
        中位帧间隔毫秒:+intervals[49].toFixed(2),P95帧间隔毫秒:+intervals[94].toFixed(2)};
    },clip);
  }
  if(errors.length)throw Error(errors.join('\n'));
  await writeFile(join(out,tourOnly?'连续运镜播放测量.json':'动画播放测量.json'),JSON.stringify({日期:new Date().toISOString(),浏览器:browser.version(),
    测量方式:'开启后期的桌面无头浏览器，实际播放、GPU 同步完成后读相邻帧间隔，每段预热 15 帧。',片段:performanceReport},null,2)+'\n');
  console.log(JSON.stringify(performanceReport));
}finally{await browser?.close();await server.dispose();}

