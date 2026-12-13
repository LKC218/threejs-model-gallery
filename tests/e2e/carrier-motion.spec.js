import {test,expect} from '@playwright/test';

test('一镜到底支持定位、接管、恢复原时刻构图和播到终点',async({page,isMobile})=>{
  test.setTimeout(110000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto('/carrier.html?clip=tour&time=13.23');
  const canvas=page.locator('#carrier'),slider=page.locator('#motion-time');
  const resume=page.getByRole('button',{name:'恢复运镜'});
  const phase=page.locator('#motion-phase'),player=page.locator('#motion-player');
  await expect(canvas).toHaveAttribute('data-ready','true');
  await expect(canvas).toHaveAttribute('data-view','tour');
  await expect(phase).toHaveText('中轴越障');await expect(resume).toBeHidden();
  await expect(slider).toHaveAttribute('max','45');
  // 比较同一片车身像素，避开控件焦点、字幕和浏览器原生滑块。
  const {width,height}=await canvas.boundingBox();
  const crop={x:Math.floor(width*.23),y:Math.floor(height*.43),width:Math.floor(width*.55),height:Math.floor(height*.16)};
  const frame=async()=>{
    await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
    return page.screenshot({clip:crop});
  };
  const middle=await frame();
  await slider.fill('36');await expect(phase).toHaveText('移出货箱');
  const cargo=await frame();expect(cargo.equals(middle)).toBe(false);
  await slider.fill('13.23');expect((await frame()).equals(middle)).toBe(true);
  await slider.fill('36');expect((await frame()).equals(cargo)).toBe(true);
  await page.getByRole('button',{name:'正侧视图'}).click();await expect(resume).toBeVisible();
  expect((await frame()).equals(cargo)).toBe(false);
  await resume.click();await expect(canvas).toHaveAttribute('data-view','tour');
  expect((await frame()).equals(cargo)).toBe(true);
  if(isMobile)await page.touchscreen.tap(Math.floor(width*.5),Math.floor(height*.5));
  else{await canvas.focus();await canvas.press('ArrowRight');}
  await expect(canvas).toHaveAttribute('data-view','free');
  await page.getByRole('button',{name:'播放',exact:true}).click();
  await expect.poll(()=>slider.inputValue().then(Number)).toBeGreaterThan(36.1);
  await expect(canvas).toHaveAttribute('data-view','free');
  await page.getByRole('button',{name:'暂停',exact:true}).click();
  const paused=await slider.inputValue();
  if(isMobile)await resume.tap();else{await canvas.focus();await canvas.press('r');}
  await expect(canvas).toHaveAttribute('data-view','tour');await expect(slider).toHaveValue(paused);
  await page.locator('#channel').selectOption('normal');await page.getByRole('button',{name:'叠加线框'}).click();
  await expect(slider).toHaveValue(paused);await expect(canvas).toHaveAttribute('data-view','tour');
  await slider.fill('44.9');await page.getByRole('button',{name:'播放',exact:true}).click();
  await expect(slider).toHaveValue('45');await expect(phase).toHaveText('卸货完成');
  await expect(player).toHaveAttribute('data-playing','false');
  await page.getByRole('button',{name:'从头播放'}).click();
  await expect.poll(()=>slider.inputValue().then(Number)).toBeLessThan(3);
  await page.locator('#motion-clip').selectOption('static');
  await expect(canvas).toHaveAttribute('data-view','hero');await expect(resume).toBeHidden();
  expect(errors).toEqual([]);
});

test('三段演示可播放、暂停、回拖、重播并退出到参考构图',async({page})=>{
  test.setTimeout(140000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto('/carrier.html');
  const canvas=page.locator('#carrier'),clip=page.locator('#motion-clip'),time=page.locator('#motion-time');
  const player=page.locator('#motion-player');
  await expect(canvas).toHaveAttribute('data-ready','true');await expect(player).toBeHidden();
  const still=async()=>{
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    const {width,height}=await canvas.boundingBox();
    return page.screenshot({clip:{x:Math.floor(width*.22),y:Math.floor(height*.45),width:Math.floor(width*.50),height:Math.floor(height*.22)}});
  };
  const original=await still();
  for(const [id,duration,middle,phrase] of [['arrival',12,6,'驶过标线'],['crossing',14,8.5,'中轴越障'],['unloading',18,9,'移出货箱']]){
    await clip.selectOption(id);
    await expect(canvas).toHaveAttribute('data-view',id);
    await expect(time).toHaveValue('0');await expect(time).toHaveAttribute('max',String(duration));
    await page.getByRole('button',{name:'播放',exact:true}).click();
    await expect.poll(()=>time.inputValue().then(Number)).toBeGreaterThan(.06);
    await page.getByRole('button',{name:'暂停',exact:true}).click();
    const paused=await time.inputValue();await expect(player).toHaveAttribute('data-playing','false');
    await still();await expect(time).toHaveValue(paused);
    await time.fill(String(middle));await expect(page.locator('#motion-phase')).toHaveText(phrase);
    await page.locator('#channel').selectOption('wire');
    const mid=await still();
    await time.fill(String(duration));expect((await still()).equals(mid)).toBe(false);
    await time.fill(String(middle));expect((await still()).equals(mid)).toBe(true);
    await page.locator('#channel').selectOption('depth');await expect(time).toHaveValue(String(middle));
    await page.getByRole('button',{name:'叠加线框'}).click();
    await canvas.focus();await canvas.press('ArrowRight');await expect(canvas).toHaveAttribute('data-view','free');
    await canvas.press('r');await expect(canvas).toHaveAttribute('data-view',id);
    await page.getByRole('button',{name:'叠加线框'}).click();
    await page.locator('#channel').selectOption('beauty');
    await time.fill(String(duration-.08));await page.getByRole('button',{name:'播放',exact:true}).click();
    await expect(time).toHaveValue(String(duration));await expect(player).toHaveAttribute('data-playing','false');
    await page.getByRole('button',{name:'重播',exact:true}).click();
    await expect.poll(()=>time.inputValue().then(Number)).toBeLessThan(3);
  }
  await clip.selectOption('static');await expect(player).toBeHidden();
  await expect(canvas).toHaveAttribute('data-view','hero');
  expect((await still()).equals(original)).toBe(true);
  expect(errors).toEqual([]);
});

