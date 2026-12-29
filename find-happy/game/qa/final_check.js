// 结尾画面和大堂吧画面的「字压狗」检查（F12）。
// 狗的轮廓：把 Happy 那一层单独渲染到离屏缓冲，读回像素（只要亮的毛，不要半透明的影子），隔 0.3 秒取一次、取 8 次叠在一起，呼吸和摆头都算进去；
// 再和页面上每个文字、按钮的矩形求交，并量上面一组字的下沿到狗头顶、下面一组的上沿到狗和坐垫的距离。
// 坐垫：底图 s4 上坐垫连接地影子的下沿在画面高度约 85.5%（无字截图里量的），这里按 86% 算。
// 对比度：把结尾卡的字隐去（暗层保留）截一张图，取每行字矩形里的背景像素，按 WCAG 公式算字色（连同它的透明度）和背景的对比度；
// worst 用背景里亮度排 95% 的那个像素，median 用中位数。
// 用法：先打开 dist/find-happy.html，再用 browser_run_code_unsafe 跑这个文件。结果留在 window.__final；截图 game/qa/b4-final-<尺寸>.jpg。
async (page) => {
  const base = page.url().split('?')[0], V = '&v=' + Date.now(), out = [];
  const VPS = [[360, 640], [390, 844], [430, 932], [1440, 900]];
  const FN = ['#fnKick', '#fnTitle', '#fnBody .ln', '#fnFoot', '#fnAgain'];
  const until = (fn, arg, ms = 40000) => page.waitForFunction(fn, arg, { timeout: ms });
  const go = async q => { await page.goto(base + '?mute=1' + V + q); await until(() => document.getElementById('stage').dataset.state === 'ready'); await page.waitForTimeout(500); await page.click('#stGo'); };
  const MASK = reset => {
    const st = window.__fh.stage, T = st.T, r = st.renderer, [W, H] = st.size(), w = Math.round(W), h = Math.round(H);
    const rt = new T.WebGLRenderTarget(w, h); const prevC = new T.Color(); r.getClearColor(prevC); const prevA = r.getClearAlpha();
    r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(st.happy.scene, st.happy.cam);
    const buf = new Uint8Array(w * h * 4); r.readRenderTargetPixels(rt, 0, 0, w, h, buf); r.setRenderTarget(null); r.setClearColor(prevC, prevA); rt.dispose();
    if (reset || !window.__mask || window.__mask.w !== w || window.__mask.h !== h) window.__mask = { w, h, m: new Uint8Array(w * h), k: 0 };
    const M = window.__mask, m = M.m; M.k++;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((h - 1 - y) * w + x) * 4;
      if (buf[i + 3] > 100 && (buf[i] * .2126 + buf[i + 1] * .7152 + buf[i + 2] * .0722) > 40) m[y * w + x] = 1;
    }
    let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const cv = document.getElementById('gl').getBoundingClientRect(), sx = cv.width / w, sy = cv.height / h, face = st.happyPoint(st.happy.rig.face);
    return { n, frames: M.k, box: n ? [cv.left + x0 * sx, cv.top + y0 * sy, cv.left + (x1 + 1) * sx, cv.top + (y1 + 1) * sy] : null, face: [cv.left + face[0] * sx, cv.top + face[1] * sy], faceR: st.happy.screen[2] * 330 * sx, stage: [cv.left, cv.top, cv.right, cv.bottom] };
  };
  const sample = async (n, gap) => { let mk = await page.evaluate(MASK, true); for (let i = 1; i < n; i++) { await page.waitForTimeout(gap); mk = await page.evaluate(MASK, false); } return mk; };
  const HITS = sels => {
    const { w, h, m } = window.__mask, cv = document.getElementById('gl').getBoundingClientRect(), kx = w / cv.width, ky = h / cv.height, res = [];
    const st = window.__fh.stage, f = st.happyPoint(st.happy.rig.face), fx = cv.left + f[0] / kx, fy = cv.top + f[1] / ky, fr = st.happy.screen[2] * 330 / kx;
    for (const s of sels) for (const e of document.querySelectorAll(s)) {
      if (!e.getClientRects().length) continue; if (getComputedStyle(e).visibility === 'hidden') continue;
      let op = 1; for (let x = e; x && x !== document.body; x = x.parentElement) op *= +getComputedStyle(x).opacity; if (op < .05) continue;
      const b = e.getBoundingClientRect(); if (b.width < 1 || b.height < 1) continue;
      let over = 0;
      const X0 = Math.max(0, Math.floor((b.left - cv.left) * kx)), X1 = Math.min(w - 1, Math.ceil((b.right - cv.left) * kx));
      const Y0 = Math.max(0, Math.floor((b.top - cv.top) * ky)), Y1 = Math.min(h - 1, Math.ceil((b.bottom - cv.top) * ky));
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) over += m[y * w + x];
      const dx = Math.max(b.left - fx, 0, fx - b.right), dy = Math.max(b.top - fy, 0, fy - b.bottom);
      res.push({ el: s + (e.id ? '#' + e.id : ''), text: (e.innerText || '').trim().slice(0, 24), rect: [b.left, b.top, b.right, b.bottom].map(v => Math.round(v * 10) / 10), overlapPx: over, faceHit: Math.hypot(dx, dy) < fr });
    }
    return res;
  };
  // 一次结尾画面的量法：重叠、上面一组到狗头的空隙、下面一组到狗和坐垫的空隙、是否都在舞台里
  const measureFinal = async (tag, n) => {
    const mk = await sample(n || 8, 300), hits = await page.evaluate(HITS, FN), [sl, stp, sr, sb] = mk.stage, H = sb - stp;
    const top = hits.filter(x => /fnKick|fnTitle|fnBody/.test(x.el)), bot = hits.filter(x => /fnFoot|fnAgain/.test(x.el));
    const topBottom = Math.max(...top.map(x => x.rect[3])), botTop = Math.min(...bot.map(x => x.rect[1])), botBottom = Math.max(...bot.map(x => x.rect[3]));
    const cushion = stp + H * .86;
    const insideStage = hits.every(x => x.rect[0] >= sl - .5 && x.rect[2] <= sr + .5 && x.rect[1] >= stp - .5 && x.rect[3] <= sb + .5);
    return { tag, vp: page.viewportSize().width + 'x' + page.viewportSize().height, stage: mk.stage.map(Math.round), happyBox: mk.box.map(v => Math.round(v * 10) / 10), happyFrames: mk.frames, face: mk.face.map(Math.round),
      overlaps: hits.filter(x => x.overlapPx > 0).map(x => x.el + ' ' + x.overlapPx + 'px'), faceHits: hits.filter(x => x.faceHit).map(x => x.el),
      gapTopGroupToHead: Math.round((mk.box[1] - topBottom) * 10) / 10, gapHappyToBottomGroup: Math.round((botTop - mk.box[3]) * 10) / 10,
      cushionBottom: Math.round(cushion), gapCushionToBottomGroup: Math.round((botTop - cushion) * 10) / 10, bottomMargin: Math.round((sb - botBottom) * 10) / 10, insideStage, hits };
  };
  const contrast = async () => {
    await page.evaluate(() => { document.querySelector('#final .in').style.visibility = 'hidden'; });
    await page.waitForTimeout(150);
    const png = await page.screenshot({ type: 'png', scale: 'css' });
    await page.evaluate(() => { document.querySelector('#final .in').style.visibility = ''; });
    return page.evaluate(async b64 => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const L = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }, lum = (r, gg, b) => .2126 * L(r) + .7152 * L(gg) + .0722 * L(b);
      const rows = [], pick = [['fnKick', '#fnKick'], ['fnTitle', '#fnTitle']];
      document.querySelectorAll('#fnBody .ln').forEach((e, i) => pick.push(['fnBody line ' + (i + 1), e]));
      pick.push(['fnFoot', '#fnFoot'], ['fnAgain', '#fnAgain']);
      for (const [name, s] of pick) {
        const e = typeof s === 'string' ? document.querySelector(s) : s, b = e.getBoundingClientRect();
        const d = g.getImageData(Math.round(b.left), Math.round(b.top), Math.max(1, Math.round(b.width)), Math.max(1, Math.round(b.height))).data, ls = [], cols = [];
        for (let i = 0; i < d.length; i += 4) { ls.push(lum(d[i], d[i + 1], d[i + 2])); cols.push([d[i], d[i + 1], d[i + 2]]); }
        const idx = ls.map((v, i) => i).sort((a, z) => ls[a] - ls[z]), p95 = cols[idx[Math.floor(idx.length * .95)]], med = cols[idx[Math.floor(idx.length * .5)]];
        const m = getComputedStyle(e).color.match(/[\d.]+/g).map(Number), a = m.length > 3 ? m[3] : 1;
        let op = 1; for (let x = e; x && x !== document.body; x = x.parentElement) op *= +getComputedStyle(x).opacity;
        const ratio = bg => { const tc = [0, 1, 2].map(k => m[k] * a * op + bg[k] * (1 - a * op)); const l1 = lum(...tc), l2 = lum(...bg); return (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05); };
        rows.push({ name, text: (e.innerText || '').trim(), fontPx: parseFloat(getComputedStyle(e).fontSize), worst: +ratio(p95).toFixed(2), median: +ratio(med).toFixed(2), bgP95: p95, bgMedian: med, textColor: getComputedStyle(e).color });
      }
      return rows;
    }, png.toString('base64'));
  };
  const toFinal = async () => { await go('&at=invite'); await until(() => !document.getElementById('invite').hidden); await page.waitForTimeout(1500); await page.click('#ivYes'); await until(() => !document.getElementById('final').hidden); await page.waitForTimeout(3200); };
  for (const [w, h] of VPS) {
    const vp = w + 'x' + h; await page.setViewportSize({ width: w, height: h }); await toFinal();
    const m0 = await measureFinal('loaded');
    await page.screenshot({ path: `game/qa/b4-final-${vp}.jpg`, type: 'jpeg', quality: 86, scale: 'css' });
    m0.contrast = await contrast(); out.push(m0);
    if (w < 1000) {   // 转屏：竖到横量一次，再转回竖量一次
      await page.setViewportSize({ width: h, height: w }); await page.waitForTimeout(900); out.push(await measureFinal('rotated to landscape', 4));
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(900); out.push(await measureFinal('rotated back', 4));
    }
    if (w === 360) {   // 不重载，直接把窗口拉大再缩回
      await page.setViewportSize({ width: 430, height: 932 }); await page.waitForTimeout(900); out.push(await measureFinal('resized 360x640 to 430x932', 4));
      await page.setViewportSize({ width: 360, height: 640 }); await page.waitForTimeout(900); out.push(await measureFinal('resized back to 360x640', 4));
    }
  }
  // 大堂吧：f02 到 f04 的字幕、握手提示，有没有字压在 Happy 身上或脸上
  for (const [w, h] of VPS) {
    const vp = w + 'x' + h; await page.setViewportSize({ width: w, height: h });
    await go('&at=finale'); await until(() => !document.getElementById('call').hidden, null, 20000); await page.waitForTimeout(900);
    const k = await page.locator('#callKnob').boundingBox(), tr = await page.locator('#callTrack').boundingBox();
    await page.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await page.mouse.down(); for (let i = 1; i <= 10; i++) { await page.mouse.move(k.x + k.width / 2 + (tr.width - k.width) * i / 10, k.y + k.height / 2); await page.waitForTimeout(25); } await page.mouse.up();
    const seen = {};
    for (let t = 0; t < 400 && Object.keys(seen).length < 4; t++) {
      const s = await page.evaluate(() => ({ sub: document.getElementById('subText').classList.contains('on') ? (document.getElementById('subText').dataset.wt || '') : '', prompt: !document.getElementById('prompt').hidden ? document.getElementById('promptText').textContent : '' }));
      let key = null;
      if (s.sub.indexOf('它坐在圆坐垫上') === 0) key = 'f02'; else if (s.sub.indexOf('你点了一下屏幕') === 0) key = 'f03'; else if (s.sub.indexOf('可隔着屏幕') === 0) key = 'f04'; else if (s.prompt.indexOf('握手') >= 0) key = 'handshake prompt';
      if (key && !seen[key]) {
        await page.waitForTimeout(350); const mk = await sample(3, 150);
        const hits = await page.evaluate(HITS, ['#subWho', '#subText .ln', '#prompt', '#witness', '#hud .btns button', '#chapter', '#feed .tc', '#feed .cam', '#feed .rec']);
        seen[key] = 1; out.push({ vp, screen: key, happyBox: mk.box && mk.box.map(Math.round), face: mk.face.map(Math.round), faceR: Math.round(mk.faceR), onHappy: hits.filter(x => x.overlapPx > 0 || x.faceHit), sub: hits.filter(x => /subText|prompt/.test(x.el)).map(x => x.el + ' ' + x.rect.join(',')) });
        if (key === 'handshake prompt') { const st = await page.locator('#stage').boundingBox(); await page.mouse.click(st.x + st.width / 2, st.y + st.height * .5); }
      }
      await page.waitForTimeout(100);
    }
  }
  await page.evaluate(r => { window.__final = r; }, out);
  return {
    final: out.filter(o => o.tag).map(o => ({ vp: o.vp, tag: o.tag, overlaps: o.overlaps.length, faceHits: o.faceHits.length, gapTopGroupToHead: o.gapTopGroupToHead, gapHappyToBottomGroup: o.gapHappyToBottomGroup, gapCushionToBottomGroup: o.gapCushionToBottomGroup, bottomMargin: o.bottomMargin, insideStage: o.insideStage, worstContrast: o.contrast ? Math.min(...o.contrast.map(c => c.worst)) : undefined })),
    lobby: out.filter(o => !o.tag).map(o => o.vp + ' ' + o.screen + ': ' + (o.onHappy.length ? o.onHappy.map(x => x.el + (x.faceHit ? ' FACE' : '') + ' ' + x.overlapPx + 'px').join('; ') : 'clear'))
  };
}
