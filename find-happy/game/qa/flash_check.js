// 结束画面（v3）：背景是空坐垫，每隔七八秒 Happy 闪现不到半秒。
// 每个尺寸：接受邀请进结束画面，先截一张空坐垫，再等一次真的闪现、在闪现里截一张；
// 再把 Happy 那一层单独渲染出来（量的时候临时显示，量完还原）得到它的轮廓，和结束卡上每行字、按钮求交，量上下空隙。
// 用法：先打开 dist/find-happy.html，再用 browser_run_code_unsafe 跑这个文件。结果留在 window.__flash；截图 .playwright-mcp/v3F-<尺寸>-{empty,flash}.jpg
async (page) => {
  const base = page.url().split('?')[0], out = [];
  const until = (fn, arg, ms = 40000) => page.waitForFunction(fn, arg, { timeout: ms });
  for (const [w, h] of [[360, 640], [390, 844], [1440, 900]]) {
    const vp = w + 'x' + h; await page.setViewportSize({ width: w, height: h });
    await page.goto(base + '?mute=1&at=invite&v=' + Date.now()); await until(() => document.getElementById('stage').dataset.state === 'ready'); await page.waitForTimeout(400); await page.click('#stGo');
    await until(() => !document.getElementById('invite').hidden); await page.waitForTimeout(1500); await page.click('#ivYes');
    await until(() => !document.getElementById('final').hidden); await page.waitForTimeout(2600);
    await page.screenshot({ path: `.playwright-mcp/v3F-${vp}-empty.jpg`, type: 'jpeg', quality: 86, scale: 'css' });
    const emptyVisible = await page.evaluate(() => window.__fh.stage.happy.visible);
    const t0 = await page.evaluate(() => performance.now());
    await until(t => window.__fh.tl.some(x => x[1] === 'flash' && x[0] > t) && window.__fh.stage.happy.visible, t0, 12000);
    await page.screenshot({ path: `.playwright-mcp/v3F-${vp}-flash.jpg`, type: 'jpeg', quality: 86, scale: 'css' });
    const flashes = await page.evaluate(() => window.__fh.tl.filter(x => x[1] === 'flash').map(x => x[0]));
    await page.waitForTimeout(600);
    const m = await page.evaluate(() => {
      const st = window.__fh.stage, T = st.T, r = st.renderer, [W, H] = st.size(), w = Math.round(W), h = Math.round(H);
      const rig = st.happy.rig, vis = rig.root.visible, fade = rig.common.fade.value; rig.root.visible = true; rig.common.fade.value = 1;
      const rt = new T.WebGLRenderTarget(w, h), pc = new T.Color(); r.getClearColor(pc); const pa = r.getClearAlpha();
      r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(st.happy.scene, st.happy.cam);
      const buf = new Uint8Array(w * h * 4); r.readRenderTargetPixels(rt, 0, 0, w, h, buf); r.setRenderTarget(null); r.setClearColor(pc, pa); rt.dispose(); rig.root.visible = vis; rig.common.fade.value = fade;
      const cv = document.getElementById('gl').getBoundingClientRect(), kx = w / cv.width, ky = h / cv.height, mask = new Uint8Array(w * h); let y0 = h, y1 = -1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((h - 1 - y) * w + x) * 4; if (buf[i + 3] > 100 && (buf[i] * .2126 + buf[i + 1] * .7152 + buf[i + 2] * .0722) > 40) { mask[y * w + x] = 1; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
      const top = cv.top + y0 / ky, bottom = cv.top + (y1 + 1) / ky, rows = [];
      const els = [['fnKick', '#fnKick'], ['fnTitle', '#fnTitle']]; document.querySelectorAll('#fnBody .ln').forEach((e, i) => els.push(['fnBody line ' + (i + 1), e])); els.push(['fnFoot', '#fnFoot'], ['fnAgain', '#fnAgain']);
      for (const [name, s] of els) { const e = typeof s === 'string' ? document.querySelector(s) : s, b = e.getBoundingClientRect(); let over = 0;
        for (let y = Math.max(0, Math.floor((b.top - cv.top) * ky)); y <= Math.min(h - 1, Math.ceil((b.bottom - cv.top) * ky)); y++) for (let x = Math.max(0, Math.floor((b.left - cv.left) * kx)); x <= Math.min(w - 1, Math.ceil((b.right - cv.left) * kx)); x++) over += mask[y * w + x];
        rows.push({ name, top: Math.round(b.top), bottom: Math.round(b.bottom), overlapPx: over }); }
      const upper = rows.filter(x => /fnKick|fnTitle|fnBody/.test(x.name)), lower = rows.filter(x => /fnFoot|fnAgain/.test(x.name));
      return { happyTop: Math.round(top), happyBottom: Math.round(bottom), overlaps: rows.filter(x => x.overlapPx).map(x => x.name + ' ' + x.overlapPx), gapAboveHead: Math.round(top - Math.max(...upper.map(x => x.bottom))), gapBelowHappy: Math.round(Math.min(...lower.map(x => x.top)) - bottom) };
    });
    out.push({ vp, emptyVisible, flashCount: flashes.length, firstFlashAfterFinalMs: null, ...m });
  }
  await page.evaluate(r => { window.__flash = r; }, out);
  return out;
}
