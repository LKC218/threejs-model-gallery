import { build } from 'esbuild';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assemblePortableHtml } from '../lib/offline-pack.mjs';
import { exhibits } from '../../exhibits.config.mjs';

const exhibit = exhibits.find(e => e.slug === 'jiangnan');
const out = resolve(exhibit.deliverables[0]);
const file = resolve(out, '江南雨巷·一九九六.html');
await mkdir(out, { recursive: true });
const bundle = await build({
  entryPoints: [exhibit.entryJs], bundle: true, format: 'iife', write: false,
  minify: true, target: 'es2022', loader: { '.hdr': 'binary' }, outdir: out,
});
const asset = ext => bundle.outputFiles.find(f=>f.path.endsWith(ext));
const html = await assemblePortableHtml({
  templatePath: 'pages/' + exhibit.html, bundleName: exhibit.bundleName,
  inlineCss: asset('.css').text, scriptBytes: asset('.js').contents,
});
await writeFile(file, html);
const channel = process.env.EXHIBIT_BROWSER_CHANNEL ||
  (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined);
const browser = await chromium.launch({ channel, args: ['--enable-unsafe-swiftshader','--enable-gpu'] });
const report = { errors: [], views: [] };
try {
  const page = await browser.newPage({ offline: true, viewport: {width:1920,height:1080} });
  page.on('console', m => { if(m.type()==='error') report.errors.push(m.text()); });
  page.on('pageerror', e => report.errors.push(e.message));
  page.on('request', r => { if(/^https?:/.test(r.url())) report.errors.push(r.url()); });
  const url = pathToFileURL(file).href;
  await page.goto(url+'?capture=1');
  await page.locator('canvas[data-ready=true]').waitFor({timeout:60000});
  report.gpu = await page.evaluate(()=>window.jiangnan.gpu);
  const labels = {entry:'巷口',lane:'巷中',water:'积水',wires:'晚霞',shop:'永兴商店',window:'窗下',
    bike:'单车',car:'车灯',turn:'支巷',back:'回望'};
  for (const [name,label] of Object.entries(labels)) {
    const stats = await page.evaluate(n=>{window.jiangnan.go(n);return window.jiangnan.stats();},name);
    await page.screenshot({path:resolve(out,label+'.png')});
    report.views.push({name,label,...stats});
    console.log(label,stats.triangles);
  }
  const audit=resolve('docs/验收截图/江南雨巷');
  await mkdir(audit,{recursive:true});
  await page.evaluate(()=>window.jiangnan.go('turn'));
  await page.keyboard.down('w');
  const branch=await page.evaluate(()=>{
    for(let i=0;i<44;i++)window.jiangnan.advance(.08);
    return window.jiangnan.stats().position;
  });
  await page.keyboard.up('w');
  report.branch=branch;
  if(branch[0]<5 || branch[2]<-15.23 || branch[2]>-13.83)report.errors.push('支巷通行失败');
  await page.evaluate(()=>window.jiangnan.advance(.4));
  await page.screenshot({path:resolve(audit,'支巷院内.png')});
  for(const [name,dir] of Object.entries({俯视:[0,1,0],沿街:[0,0,1],东侧:[1,0,0],西侧:[-1,0,0],轴测:[1,1,1]})){
    await page.evaluate(d=>window.jiangnan.overview(d),dir);
    await page.screenshot({path:resolve(audit,name+'.png')});
  }
  await page.setViewportSize({width:1280,height:720});
  await page.goto(url);
  await page.locator('canvas[data-ready=true]').waitFor({timeout:60000});
  await page.locator('#sound').click();
  await page.waitForFunction(()=>document.querySelector('#sound').getAttribute('aria-pressed')==='true');
  await page.keyboard.down('w');
  const start = await page.evaluate(()=>window.jiangnan.stats());
  const frames = await page.evaluate(async()=>{
    const begin=performance.now();
    let count=0;
    while(performance.now()-begin<3000){
      await new Promise(resolve=>requestAnimationFrame(resolve));count++;
    }
    return count*1000/(performance.now()-begin);
  });
  await page.keyboard.up('w');
  const end = await page.evaluate(()=>window.jiangnan.stats());
  report.walk = {start,end,framesPerSecond: Number(frames.toFixed(1))};
  if(end.position[2]>=start.position[2]) report.errors.push('行走未生效');
  await page.mouse.move(800,380);await page.mouse.down();await page.mouse.move(570,345,{steps:5});await page.mouse.up();
  await page.waitForFunction(y=>Math.abs(window.jiangnan.stats().heading-y)>.25,end.heading);
  await page.locator('#sound').click();
  console.log(report.gpu,report.walk,report.errors);
  await writeFile(resolve(out,'验收.json'),JSON.stringify(report,null,2));
  if(report.errors.length) throw Error(report.errors.join('\n'));
} finally {
  await browser.close();
}
