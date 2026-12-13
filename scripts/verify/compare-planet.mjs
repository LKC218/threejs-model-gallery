import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {chromium} from 'playwright';

const {values}=parseArgs({options:{baseline:{type:'string'},reference:{type:'string'},concept:{type:'string'}}});
for(const key of ['baseline','reference','concept'])assert.ok(values[key],'请传入 --'+key);
const out=resolve('交付/星球二'),scratch=resolve('.codex-tmp/纸带比对');
await mkdir(scratch,{recursive:true});
const browser=await chromium.launch({channel:process.env.EXHIBIT_BROWSER_CHANNEL||(existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'chrome':undefined),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:1440,height:920},deviceScaleFactor:1});
  const issues=[];page.on('pageerror',e=>issues.push(e.message));await page.context().setOffline(true);
  async function open(file){
    await page.goto(pathToFileURL(resolve(file)).href+'?inspect');
    await page.locator('#stage[data-ready=true]').waitFor();
  }
  async function captureSheet(file,baseline){
    await open(file);
    await page.addStyleTag({content:'main{background:#faf6ee}main:before,header,nav,#reset,#finish,#controls,#actions,#parts{visibility:hidden}.cell{border-color:transparent}'});
    const sizes=await page.evaluate(baseline=>{
      const {modelViews,planet}=planetInspection;
      if(baseline){
        const source=planet.board.getObjectByName('上框').material.clone();
        source.color.setHex(0xb6b2ac);source.map=null;source.roughness=0.85;
        modelViews.forEach((m,i)=>{
          m.scene.overrideMaterial=source;m.size.fromArray(baseline[i].size);m.center.fromArray(baseline[i].center);
        });
      }
      document.querySelector('[data-view=sheet]').click();
      return modelViews.map(m=>({size:m.size.toArray(),center:m.center.toArray()}));
    },baseline);
    const cells=await page.locator('.cell').evaluateAll(els=>els.map(el=>{
      const r=el.getBoundingClientRect();return [Math.ceil(r.x+2),Math.ceil(r.y+2),Math.floor(r.width-4),Math.floor(r.height-4)];
    }));
    return {sizes,cells,src:(await page.screenshot()).toString('base64')};
  }
  const old=await captureSheet(values.baseline,null);
  const current=join(out,'星球二.html');
  const gray=await captureSheet(current,old.sizes);
  const reference=(await readFile(values.reference)).toString('base64');
  const modelSheet=await page.evaluate(async({old,gray,reference})=>{
    async function img(src){const i=new Image();i.src='data:image/png;base64,'+src;await i.decode();return i;}
    const inputs=await Promise.all([img(old.src),img(gray.src),img(reference)]);
    const cropCanvas=document.createElement('canvas');cropCanvas.width=1440;cropCanvas.height=920;
    const cropCtx=cropCanvas.getContext('2d',{willReadFrequently:true});
    function contentRects(image,cells) {
      cropCtx.drawImage(image,0,0);
      return cells.map(([x,y,w,h])=>{
        const bytes=cropCtx.getImageData(x,y,w,h).data;
        let left=w,right=0,top=h,bottom=0;
        for(let j=0;j<h;j++)for(let i=0;i<w;i++){
          const k=4*(j*w+i);
          if(Math.abs(bytes[k]-250)+Math.abs(bytes[k+1]-246)+Math.abs(bytes[k+2]-238)>35){
            left=Math.min(left,i);right=Math.max(right,i);top=Math.min(top,j);bottom=Math.max(bottom,j);
          }
        }
        return [x+left-1,y+top-1,right-left+3,bottom-top+3];
      });
    }
    const refs=[[35,37,208,232],[288,37,127,231],[498,37,219,231],[806,125,297,97],
      [40,372,174,199],[302,373,183,202],[590,373,172,203],[850,374,170,176],
      [41,730,190,151],[296,729,196,152],[581,730,193,151],[839,693,189,189]];
    const rects=[contentRects(inputs[0],old.cells),contentRects(inputs[1],gray.cells),refs];
    const canvas=document.createElement('canvas');canvas.width=1340;canvas.height=1910;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#faf6ee';ctx.fillRect(0,0,1340,1910);
    ctx.imageSmoothingQuality='high';
    function label(text,x,y,size,color='#605967',bold=false){
      ctx.font=(bold?'600 ':'')+size+'px "Microsoft YaHei",sans-serif';ctx.fillStyle=color;ctx.fillText(text,x,y);
    }
    label('三个模块 · 轮廓对照',42,56,32,'#454453',true);
    const start=166,colW=284,dy=186;
    ['正面','侧面','背面','俯视'].forEach((n,i)=>label(n,start+i*colW+116,96,17));
    for(let row=0;row<3;row++){
      const y0=117+row*592;
      ctx.strokeStyle='#d4c7b4';ctx.beginPath();ctx.moveTo(40,y0);ctx.lineTo(1298,y0);ctx.stroke();
      label(['留言板','保险箱','抽屉柜'][row],40,y0+36,22,'#504957',true);
      const scale=152/rects[0][row*4][3];
      for(let series=0;series<3;series++){
        const cy=y0+106+series*dy;
        label(['调整前','新版灰模','图 4 参考'][series],42,cy+6,16);
        for(let view=0;view<4;view++){
          const rect=rects[series][row*4+view],front=refs[row*4];
          const refScale=view===3?(152*front[2]/front[3])/rect[2]:152/front[3];
          const factor=series===2?refScale:scale,w=rect[2]*factor,h=rect[3]*factor;
          ctx.drawImage(inputs[series],...rect,start+view*colW+(colW-w)/2,cy-h/2,w,h);
        }
      }
    }
    label('前两行每组共用正交机位与缩放。参考图按各模块正面高度对齐。',42,1880,16);
    return canvas.toDataURL().split(',')[1];
  },{old,gray,reference});
  await writeFile(join(out,'模块造型三方对照.png'),Buffer.from(modelSheet,'base64'));

  await page.setViewportSize({width:744,height:832});await open(current);
  await page.addStyleTag({content:'nav,#reset,#finish,#controls,#actions,#parts,header{visibility:hidden}'});
  await page.evaluate(()=>{
    const {camera,planet,controls,draw}=planetInspection,r=planet.globe.userData.radius;
    const scale=241/r;
    controls.target.set(7/scale,21/scale,0);camera.position.copy(controls.target);camera.position.z=24;
    camera.zoom=14.15*scale/832;controls.update();draw();
  });
  const after=await page.screenshot();
  await writeFile(join(scratch,'对齐成片.png'),after);
  await page.evaluate(()=>{document.querySelector('#finish').click();planetInspection.draw();});
  const before=await page.screenshot();assert.ok(!before.equals(after),'后期切换未产生图像变化');
  const concept=(await readFile(values.concept)).toString('base64');
  const trio=await page.evaluate(async inputs=>{
    const c=document.createElement('canvas');c.width=2232;c.height=912;
    const ctx=c.getContext('2d');ctx.fillStyle='#f9f1e3';ctx.fillRect(0,0,c.width,c.height);
    for(const [i,label] of ['图 1 参考','成品 · 原光','成品 · 纸感后期'].entries()){
      const image=new Image();image.src='data:image/png;base64,'+inputs[i];await image.decode();
      ctx.drawImage(image,i*744,80,744,832);ctx.fillStyle='#494653';
      ctx.font='600 25px "Microsoft YaHei",sans-serif';ctx.fillText(label,i*744+32,50);
    }
    return c.toDataURL().split(',')[1];
  },[concept,before.toString('base64'),after.toString('base64')]);
  await writeFile(join(out,'纸带参考与后期对照.png'),Buffer.from(trio,'base64'));
  // 用白色纸带和黑色遮挡物单独出轮廓蒙版，供参考图等比例复核。
  await page.addStyleTag({content:'main{background:black}main:before{display:none}'});
  await page.evaluate(()=>{
    const {planet,renderer,draw}=planetInspection;renderer.shadowMap.enabled=false;
    const base=planet.board.getObjectByName('上框').material;
    for(const [matName,c] of [['物体',0],['纸带',1]]){
      const m=base.clone();m.map=null;m.name=matName;
      m.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',
        'gl_FragColor=vec4(vec3('+c+'.0),1.0);return;');};
      m.customProgramCacheKey=()=>matName;
      planet.world.traverse(o=>{if(o.isMesh && (o===planet.ribbon)===(c===1))o.material=m;});
    }
    draw();
  });
  const mask=await page.screenshot({path:join(scratch,'成品纸带蒙版.png')});
  const contour=await page.evaluate(async encoded=>{
    // 参考图中球前主带的上下边缘，坐标基于 744 × 832 原图。
    const marks=[[125,392,458],[150,408,475],[180,428,492],[220,452,510],[260,470,524],
      [300,485,535],[340,498,543],[365,503,548],[400,508,554],[450,514,562],
      [490,517,565],[520,516,566],[550,511,563],[575,507,557],[600,496,548],
      [625,494,538],[650,482,528]];
    const im=new Image();im.src='data:image/png;base64,'+encoded;await im.decode();
    const canvas=document.createElement('canvas');canvas.width=im.width;canvas.height=im.height;
    const ctx=canvas.getContext('2d');ctx.drawImage(im,0,0);
    const px=ctx.getImageData(0,0,im.width,im.height).data,errors=[];
    for(const [x,upper,lower] of marks){
      const light=y=>px[4*(y*im.width+x)]>127;
      const mid=Math.round((upper+lower)/2);
      if(!light(mid))throw new Error('主纸带未覆盖参考采样点 '+x);
      let a=mid,b=mid;
      while(a>0 && light(a-1))a--;
      while(b<im.height && light(b))b++;
      errors.push(Math.abs(a-upper),Math.abs(b-lower));
    }
    return {columns:marks.length,mean:errors.reduce((s,v)=>s+v,0)/errors.length,max:Math.max(...errors)};
  },mask.toString('base64'));
  console.log('主纸带轮廓像素误差',contour);
  assert.ok(contour.mean<3 && contour.max<=8,'主视角纸带轮廓偏离参考');
  assert.deepEqual(issues,[]);
}finally{await browser.close();}
