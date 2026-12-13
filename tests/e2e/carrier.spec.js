import {test,expect} from '@playwright/test';

test('手动放大与原机位中央裁切保持相同透视',async({page})=>{
  await page.goto('/carrier.html?capture=1&channel=albedo');
  const canvas=page.locator('#carrier');
  await expect(canvas).toHaveAttribute('data-ready','true');
  const before=await canvas.screenshot();
  await canvas.focus();
  for(let i=0;i<6;i++)await canvas.press('+');
  await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
  const after=await canvas.screenshot();
  const error=await page.evaluate(async({before,after})=>{
    const decode=async data=>{
      const im=new Image();im.src='data:image/png;base64,'+data;await im.decode();return im;
    };
    const a=await decode(before),b=await decode(after),w=b.width,h=b.height;
    const buf=document.createElement('canvas');buf.width=w;buf.height=h;
    const ctx=buf.getContext('2d',{willReadFrequently:true}),zoom=1.09**6;
    ctx.drawImage(a,(w-w/zoom)/2,(h-h/zoom)/2,w/zoom,h/zoom,0,0,w,h);
    const expected=ctx.getImageData(0,0,w,h).data;
    ctx.drawImage(b,0,0);const actual=ctx.getImageData(0,0,w,h).data;
    let mismatch=0,samples=0;
    for(let y=Math.floor(h*.30);y<h*.75;y+=2)for(let x=4;x<w-4;x+=2){
      const i=(y*w+x)*4;
      // 跳过中性背景；统计轮胎、板缝、舱壁及标识的明显错位。
      if(expected[i]===41 && expected[i+1]===49 && expected[i+2]===58)continue;
      samples++;
      if(Math.max(...[0,1,2].map(k=>Math.abs(expected[i+k]-actual[i+k])))>45)mismatch++;
    }
    return mismatch/samples;
  },{before:before.toString('base64'),after:after.toString('base64')});
  expect(error).toBeLessThan(.04);
});

test('六种通道与可见三角线可组合，并恢复同一自由机位画面',async({page})=>{
  test.setTimeout(120000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text());});
  await page.goto('/carrier.html');
  const canvas=page.locator('#carrier');
  const select=page.getByRole('combobox',{name:'显示通道'});
  const wire=page.getByRole('button',{name:'叠加线框'});
  const effects=page.getByRole('button',{name:'后期效果'});
  await expect(canvas).toHaveAttribute('data-ready','true');
  await effects.click();
  await canvas.focus();await canvas.press('ArrowRight');
  const {width,height}=await canvas.boundingBox();
  const clip={x:Math.floor(width*.25),y:Math.floor(height*.48),
    width:Math.floor(width*.52),height:Math.floor(height*.15)};
  async function sample(){
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    return page.screenshot({clip});
  }
  const original=await sample();
  const rendered=[];
  for(const channel of ['albedo','normal','roughness','metalness','ao','depth']){
    await select.selectOption(channel);
    await expect(canvas).toHaveAttribute('data-channel',channel);
    await expect(effects).toBeDisabled();
    const image=await sample();
    expect(rendered.some(other=>other.equals(image)),channel).toBe(false);
    rendered.push(image);
    await wire.click();await expect(wire).toHaveAttribute('aria-pressed','true');
    expect((await sample()).equals(image),channel+' 的线框应改变车体像素').toBe(false);
    await wire.click();
  }
  await select.selectOption('wire');
  await expect(wire).toBeDisabled();await expect(wire).toHaveAttribute('aria-pressed','true');
  expect(rendered.some(other=>other.equals(original))).toBe(false);
  await select.selectOption('beauty');
  await expect(wire).toHaveAttribute('aria-pressed','false');
  await expect(effects).toBeEnabled();await expect(effects).toHaveAttribute('aria-pressed','false');
  await expect(canvas).toHaveAttribute('data-view','free');
  expect((await sample()).equals(original)).toBe(true);
  await wire.click();await select.selectOption('wire');await select.selectOption('normal');
  await expect(wire).toHaveAttribute('aria-pressed','true');
  expect(errors).toEqual([]);
});

test('车辆可切换机位、环绕、缩放、复位和开关后期',async({page},info)=>{
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto('/carrier.html');
  const canvas=page.locator('#carrier');
  await expect(canvas).toHaveAttribute('data-ready','true');
  await expect(canvas).toHaveAttribute('data-view','hero');
  for(const [name,view] of [['车尾视图','rear'],['正侧视图','side']]) {
    await page.getByRole('button',{name}).click();
    await expect(canvas).toHaveAttribute('data-view',view);
    await expect(page.getByRole('button',{name})).toHaveAttribute('aria-pressed','true');
  }
  const effects=page.getByRole('button',{name:'后期效果'});
  await effects.click();await expect(effects).toHaveAttribute('aria-pressed','false');
  await effects.click();await expect(effects).toHaveAttribute('aria-pressed','true');
  const box=await canvas.boundingBox(),x=box.x+box.width*.5,y=box.y+box.height*.55;
  if(info.project.name==='手机') {
    const client=await page.context().newCDPSession(page);
    await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+45,y:y-12}]});
    await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }else{
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+65,y-15,{steps:3});await page.mouse.up();
  }
  await expect(canvas).toHaveAttribute('data-view','free');
  await canvas.focus();await canvas.press('+');await canvas.press('ArrowRight');await canvas.press('r');
  await expect(canvas).toHaveAttribute('data-view','hero');
  await expect(page.getByRole('button',{name:'参考机位'})).toHaveAttribute('aria-pressed','true');
  await page.setViewportSize({width:820,height:620});
  await expect.poll(()=>canvas.evaluate(el=>[el.width,el.height])).toEqual([820,620]);
  expect(errors).toEqual([]);
});

