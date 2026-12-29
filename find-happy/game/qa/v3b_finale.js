// 终章和结束画面（v3b）：
// 1. 大堂是 Spring 发来的录像：跳到「点一下，放大画面」那一步截图，读角标（应为 CAM 大堂吧 + 回放，灰点不闪，没有 LIVE / REC）。
// 2. 结束画面：接受邀请后记下结束卡出现的时刻（finalshown），等第一次闪现，在闪现里截图；再等两次，量第一次闪现距结束卡出现、距淡入完成（1.4 秒）各多久，以及之后的间隔。
// 每个尺寸各跑一遍。用法：先打开 dist/find-happy.html，再用 browser_run_code_unsafe 跑这个文件。结果留在 window.__finale；截图 .playwright-mcp/v3b-fin-<尺寸>-{lobby,flash}.jpg
async (page) => {
  const base = page.url().split('?')[0], out = [];
  const until = (fn, arg, ms = 40000) => page.waitForFunction(fn, arg, { timeout: ms, polling: 'raf' });
  for (const [w, h] of [[360, 640], [390, 844]]) {
    const vp = w + 'x' + h; await page.setViewportSize({ width: w, height: h });
    await page.goto(base + '?mute=1&at=zoom&v=' + Date.now()); await until(() => document.getElementById('stage').dataset.state === 'ready'); await page.waitForTimeout(300); await page.click('#stGo');
    await until(() => !document.getElementById('prompt').hidden); await page.waitForTimeout(1200);
    await page.screenshot({ path: `.playwright-mcp/v3b-fin-${vp}-lobby.jpg`, type: 'jpeg', quality: 86, scale: 'css' });
    const tags = await page.evaluate(() => { const f = document.getElementById('feed'), dot = f.querySelector('.rec b'), cs = getComputedStyle(dot);
      return { visible: !f.hidden && getComputedStyle(f).opacity !== '0', label: document.getElementById('feedLabel').textContent, tag: document.getElementById('feedRec').textContent, time: document.getElementById('feedTime') ? document.getElementById('feedTime').textContent : '', replay: f.dataset.replay, dotColor: cs.backgroundColor, dotAnim: cs.animationName, text: f.innerText.replace(/\s+/g, ' ').trim() }; });
    await page.goto(base + '?mute=1&at=invite&v=' + Date.now()); await until(() => document.getElementById('stage').dataset.state === 'ready'); await page.waitForTimeout(300); await page.click('#stGo');
    await until(() => !document.getElementById('invite').hidden); await page.waitForTimeout(1200); await page.click('#ivYes');
    await until(() => window.__fh.tl.some(x => x[1] === 'flash') && window.__fh.stage.happy.visible, null, 20000);
    await page.screenshot({ path: `.playwright-mcp/v3b-fin-${vp}-flash.jpg`, type: 'jpeg', quality: 86, scale: 'css' });
    const shotAt = await page.evaluate(() => performance.now());
    await until(() => window.__fh.tl.filter(x => x[1] === 'flash').length >= 5, null, 45000);
    const t = await page.evaluate(() => { const tl = window.__fh.tl, fs = tl.find(x => x[1] === 'finalshown')[0], fl = tl.filter(x => x[1] === 'flash').map(x => x[0]); return { finalshown: fs, flashes: fl }; });
    const first = t.flashes[0] - t.finalshown;
    out.push({ vp, lobby: tags, firstFlashAfterCardShown_s: +(first / 1000).toFixed(2), firstFlashAfterFadeDone_s: +((first - 1400) / 1000).toFixed(2),
      intervals_s: t.flashes.slice(1).map((v, i) => +((v - t.flashes[i]) / 1000).toFixed(2)), screenshotAfterCardShown_s: +((shotAt - t.finalshown) / 1000).toFixed(2) });
  }
  await page.evaluate(r => { window.__finale = r; }, out);
  return out;
}
