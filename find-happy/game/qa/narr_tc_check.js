// 旁白底板和监控时间码：序章回放里 n01、n02 在屏时，时间码要么不碰底板，要么已经淡掉。截图 .playwright-mcp/v3N-<尺寸>-<id>.jpg
async (page) => {
  const base = page.url().split('?')[0], out = [];
  for (const [w, h] of [[360, 640], [390, 844], [1440, 900]]) {
    const vp = w + 'x' + h; await page.setViewportSize({ width: w, height: h });
    await page.goto(base + '?mute=1&at=replay&v=' + Date.now()); await page.waitForFunction(() => document.getElementById('stage').dataset.state === 'ready', null, { timeout: 30000 }); await page.waitForTimeout(400); await page.click('#stGo');
    await page.waitForFunction(() => !document.getElementById('prompt').hidden, null, { timeout: 20000 }); await page.waitForTimeout(400);
    const sb = await page.locator('#stage').boundingBox(); await page.mouse.click(sb.x + sb.width / 2, sb.y + sb.height * .4);
    for (const id of ['n01', 'n02']) {
      if (id === 'n02') { await page.waitForFunction(() => !document.getElementById('prompt').hidden, null, { timeout: 20000 }); await page.waitForTimeout(300); await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height * .4); await page.mouse.down(); await page.waitForTimeout(1100); await page.mouse.up(); }
      await page.waitForFunction(q => { const t = document.getElementById('subText'); return t.classList.contains('on') && document.getElementById('stage').dataset.subkind === 'narr' && (t.dataset.wt || '').indexOf(q) === 0; }, id === 'n01' ? '20:44' : '你把声音', { timeout: 20000 });
      await page.waitForTimeout(700);
      const m = await page.evaluate(() => { const p = document.getElementById('subText').getBoundingClientRect(), tc = document.getElementById('feedTime'), t = tc.getBoundingClientRect(), op = +getComputedStyle(tc).opacity;
        const hit = p.left < t.right && t.left < p.right && p.top < t.bottom + 2 && t.top < p.bottom; return { overlap: hit, tcOpacity: op, ok: !hit || op < .05, panelTop: Math.round(p.top), tcBottom: Math.round(t.bottom) }; });
      await page.screenshot({ path: `.playwright-mcp/v3N-${vp}-${id}.jpg`, type: 'jpeg', quality: 84, scale: 'css' }); out.push({ vp, id, ...m });
    }
  }
  return out;
}
