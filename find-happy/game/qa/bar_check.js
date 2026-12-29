// 第二章廊吧（v3b）：牛排粒挪到了地上，盘子在画面很低的位置。每个尺寸进入「点一点发亮的地方」那一步，
// 等镜头停稳后量两个热点（圆点和下面的字）在屏幕上的位置，看是否完整在舞台里，
// 是否压到顶部提示条、右上角按钮、字幕区（临时放一段两行旁白量出来，量完清空）、底部按钮区和底部安全区。
// 用法：先打开 dist/find-happy.html，再用 browser_run_code_unsafe 跑这个文件。结果留在 window.__bar；截图 .playwright-mcp/v3b-bar-<尺寸>.jpg
async (page) => {
  const base = page.url().split('?')[0], out = [];
  const until = (fn, arg, ms = 40000) => page.waitForFunction(fn, arg, { timeout: ms });
  for (const [w, h] of [[360, 640], [390, 844], [430, 932], [1440, 900]]) {
    const vp = w + 'x' + h; await page.setViewportSize({ width: w, height: h });
    await page.goto(base + '?mute=1&at=bar&v=' + Date.now()); await until(() => document.getElementById('stage').dataset.state === 'ready'); await page.waitForTimeout(400); await page.click('#stGo');
    await until(() => window.__fh && window.__fh.state.mode === 'explore' && document.querySelectorAll('#hotspots .hs.on').length === 2);
    await until(() => { const v = window.__fh.stage.view; return Math.abs(v.zoom - v.zoomT) < .002 && Math.abs(v.focus[0] - v.focusT[0]) < .002 && Math.abs(v.focus[1] - v.focusT[1]) < .002; }); await page.waitForTimeout(300);
    await page.screenshot({ path: `.playwright-mcp/v3b-bar-${vp}.jpg`, type: 'jpeg', quality: 86, scale: 'css' });
    const r = await page.evaluate(() => {
      const R = el => { const b = el.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) }; };
      const st = R(document.getElementById('stage')), vis = el => el && !el.hidden && getComputedStyle(el).display !== 'none' && el.getClientRects().length;
      const inter = (a, b) => !(a.r <= b.x || b.r <= a.x || a.b <= b.y || b.b <= a.y);
      const blockers = {};
      const toast = document.getElementById('toast'); if (vis(toast)) blockers.hint = R(toast);
      document.querySelectorAll('#hud button').forEach((b, i) => { if (vis(b)) blockers['hudBtn' + i] = R(b); });
      // 字幕区：临时放一段两行旁白，量完还原
      const sp = document.getElementById('subText'), subs = document.getElementById('subs'), stg = document.getElementById('stage');
      const old = [sp.textContent, sp.className, stg.dataset.sub, stg.dataset.subkind];
      sp.textContent = '地上这碟熟成牛排粒是调酒师特意放给它的，盘子里的肉一口都没少。'; sp.className = 'on'; stg.dataset.sub = '1'; stg.dataset.subkind = 'narr'; subs.dataset.kind = 'narr';
      blockers.subtitle = R(sp);
      sp.textContent = old[0]; sp.className = old[1]; stg.dataset.sub = old[2]; stg.dataset.subkind = old[3]; delete subs.dataset.kind;
      // 底部按钮区（继续之类的提示）和底部安全区
      const pr = document.getElementById('prompt'), wasHidden = pr.hidden; pr.hidden = false; document.getElementById('promptText').textContent = '继续'; blockers.bottomPrompt = R(pr); pr.hidden = wasHidden;
      const sab = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sab')) || 0;
      const spots = [...document.querySelectorAll('#hotspots .hs')].map(el => {
        const ring = R(el.querySelector('i')), lab = el.querySelector('span'), lr = lab ? R(lab) : null, box = R(el);
        const parts = { dot: ring, label: lr, touch: box };
        const hits = [];
        for (const [pn, pr2] of Object.entries(parts)) { if (!pr2) continue; for (const [bn, br] of Object.entries(blockers)) if (inter(pr2, br)) hits.push(pn + '×' + bn); }
        const inside = ['dot', 'label'].every(k => !parts[k] || (parts[k].x >= st.x && parts[k].r <= st.r && parts[k].y >= st.y && parts[k].b <= st.b - sab));
        return { label: el.getAttribute('aria-label'), dot: ring, label_rect: lr, touch: box, dotCentre_frac: [+(((ring.x + ring.r) / 2 - st.x) / (st.r - st.x)).toFixed(3), +(((ring.y + ring.b) / 2 - st.y) / (st.b - st.y)).toFixed(3)], inside, gapToStageBottom: st.b - Math.max(box.b, lr ? lr.b : 0), hits };
      });
      const v = window.__fh.stage.view; return { stage: st, blockers, spots, cam: { zoom: +v.zoom.toFixed(3), focus: v.focus.map(x => +x.toFixed(3)) } };
    });
    r.vp = vp;
    // 先看牛排粒的特写，关掉以后镜头应回到原来的取景，监控屏仍在屏幕里
    await page.locator('#hotspots .hs').first().click(); await until(() => document.getElementById('closeup').classList.contains('done')); await page.waitForTimeout(300);
    if (vp === '360x640' || vp === '390x844') await page.screenshot({ path: `.playwright-mcp/v3b-bar-${vp}-p5.jpg`, type: 'jpeg', quality: 86, scale: 'css' });
    await page.click('#closeup'); await until(() => window.__fh.state.mode === 'explore');
    await until(() => { const v = window.__fh.stage.view; return Math.abs(v.zoom - v.zoomT) < .002 && Math.abs(v.focus[0] - v.focusT[0]) < .002 && Math.abs(v.focus[1] - v.focusT[1]) < .002; }); await page.waitForTimeout(300);
    r.after = await page.evaluate(() => { const st = document.getElementById('stage').getBoundingClientRect(); return [...document.querySelectorAll('#hotspots .hs')].map(el => { const b = el.querySelector('i').getBoundingClientRect(), l = el.querySelector('span').getBoundingClientRect(); return { l: el.getAttribute('aria-label'), c: [+(((b.left + b.right) / 2 - st.left) / st.width).toFixed(3), +(((b.top + b.bottom) / 2 - st.top) / st.height).toFixed(3)], inside: l.left >= st.left && l.right <= st.right && b.top >= st.top && l.bottom <= st.bottom }; }); });
    if (vp === '360x640' || vp === '390x844') {
      await page.locator('#hotspots .hs').nth(1).click(); await until(() => document.getElementById('closeup').classList.contains('done')); await page.waitForTimeout(300);
      await page.screenshot({ path: `.playwright-mcp/v3b-bar-${vp}-p6.jpg`, type: 'jpeg', quality: 86, scale: 'css' });
    }
    out.push(r);
  }
  await page.evaluate(o => { window.__bar = o; }, out);
  return out.map(o => ({ vp: o.vp, spots: o.spots.map(s => ({ l: s.label, c: s.dotCentre_frac, inside: s.inside, gapBottom: s.gapToStageBottom, hits: s.hits })), after: o.after, cam: o.cam, sub: o.blockers.subtitle, prompt: o.blockers.bottomPrompt, hint: o.blockers.hint }));
}
