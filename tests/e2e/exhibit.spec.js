import { test as base, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('response', (r) => {
      if (r.url().startsWith('http://127.0.0.1:') && r.status() >= 400)
        errors.push(r.status() + ' ' + r.url());
    });
    await page.goto('/');
    await expect(page.locator('#plane')).toHaveAttribute('data-ready', 'true');
    await page.evaluate(() => document.fonts.ready);
    await use(page);
    expect(errors).toEqual([]);
  },
});

test('起飞全程可拖动、暂停、慢放和重播，机腹镜头跟随同一时刻',async({page},info)=>{
  await page.locator('button[data-mode=flight]').click();
  const slider=page.getByRole('slider',{name:'飞行演示时间'});
  const phase=page.locator('#flight-phase'), lens=page.locator('#field');
  await expect(phase).toHaveText('跑道滑跑');
  await slider.fill('11');
  await expect(phase).toHaveText('抬前轮');
  if(info.project.name==='桌面') await save(page,'起飞抬轮',page.locator('#stage'));
  await slider.fill('18');
  await expect(phase).toHaveText('起落架收起');
  await page.locator('[data-gear=body-l]').click();
  await expect(lens).toHaveAttribute('data-lens','gear');
  await expect(page.locator('#gear-tag')).toHaveText('左机身主架');
  await expect(slider).toHaveValue('18');
  await page.locator('[data-lens=wide]').click();
  await slider.fill('28');
  if(info.project.name==='桌面') await save(page,'爬升转入航迹',page.locator('#stage'));
  await page.clock.install();
  await page.locator('[data-flight-speed]').click();
  await page.locator('[data-flight-play]').click();
  await page.clock.fastForward(2000);
  expect(Number(await slider.inputValue())).toBeCloseTo(28.5,0);
  await page.locator('[data-flight-play]').click();
  const paused=await slider.inputValue();
  await page.clock.fastForward(2000);
  await expect(slider).toHaveValue(paused);
  await slider.fill('35.95');
  await page.locator('[data-flight-play]').click();
  await page.clock.fastForward(1500);
  await expect(slider).toHaveValue('36');
  await expect(phase).toHaveText('稳定飞行');
  await page.getByRole('button',{name:'重播',exact:true}).click();
  await page.clock.fastForward(400);
  expect(Number(await slider.inputValue())).toBeLessThan(1);
  await page.locator('button[data-mode=ortho]').click();
  await expect(slider).toBeHidden();
  await page.locator('button[data-mode=flight]').click();
  await expect(slider).toHaveValue('0');
  await expect(page.locator('[data-flight-play]')).toHaveText('播放');
});

