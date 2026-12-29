// v3e：左上角地点名（四个场景，390x844 和 360x640）和邀请卡（去掉抬头后，首次出现和点「再想想」后再出现，三种尺寸）截图，并量邀请卡的上下留白。
// 截图存到 .playwright-mcp/v3e-*.jpg，结果留在 window.__v3e
async (page) => {
  const base = page.url().split('?')[0], out = { labels: [], invite: [] };
  const open = async (at, w, h) => { await page.setViewportSize({ width: w, height: h }); await page.goto(base + '?mute=1&at=' + at + '&v=' + Date.now()); await page.waitForFunction(() => document.getElementById('stage').dataset.state === 'ready', null, { timeout: 40000 }); await page.waitForTimeout(300); await page.click('#stGo'); };
  for (const [w, h] of [[390, 844], [360, 640]]) {
    for (const [name, at] of [['prologue', 'replay'], ['room', 'torch'], ['bar', 'bar'], ['lobby', 'zoom']]) {
      await open(at, w, h); await page.waitForFunction(() => { const e = document.getElementById('chapter'); return e && e.textContent && !document.getElementById('hud').hidden; }, null, { timeout: 20000 }); await page.waitForTimeout(1800);
      const r = await page.evaluate(() => { const e = document.getElementById('chapter'), b = e.getBoundingClientRect(), cs = getComputedStyle(e), rg = document.createRange(); rg.selectNodeContents(e); const tb = rg.getBoundingClientRect();
        return { text: e.textContent, x: Math.round(b.left), textX: Math.round(tb.left), textW: Math.round(tb.width), y: Math.round(b.top), h: Math.round(b.height), ls: cs.letterSpacing, fs: cs.fontSize, ws: cs.whiteSpace }; });
      r.vp = w + 'x' + h; r.scene = name; out.labels.push(r);
      await page.screenshot({ path: '.playwright-mcp/v3e-label-' + name + '-' + w + '.jpg', type: 'jpeg', quality: 88, clip: { x: 0, y: 0, width: w, height: Math.min(150, h) } });
    }
  }
  const measure = () => page.evaluate(() => { const t = document.querySelector('#invite .ticket'), tb = t.getBoundingClientRect(), kids = [...t.children].filter(e => getComputedStyle(e).display !== 'none'), f = kids[0].getBoundingClientRect(), l = kids[kids.length - 1].getBoundingClientRect();
    return { top: Math.round(tb.top), bottom: Math.round(tb.bottom), height: Math.round(tb.height), padTop: Math.round(f.top - tb.top), padBottom: Math.round(tb.bottom - l.bottom), first: kids[0].id || kids[0].className, kick: document.getElementById('ivKick').textContent, kickShown: getComputedStyle(document.getElementById('ivKick')).display !== 'none', vpH: innerHeight, centerOff: Math.round((tb.top + tb.bottom) / 2 - innerHeight / 2), no: document.getElementById('ivNo').textContent }; });
  for (const [w, h] of [[390, 844], [360, 640], [1440, 900]]) {
    await open('invite', w, h); await page.waitForFunction(() => !document.getElementById('invite').hidden, null, { timeout: 30000 }); await page.waitForTimeout(1300);
    const a = await measure(); a.vp = w + 'x' + h; a.state = 'first'; out.invite.push(a);
    await page.screenshot({ path: '.playwright-mcp/v3e-invite-' + w + '-1.jpg', type: 'jpeg', quality: 86 });
    await page.click('#ivNo'); await page.waitForFunction(() => document.getElementById('invite').hidden, null, { timeout: 10000 });
    for (let i = 0; i < 80; i++) { const vis = await page.evaluate(() => !document.getElementById('invite').hidden); if (vis) break; await page.mouse.click(w / 2, h * .6); await page.waitForTimeout(400); }
    await page.waitForTimeout(1300);
    const b = await measure(); b.vp = w + 'x' + h; b.state = 'reopened'; out.invite.push(b);
    await page.screenshot({ path: '.playwright-mcp/v3e-invite-' + w + '-2.jpg', type: 'jpeg', quality: 86 });
  }
  await page.evaluate(o => { window.__v3e = o; }, out);
  return out;
}
