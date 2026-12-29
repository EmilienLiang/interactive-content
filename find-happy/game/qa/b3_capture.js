// 验收截图（b3）：360×640 和 390×844 两种尺寸下，各截载入画面、开始页、o01 和 a09 字幕、第一章题卡、两道谜题的提示、
// 坐垫的顶部提示、一张特写便签、邀请卡、线索簿。截图存 .playwright-mcp/b3-<尺寸>-<名字>.jpg；顺手量一下载入和题卡时监控叠字、顶栏是不是真的看不见。
// 载入画面要在 CPU 降速下才截得到，另行截（01、02 两张），这里只截开始页往后。每次打开都带 v= 参数，免得浏览器拿缓存里的旧版本。
// 用法：先打开 dist/find-happy.html（任意参数），再用 browser_run_code_unsafe 跑这个文件。结果留在 window.__b3。
async (page) => {
  const base = page.url().split('?')[0], shots = [], notes = [];
  const shot = async (vp, name) => { const f = `.playwright-mcp/b3-${vp}-${name}.jpg`; await page.screenshot({ path: f, type: 'jpeg', quality: 82, scale: 'css' }); shots.push(f); };
  const until = (fn, arg, ms = 40000) => page.waitForFunction(fn, arg, { timeout: ms });
  const ready = () => until(() => document.getElementById('stage').dataset.state === 'ready');
  const V = '&v=' + Date.now();
  const go = async q => { await page.goto(base + '?mute=1' + V + q); await ready(); await page.waitForTimeout(700); await page.click('#stGo'); };
  // 叠字和顶栏此刻的实际不透明度（含祖先）
  const chrome = () => page.evaluate(() => {
    const op = el => { let o = 1; for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return 0; o *= +cs.opacity; } return Math.round(o * 100) / 100; };
    return { feed: op(document.getElementById('feed')), hud: op(document.getElementById('hud')), veil: document.getElementById('stage').dataset.veil, state: document.getElementById('stage').dataset.state };
  });
  const subIs = prefix => until(p => { const s = document.getElementById('subText'); return s.classList.contains('on') && (s.dataset.wt || '').indexOf(p) === 0; }, prefix);
  for (const [w, h] of [[360, 640], [390, 844]]) {
    const vp = w + 'x' + h; await page.setViewportSize({ width: w, height: h });
    // 开始页（暗下去的监控画面是有意保留的）
    await page.goto(base + '?mute=1' + V); await ready();
    await page.waitForTimeout(2600); await shot(vp, '03-start'); notes.push([vp, 'start page', await chrome()]);
    // o01：接电话
    await page.click('#stGo'); await until(() => !document.getElementById('call').hidden); await page.waitForTimeout(900);
    const k = await page.locator('#callKnob').boundingBox(), tr = await page.locator('#callTrack').boundingBox();
    await page.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await page.mouse.down(); for (let i = 1; i <= 10; i++) { await page.mouse.move(k.x + k.width / 2 + (tr.width - k.width) * i / 10, k.y + k.height / 2); await page.waitForTimeout(25); } await page.mouse.up();
    await subIs('金大牙叔叔'); await page.waitForTimeout(500); await shot(vp, '04-o01');
    // 第一章题卡（从序章 NO SIGNAL 的监控画面接过来，叠字和顶栏应当看不见）
    await go('&at=ch1'); await until(() => !document.getElementById('card').hidden); await page.waitForTimeout(900); await shot(vp, '05-ch1-card'); notes.push([vp, 'ch1 card', await chrome()]);
    // a09：证词
    await go('&at=testimony'); await subIs('屋里是黑'); await page.waitForTimeout(500); await shot(vp, '06a-a08-chef');
    await subIs('20:55'); await page.waitForTimeout(500); await shot(vp, '06-a09');
    // 谜题一：两张错卡、答对（谜题紧接在 a09 后面）
    await until(() => !document.getElementById('puzzle').hidden); await page.waitForTimeout(800);
    const cards = page.locator('#pzBody .pz-card');
    await cards.nth(0).click(); await page.waitForTimeout(700); await shot(vp, '07-pz1-wrong-spring');
    await cards.nth(2).click(); await page.waitForTimeout(700); await shot(vp, '08-pz1-wrong-mo');
    await cards.nth(1).click(); await page.waitForTimeout(600); await shot(vp, '09-pz1-ok');
    // 调酒师通话卡 b01（第二章开头）
    await go('&at=ch2'); await subIs('金大牙叔叔，廊吧'); await page.waitForTimeout(500); await shot(vp, '06b-b01-bartender');
    // 谜题二：卡片顺序 c,a,d,b；答案 a,b,c,d
    await go('&at=puzzle2'); await until(() => !document.getElementById('puzzle').hidden); await page.waitForTimeout(800);
    const idx = { c: 0, a: 1, d: 2, b: 3 }, c2 = page.locator('#pzBody .pz-card');
    for (const id of ['d', 'c', 'b', 'a']) { await c2.nth(idx[id]).click(); await page.waitForTimeout(120); } await page.waitForTimeout(600); await shot(vp, '10-pz2-hint1'); await page.waitForTimeout(900);
    for (const id of ['b', 'a', 'c', 'd']) { await c2.nth(idx[id]).click(); await page.waitForTimeout(120); } await page.waitForTimeout(600); await shot(vp, '11-pz2-hint2'); await page.waitForTimeout(900);
    for (const id of ['a', 'b', 'c', 'd']) { await c2.nth(idx[id]).click(); await page.waitForTimeout(150); } await page.waitForTimeout(600); await shot(vp, '12-pz2-ok');
    // 坐垫：顶部提示，再点开特写便签
    await go('&at=cushion'); await until(() => !document.getElementById('toast').hidden && document.querySelectorAll('#hotspots .hs').length > 0 && document.getElementById('start').hidden); await page.waitForTimeout(300); await shot(vp, '13-cushion-hint');
    await page.locator('#hotspots .hs').first().click(); await until(() => !document.getElementById('closeup').hidden && (document.getElementById('cuText').dataset.wt || '').length > 0); await page.waitForTimeout(1300); await shot(vp, '14-closeup-f06');
    // 邀请卡、线索簿
    await go('&at=invite'); await until(() => !document.getElementById('invite').hidden); await page.waitForTimeout(1100); await shot(vp, '15-invite');
    await page.click('#ivYes'); await until(() => !document.getElementById('final').hidden); await page.waitForTimeout(2600); await shot(vp, '15b-final');
    await page.evaluate(() => document.getElementById('btnClues').click()); await page.waitForTimeout(1000); await shot(vp, '16-notebook');   // 结尾浮层盖住了顶栏按钮（之前就是这样），这里直接触发
  }
  await page.evaluate(r => { window.__b3 = r; }, { shots, notes });
  return { shots: shots.length, notes };
}