test('起落架收放覆盖五个部件、开合两端和机械近景',async({page},info)=>{
  const originalPose=await page.locator('#plane').getAttribute('data-pose');
  await page.locator('button[data-mode=flight]').click();
  await page.locator('[data-flight-mode=gear]').click();
  const slider=page.getByRole('slider',{name:'飞行演示时间'});
  const phase=page.locator('#flight-phase');
  await expect(slider).toHaveAttribute('max','16');
  for(const id of ['nose','body-r','wing-r','body-l','wing-l']) {
    const button=page.locator('[data-gear='+id+']');
    await button.click();
    await expect(page.locator('#gear-tag')).toHaveText(await button.innerText());
    await expect(button).toHaveAttribute('aria-pressed','true');
  }
  if(info.project.name==='桌面') await save(page,'起落架放下',page.locator('#stage'));
  await slider.fill('4');
  await expect(phase).toHaveText('收起起落架');
  await save(page,info.project.name==='桌面'?'起落架半收':'手机起落架半收',page.locator('#stage'));
  await slider.fill('8');
  await expect(phase).toHaveText('收入轮舱');
  if(info.project.name==='桌面') await save(page,'起落架收起',page.locator('#stage'));
  await slider.fill('12');
  await expect(phase).toHaveText('放下起落架');
  await slider.fill('16');
  await expect(phase).toHaveText('完全放下');
  await page.locator('[data-flight-reset]').click();
  await expect(slider).toHaveValue('0');
  await page.locator('button[data-mode=exterior]').click();
  await expect(page.locator('#gear-tag')).toBeHidden();
  await expect(page.locator('#field')).toHaveAttribute('data-view','exterior');
  await expect(page.locator('#plane')).toHaveAttribute('data-zoom','1.000');
  await expect(page.locator('#plane')).toHaveAttribute('data-pose',originalPose);
});
async function save(page, name, locator = null) {
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  const directory = resolve('docs/验收截图/VC25B');
  await mkdir(directory, { recursive: true });
  const path = resolve(directory, name + '.png');
  if (locator) await locator.screenshot({ path });
  else await page.screenshot({ path, fullPage: true });
}
test('整机加载，拖动与触摸旋转、缩放、键盘与复位', async ({ page }, info) => {
  const mobile = info.project.name === '手机',
    plane = page.locator('#plane');
  const pose = await plane.getAttribute('data-pose');
  const dims = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(dims[0]).toBeLessThanOrEqual(dims[1]);
  await save(page, mobile ? '手机整机' : '桌面整机');
  if (!mobile) await save(page, '外观优化后', page.locator('#field'));
  const rect = await plane.boundingBox(),
    x = rect.x + rect.width * 0.46,
    y = rect.y + rect.height * 0.55;
  if (mobile) {
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    await touch('touchStart', [{ x, y }]);
    await touch('touchMove', [{ x: x + 45, y: y - 18 }]);
    await touch('touchEnd', []);
    await expect(plane).not.toHaveAttribute('data-pose', pose);
    const z = await plane.getAttribute('data-zoom');
    await touch('touchStart', [
      { x: x - 35, y, id: 1 },
      { x: x + 35, y, id: 2 },
    ]);
    await touch('touchMove', [
      { x: x - 59, y, id: 1 },
      { x: x + 59, y, id: 2 },
    ]);
    await touch('touchEnd', []);
    await expect(plane).not.toHaveAttribute('data-zoom', z);
    await cdp.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 81, y - 42, { steps: 4 });
    await page.mouse.up();
    await expect(plane).not.toHaveAttribute('data-pose', pose);
    await page.mouse.wheel(0, -175);
    await expect(plane).not.toHaveAttribute('data-zoom', '1.000');
  }
  await page.locator('[data-action=reset]').click();
  await expect(plane).toHaveAttribute('data-pose', pose);
  await plane.focus();
  await page.keyboard.press('ArrowRight');
  await expect(plane).not.toHaveAttribute('data-pose', pose);
  await page.keyboard.press('=');
  await expect(plane).not.toHaveAttribute('data-zoom', '1.000');
  await page.keyboard.press('r');
  await expect(plane).toHaveAttribute('data-zoom', '1.000');
  await expect(plane).toHaveAttribute('data-pose', pose);
  await page.getByRole('button', { name: '展开视窗' }).click();
  await expect(page.getByRole('button', { name: '收起视窗' })).toBeVisible();
  await page.getByRole('button', { name: '收起视窗' }).click();
  await expect(page.getByRole('button', { name: '展开视窗' })).toBeVisible();
});
test('三个正交视角能切换、叠加图纸并返回整机', async ({ page }, info) => {
  await page.locator('[data-mode=ortho]').click();
  const poses = new Set();
  for (const [key, name] of [
    ['side', '侧视'],
    ['top', '俯视'],
    ['front', '正视'],
  ]) {
    await page
      .locator('button[data-view=' + key + ']')
      .last()
      .click();
    await expect(page.locator('#field')).toHaveAttribute('data-view', key);
    await expect(page.locator('#field')).toHaveAttribute('data-overlay', 'true');
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    poses.add(await page.locator('#plane').getAttribute('data-pose'));
    if (info.project.name === '桌面') await save(page, name + '叠图', page.locator('#viewport'));
    await page.getByRole('button', { name: '隐藏图纸轮廓' }).click();
    await expect(page.locator('#field')).toHaveAttribute('data-overlay', 'false');
    await page.getByRole('button', { name: '显示图纸轮廓' }).click();
  }
  expect(poses.size).toBe(3);
  await page.locator('button[data-mode=exterior]').click();
  await expect(page.getByRole('heading', { name: '机体档案' })).toBeVisible();
});
test('主甲板和上层甲板的侧剖、舱内标记与家具近景', async ({ page }, info) => {
  await page.locator('[data-mode=cabin]').click();
  await expect(page.locator('.pin')).toHaveCount(4);
  if (info.project.name === '桌面') await save(page, '主甲板侧剖', page.locator('#stage'));
  for (const id of ['lounge', 'work', 'guest', 'service']) {
    await page.locator('.pin[data-zone=' + id + ']').click();
    await expect(page.locator('#field')).toHaveAttribute('data-zone', id);
    await expect(page.locator('.evidence')).toHaveText(id === 'lounge' ? '照片参考' : '功能示意');
    if (id === 'lounge')
      await save(
        page,
        info.project.name === '桌面' ? '会谈区近景' : '手机会谈区',
        page.locator('#stage'),
      );
    await page.getByRole('button', { name: '返回整层侧剖' }).click();
    await expect(page.locator('.pin')).toHaveCount(4);
  }
  await page.getByRole('button', { name: '上层甲板', exact: true }).click();
  await expect(page.locator('.pin')).toHaveCount(1);
  if (info.project.name === '桌面') await save(page, '上层甲板侧剖', page.locator('#stage'));
  await page.locator('.pin').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#field')).toHaveAttribute('data-zone', 'upper');
  await expect(page.locator('.evidence')).toHaveText('功能示意');
});
test('三个任务展项可播放、暂停和重置，切换展项会归零', async ({ page }, info) => {
  await page.locator('[data-mode=mission]').click();
  await expect(page.locator('#concept')).toBeVisible();
  for (const topic of ['comms', 'continuity', 'protection']) {
    await page.locator('[data-topic=' + topic + ']').click();
    await expect(page.locator('progress')).toHaveJSProperty('value', 0);
    await page.locator('#play').click();
    await expect.poll(() => page.locator('progress').evaluate((e) => e.value)).toBeGreaterThan(220);
    await page.getByRole('button', { name: '暂停' }).click();
    const value = await page.locator('progress').evaluate((e) => e.value);
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    expect(await page.locator('progress').evaluate((e) => e.value)).toBe(value);
    await page.locator('#play').click();
    await expect.poll(() => page.locator('progress').evaluate((e) => e.value)).toBeGreaterThan(value);
    if (topic === 'comms' && info.project.name === '桌面')
      await save(page, '安全通信概念动画', page.locator('#stage'));
    await page.locator('#restart').click();
    await expect(page.locator('progress')).toHaveJSProperty('value', 0);
    await expect(page.locator('#play')).toHaveText('播放');
  }
});
test('动画到达终点可重播，播放中切换展项会停止并归零', async ({ page }) => {
  await page.locator('[data-mode=mission]').click();
  await page.clock.install();
  await page.locator('#play').click();
  await page.clock.fastForward(13000);
  await expect(page.locator('progress')).toHaveJSProperty('value', 12000);
  await expect(page.locator('#play')).toHaveText('重播');
  await page.locator('#play').click();
  await page.clock.fastForward(1200);
  expect(await page.locator('progress').evaluate((e) => e.value)).toBeLessThan(2000);
  await page.locator('[data-topic=continuity]').click();
  await expect(page.locator('#play')).toHaveText('播放');
  await expect(page.locator('progress')).toHaveJSProperty('value', 0);
});
test('资料索引可用键盘打开关闭，原始来源可在新页打开', async ({ page }) => {
  const open = page.locator('nav [data-dialog]');
  await open.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('dialog')).toBeVisible();
  const links = await page
    .locator('.source-row')
    .evaluateAll((a) => a.map((e) => ({ url: e.href, target: e.target })));
  expect(links.length).toBe(13);
  expect(links.every((d) => d.url.startsWith('https://') && d.target === '_blank')).toBe(true);
  expect(links.map((o) => o.url)).toEqual(
    expect.arrayContaining([
      expect.stringContaining('#page=16'),
      expect.stringContaining('#page=22'),
      expect.stringContaining('/video/1013476/'),
    ]),
  );
  // 独立检查新标签页的导航目标。离线回归只模拟第三方响应。
  await page
    .context()
    .route(links[0].url.split('#')[0], (r) =>
      r.fulfill({ status: 200, contentType: 'text/html', body: '<title>波音图纸</title>' }),
    );
  const popupEvent = page.waitForEvent('popup');
  await page.locator('.source-row').first().click();
  const popup = await popupEvent;
  await expect(popup).toHaveURL(links[0].url);
  await popup.close();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).not.toBeVisible();
  await expect(open).toBeFocused();
});

test('拆解滑块、目录、标注与模型点选联动，旋转后引线跟随', async ({ page }, info) => {
  const mobile = info.project.name === '手机';
  await page.locator('button[data-mode=parts]').click();
  const slider = page.getByRole('slider', {name: '拆解程度'});
  const pin = page.locator('.part-pin[data-part=engine-2]');
  const list = page.locator('.part-list [data-part=engine-2]');
  const dot = page.locator('.part-leaders g[data-part=engine-2] circle');
  const point = () => dot.evaluate(e => {
    const box = e.ownerSVGElement.getBoundingClientRect();
    return {x: box.left + Number(e.getAttribute('cx')), y: box.top + Number(e.getAttribute('cy'))};
  });
  await expect(slider).toHaveValue('0');
  await expect(page.locator('.part-pin:visible')).toHaveCount(10);
  await expect(page.locator('.part-list button')).toHaveCount(10);
  const original = await dot.getAttribute('cy');
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#spread-value')).toHaveText('1%');
  await page.getByRole('button', {name: '全部展开'}).click();
  await expect(slider).toHaveValue('100');
  await expect(dot).not.toHaveAttribute('cy', original);
  const engine = await point();
  if (mobile) await page.touchscreen.tap(engine.x, engine.y);
  else await page.mouse.click(engine.x, engine.y);
  await expect(list).toHaveAttribute('aria-pressed', 'true');
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#part-detail h3')).toHaveText('2 号发动机');
  await expect(page.locator('#part-detail dd').first()).toContainText('左翼内侧');
  if (mobile) await expect(page.locator('.part-pin:visible span:visible')).toHaveCount(1);
  await save(page, mobile ? '手机部件拆解' : '部件拆解', page.locator('#stage'));
  const fin = page.locator('.part-pin[data-part=fin]');
  if (mobile) await fin.tap();
  else { await fin.focus(); await page.keyboard.press('Enter'); }
  await expect(page.locator('#part-detail h3')).toHaveText('垂直尾翼');
  const cx = await dot.getAttribute('cx');
  await page.locator('#plane').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(dot).not.toHaveAttribute('cx', cx);
  await page.keyboard.press('r');
  await expect(dot).toHaveAttribute('cx', cx);
  if (!mobile) {
    await page.mouse.move(engine.x, engine.y);
    await page.mouse.down();
    await page.mouse.move(engine.x + 36, engine.y + 7, {steps: 4});
    await page.mouse.up();
    await expect(page.locator('#part-detail h3')).toHaveText('垂直尾翼');
  }
  await page.locator('.part-list [data-part=wing-left]').click();
  await expect(page.locator('.part-pin[data-part=wing-left]')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', {name: '全部合拢'}).click();
  await expect(slider).toHaveValue('0');
  await page.locator('button[data-mode=cabin]').click();
  await expect(page.locator('.pin')).toHaveCount(4);
  await expect(slider).toBeHidden();
  await page.locator('button[data-mode=parts]').click();
  await expect(slider).toHaveValue('0');
  await expect(page.locator('.part-list [aria-pressed=true]')).toHaveCount(0);
});

test('拆解保留视角，展开视窗可读说明，并遵循减少动态效果设置', async ({ page }) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.locator('button[data-mode=parts]').click();
  const plane = page.locator('#plane');
  await plane.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('=');
  await expect(plane).not.toHaveAttribute('data-zoom', '1.000');
  const pose = await plane.getAttribute('data-pose');
  const zoom = await plane.getAttribute('data-zoom');
  const immediate = await page.locator('#spread-toggle').evaluate(button => {
    button.click();
    return document.querySelector('#spread').valueAsNumber;
  });
  expect(immediate).toBe(100);
  await page.locator('.part-list [data-part=body]').click();
  await expect(plane).toHaveAttribute('data-pose', pose);
  await expect(plane).toHaveAttribute('data-zoom', zoom);
  await page.getByRole('button', { name: '展开视窗' }).click();
  await expect(page.locator('#viewport #part-detail h3')).toHaveText('机身');
  await page.locator('.part-pin[data-part=fin]').click();
  await expect(page.locator('#viewport #part-detail h3')).toHaveText('垂直尾翼');
  await page.getByRole('button', { name: '收起视窗' }).click();
  await expect(page.locator('#panel #part-detail h3')).toHaveText('垂直尾翼');
});
