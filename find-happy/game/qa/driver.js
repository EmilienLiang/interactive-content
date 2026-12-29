// 端到端试玩脚本：像真人一样看提示、做手势、解谜，直到结尾。
// 选项从页面地址里读：&qa=skip,wrong,decline,noshots,lines,wrap  &tag=截图前缀  &pick=选择题选第几个  &max=最长秒数
// wrap：断行审计。每段短文案（字幕每一屏、谜题提示和结果、特写便签、线索簿说明、邀请卡正文、结尾正文、开始页副标题、选择题问题）一渲染出来，
//   就按真实渲染出来的字形位置分行，记下每行在哪里断、有没有断在短语中间（以及原因）、有没有出框、有没有压到卡片/提示/按钮。
// lines：每句台词出来后截一张（看字幕排版用）
// 每一轮都会读一遍舞台上看得见的字，发现间隔号或横线就记进 problems。
// 指认谜题会把每张错卡都点一遍，排序谜题会先错两次（看第一、第二条提示）；结尾打开线索簿。
// 返回值里 texts 是本局在舞台上出现过的全部文字（文案审计用），tl 是游戏自己记的时间线（开始、接听、每句配音起止）。
async (page) => {
  // ---------- 断行审计（页面里跑） ----------
  const installWrapAudit = function () {
    if (window.__wrap) return; const out = []; window.__wrap = out; const done = new Set(); const stage = document.getElementById('stage');
    const P_END = '。！？!?…', P_MID = '，、；：', P_CLOSE = '」』）》”’';
    const TARGETS = ['#subText', '#cuText', '#pzFb', '#pzAsk', '#nbList span', '#ivBody', '#fnBody', '#choice .q'];
    const BOX = { cuText: '.note', pzFb: '.file', pzAsk: '.file', ivBody: '.ticket', nbList: '.sheet' };
    const OBST = ['#witness', '#prompt', '#toast', '#choice .opts button', '#choice .q', '#pzBody .pz-card', '#pzReset', '#pzOk', '#ivYes', '#ivNo', '#fnAgain', '#fnFoot', '#fnTitle', '#cuStamp', '#cuTitle', '#closeup .tapmore', '#hud button', '#feed .tc', '#nbClose', '#ivTitle', '.ticket .date'];
    const ATOM = /上海临港凯悦酒店|金大牙先生|12 月 31 日|\d{1,2}:\d{2}(?::\d{2})?|\d+(?:\.\d+)?|[A-Za-z]+/g;
    const effOp = el => { let o = 1; for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return 0; o *= +cs.opacity; } return o; };
    const name = el => el.id ? '#' + el.id : (el.closest('#nbList') ? '#nbList span' : el.closest('#choice') ? '#choice .q' : el.tagName);
    function linesOf(el, dy) {
      const res = []; const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let cur = null;
      for (let n = tw.nextNode(); n; n = tw.nextNode()) { const v = n.nodeValue;
        for (let i = 0; i < v.length; i++) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); const rs = r.getClientRects(); if (!rs.length) continue; const b = rs[rs.length - 1]; if (!b.width && /\s/.test(v[i])) continue;
          if (!cur || b.top - cur.top > (cur.bottom - cur.top) * .5) { cur = { t: '', left: b.left, right: b.right, top: b.top, bottom: b.bottom }; res.push(cur); }
          cur.t += v[i]; cur.left = Math.min(cur.left, b.left); cur.right = Math.max(cur.right, b.right); cur.bottom = Math.max(cur.bottom, b.bottom); } }
      res.forEach(l => { l.top -= dy; l.bottom -= dy; l.t = l.t.replace(/\u00a0/g, '').trim(); }); return res.filter(l => l.t);
    }
    function audit(el) {
      const text = el.dataset.wt !== undefined ? el.dataset.wt : el.textContent; if (!text.trim()) return;
      const vw = [innerWidth, innerHeight], key = vw.join('x') + '|' + name(el) + '|' + text + '|' + Math.round(el.getBoundingClientRect().width);
      if (done.has(key)) return;
      let dy = 0; try { const m = new DOMMatrix(getComputedStyle(el).transform); dy = m.m42; } catch (e) { }
      const lines = linesOf(el, dy); if (!lines.length) return; done.add(key);
      const cs = getComputedStyle(el), er = el.getBoundingClientRect(), W = er.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const entry = { vp: vw.join('x'), target: name(el), text, lines: lines.map(l => l.t), mid: [], forbidden: [], overflow: [], collide: [] };
      // 每行结尾：段末、句末标点、逗号一类标点都算短语边界；否则记为短语中间断开，并量一下所在短语是不是本来就比一行宽
      const flat = text.replace(/\n/g, ''); let idx = 0;
      const probe = document.createElement('span'); probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;left:0;top:0'; el.append(probe);
      lines.forEach((l, k) => {
        const at = flat.indexOf(l.t, idx); const end = at < 0 ? -1 : at + l.t.length; if (at >= 0) idx = end;
        const isLast = k === lines.length - 1, paraEnd = (() => { if (end < 0) return false; let j = 0, c = 0; for (; j < text.length && c < end; j++) if (text[j] !== '\n') c++; while (j < text.length && text[j] === ' ') j++; return j >= text.length || text[j] === '\n'; })();
        const last = l.t[l.t.length - 1];
        if (!isLast && !paraEnd && (P_END + P_MID + P_CLOSE).indexOf(last) < 0) {
          let a = end - 1; while (a > 0 && (P_END + P_MID).indexOf(flat[a - 1]) < 0) a--; let b = end; while (b < flat.length && (P_END + P_MID).indexOf(flat[b]) < 0) b++; while (b < flat.length && (P_END + P_MID + P_CLOSE).indexOf(flat[b]) >= 0) b++;
          const ph = flat.slice(a, b).trim(); probe.textContent = ph; const pw = probe.getBoundingClientRect().width;
          entry.mid.push({ line: l.t, next: (lines[k + 1] || {}).t, phrase: ph, phraseW: Math.round(pw), lineW: Math.round(W), wide: pw > W + .5 });
        }
        if (end > 0) { ATOM.lastIndex = 0; let m; while ((m = ATOM.exec(flat))) if (m.index < end && m.index + m[0].length > end && !isLast) entry.forbidden.push('断在「' + m[0] + '」里'); }
        const core = l.t.replace(/[\s。！？!?…，、；：」』）》”’「『（《“‘]/g, ''); if (core.length === 1 && /[\u3400-\u9fff]/.test(core) && lines.length > 1) entry.forbidden.push('单字成行：' + l.t);
        if (l.left < er.left + parseFloat(cs.paddingLeft) - 1.5 || l.right > er.right - parseFloat(cs.paddingRight) + 1.5) entry.overflow.push('出了文字框：' + l.t);
        const sr = stage.getBoundingClientRect(); if (l.left < sr.left - 1 || l.right > sr.right + 1 || l.top < sr.top - 1 || l.bottom > sr.bottom + 1) entry.overflow.push('出了舞台：' + l.t);
        const boxSel = BOX[el.id] || (el.closest('#nbList') ? '.sheet' : null), box = boxSel && el.closest(boxSel);
        if (box) { const br = box.getBoundingClientRect(); if (l.left < br.left - 1 || l.right > br.right + 1 || l.top < br.top - 1 || l.bottom > br.bottom + 1) entry.overflow.push('出了 ' + boxSel + '：' + l.t); }
        const layer = el.closest('#notebook, #closeup, #puzzle, #invite, #final, #start');   // 全屏浮层里的字只和同一层的东西比，浮层底下被盖住的不算
      for (const sel of OBST) for (const o of document.querySelectorAll(sel)) {
          if (o === el || o.contains(el) || el.contains(o) || effOp(o) < .05 || (layer && !layer.contains(o))) continue; const r = o.getBoundingClientRect(); if (!r.width || !r.height) continue;
          const ix = Math.min(l.right, r.right) - Math.max(l.left, r.left), iy = Math.min(l.bottom, r.bottom) - Math.max(l.top, r.top);
          if (ix > 1 && iy > 1) entry.collide.push(sel + ' 压住：' + l.t);
        }
      });
      probe.remove(); entry.collide = [...new Set(entry.collide)]; out.push(entry);
    }
    let pend = 0;
    // 祖先还在播入场动画（弹出、滑入）时先不量，等它停下；无限循环的装饰动画和字幕自己的过渡不算
    const animating = el => { try { return document.getAnimations().some(an => an.playState === 'running' && !(typeof CSSTransition !== 'undefined' && an instanceof CSSTransition) && an.effect && an.effect.target && an.effect.target !== el && an.effect.target.contains(el) && an.effect.getTiming().iterations !== Infinity); } catch (e) { return false; } };
    const scan = () => { pend = 0; for (const sel of TARGETS) for (const el of document.querySelectorAll(sel)) if (el.getClientRects().length && effOp(el) > .05 && !animating(el)) audit(el); };
    const later = () => { if (!pend) pend = setTimeout(() => requestAnimationFrame(scan), 90); };
    new MutationObserver(later).observe(stage, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class'] });
    setInterval(scan, 250); scan();
    window.__wrapScan = () => scan();
  };

  const u = new URL(page.url()), qa = new Set((u.searchParams.get('qa') || '').split(',')), tag = u.searchParams.get('tag') || 'run';
  const pick = Number(u.searchParams.get('pick') || 1), maxMs = Number(u.searchParams.get('max') || 420) * 1000;
  const shots = [], events = [], problems = []; let n = 0;
  const shot = async name => { if (qa.has('noshots')) return; const f = `.playwright-mcp/${tag}-${String(++n).padStart(2, '0')}-${name}.jpg`; await page.screenshot({ path: f, type: 'jpeg', quality: 78, scale: 'css' }); shots.push(f); };
  const S = () => page.evaluate(() => {
    const vis = id => { const e = document.getElementById(id); return !!e && !e.hidden; };
    const f = window.__fh, p = document.getElementById('prompt'), st = f.state.step || {};
    const txt = document.getElementById('stage').innerText || '', F = '\u00b7\u2022\u30fb\u2027-\u2010\u2011\u2013\u2014\u2015\u2212', bad = [];
    for (let i = 0; i < txt.length; i++) if (F.indexOf(txt[i]) >= 0) bad.push(txt.slice(Math.max(0, i - 12), i + 13).replace(/\s+/g, ' '));
    // 已作废的人名：除 Spring 外员工只用职务称呼。看得见的字、页面标题、aria-label、alt、title 里都不许出现
    let attrs = document.title; document.querySelectorAll('[aria-label],[alt],[title]').forEach(e => { attrs += ' ' + (e.getAttribute('aria-label') || '') + ' ' + (e.getAttribute('alt') || '') + ' ' + (e.getAttribute('title') || ''); });
    const seenText = txt + ' ' + attrs;
    for (const nm of ['周师傅', '周小麦', '陈墨', '林远', '金大牙叔叔', '竖着耳朵']) { const i = seenText.indexOf(nm); if (i >= 0) bad.push('已作废的人名「' + nm + '」：' + seenText.slice(Math.max(0, i - 12), i + nm.length + 12).replace(/\s+/g, ' ')); }
    return {
      bad, lost: vis('feed') && vis('feedLost'), call: vis('call') && !document.getElementById('call').classList.contains('answered'),
      mode: f.state.mode, log: f.log.slice(), step: st.t,
      prompt: vis('prompt') ? { g: p.dataset.g, text: p.textContent.trim(), clickable: getComputedStyle(p).pointerEvents === 'auto' } : null,
      start: vis('start'), card: vis('card'), closeup: vis('closeup'), closeDone: document.getElementById('closeup').classList.contains('done'),
      puzzle: vis('puzzle') ? { kind: st.kind, answer: st.answer, ids: (st.cards || []).map(c => c.id), fb: document.getElementById('pzFb').textContent } : null,
      choice: vis('choice'), invite: vis('invite'), final: vis('final'), fog: vis('fog') && document.getElementById('fog').style.opacity !== '0', witness: vis('witness') ? document.getElementById('witName').textContent : null,
      subOn: document.getElementById('subText').classList.contains('on'), sub: document.getElementById('subText').textContent,
      hs: [...document.querySelectorAll('#hotspots .hs')].map(e => { const b = e.getBoundingClientRect(); return { on: e.classList.contains('on'), seen: e.classList.contains('seen'), x: b.x + b.width / 2, y: b.y + b.height / 2 }; }),
      torch: f.torch.on, stage: (r => [r.left, r.top, r.width, r.height])(document.getElementById('stage').getBoundingClientRect()), clues: f.state.clues.size
    };
  });
  await page.evaluate(() => {   // 文字记录：舞台里每个渲染出来的文字节点都记一笔
    if (window.__texts) return; const seen = new Map(); window.__texts = seen; const stage = document.getElementById('stage');
    const grab = () => { const w = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { const v = n.nodeValue; if (!v || !v.trim()) continue; const el = n.parentElement; if (!el || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue;
        const host = el.classList.contains('ln') && el.parentElement && el.parentElement.dataset.wt !== undefined ? el.parentElement : el;   // 断行后的一行：记整句原文
        const k = host !== el ? host.dataset.wt.trim() : v.trim(); if (k && !seen.has(k)) seen.set(k, host.id || String(host.className || host.tagName)); } };
    new MutationObserver(grab).observe(stage, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class'] }); setInterval(grab, 150); grab();
  });
  if (qa.has('wrap')) await page.evaluate(installWrapAudit);
  let s = await S(); const [sx, sy, sw, sh] = s.stage, P = (fx, fy) => [sx + sw * fx, sy + sh * fy];
  const tap = async (fx, fy) => { const [x, y] = P(fx, fy); await page.mouse.click(x, y); };
  const drag = async (a, b, steps = 6, hold = 0) => { await page.mouse.move(a[0], a[1]); await page.mouse.down(); if (hold) await page.waitForTimeout(hold); for (let i = 1; i <= steps; i++) { await page.mouse.move(a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps); await page.waitForTimeout(25); } await page.mouse.up(); };
  const badSeen = new Set();
  const t0 = Date.now(); let seenLog = 0, declined = 0, wrongDone = new Set(), closeShot = new Set(), witShot = new Set(), promptShot = new Set(), torchPos = P(.5, .55), idle = 0, lastSig = '';
  seenLog = s.log.length;   // 封面那次换场景不算，免得开局先等一张截图、耽误接电话
  if (s.start) { if (qa.has('wrap')) await page.waitForTimeout(2600); await shot('start'); await page.click('#stGo'); }
  while (Date.now() - t0 < maxMs) {
    s = await S();
    for (; seenLog < s.log.length; seenLog++) { const e = s.log[seenLog]; events.push(((Date.now() - t0) / 1000).toFixed(1) + 's ' + e); if (e.startsWith('scene ') && !(await page.evaluate(() => { const st = window.__fh.state.step || {}; return !document.getElementById('call').hidden || st.t === 'call' || st.transition === 'dark'; }))) { await page.waitForTimeout(1500); await shot(e.replace(' ', '-')); }
      if (e.startsWith('line ') && qa.has('lines')) { await page.waitForTimeout(450); await shot('line-' + e.split(' ')[1]); } if (e.startsWith('error')) problems.push(e); }
    for (const b of s.bad) if (!badSeen.has(b)) { badSeen.add(b); problems.push(b.indexOf('已作废的人名') === 0 ? b : '禁用符号：' + b); }
    if (s.lost && !promptShot.has('lost')) { promptShot.add('lost'); await page.waitForTimeout(300); await shot('nosignal'); }
    const sig = JSON.stringify([s.mode, s.step, s.prompt && s.prompt.text, s.sub, s.log.length, s.closeup, s.fog]);
    if (sig === lastSig) { idle += 1; if (idle > 160) { problems.push('卡住：' + sig); await shot('STUCK'); break; } } else { idle = 0; lastSig = sig; }
    if (s.final) { await page.waitForTimeout(1600); await shot('final'); await page.evaluate(() => document.getElementById('btnClues').click()); await page.waitForTimeout(900); await shot('notebook'); break; }
    if (s.call) {   // 来电：先截一张，再把接听键拖到最右
      if (!promptShot.has('call' + s.log.length)) { promptShot.add('call' + s.log.length); await page.waitForTimeout(900); await shot('call'); }
      const k = await page.locator('#callKnob').boundingBox(), tr = await page.locator('#callTrack').boundingBox();
      if (k && tr) { const a = [k.x + k.width / 2, k.y + k.height / 2]; await drag(a, [tr.x + tr.width - k.width / 2, a[1]], 10); }
      await page.waitForTimeout(300); await shot('call-answered'); await page.waitForTimeout(900); continue;
    }
    if (s.card && !promptShot.has('card' + s.log.length)) { promptShot.add('card' + s.log.length); await page.waitForTimeout(900); await shot('card'); if (qa.has('skip')) await tap(.5, .5); continue; }
    if (s.invite) {
      await page.waitForTimeout(1000); await shot('invite');
      if (qa.has('decline') && declined < 1) { declined++; await page.click('#ivNo'); } else { await page.click('#ivYes'); await page.waitForTimeout(350); await shot('accepted'); }
      await page.waitForTimeout(500); continue;
    }
    if (s.puzzle) {
      const z = s.puzzle, key = z.kind + s.log.length; await page.waitForTimeout(600);
      if (!promptShot.has(key)) { promptShot.add(key); await shot('puzzle-' + z.kind); }
      const cards = page.locator('#pzBody .pz-card');
      if (z.kind === 'pick') {
        if (qa.has('wrong') && !wrongDone.has(key)) { wrongDone.add(key); for (const id of z.ids.filter(i => i !== z.answer)) { await cards.nth(z.ids.indexOf(id)).click(); await page.waitForTimeout(700); await shot('puzzle-wrong-' + id); } }
        await cards.nth(z.ids.indexOf(z.answer)).click();
      } else if (z.kind === 'order') {
        if (qa.has('wrong') && !wrongDone.has(key)) {
          wrongDone.add(key); const swap = [z.answer[1], z.answer[0], ...z.answer.slice(2)];
          for (const [k, order] of [[1, [...z.answer].reverse()], [2, swap]]) { for (const id of order) { await cards.nth(z.ids.indexOf(id)).click(); await page.waitForTimeout(120); } await page.waitForTimeout(500); await shot('puzzle-wrong' + k); await page.waitForTimeout(900); }
        }
        for (const id of z.answer) { await cards.nth(z.ids.indexOf(id)).click(); await page.waitForTimeout(150); }
      } else if (z.kind === 'code') { for (const ch of String(z.answer)) { await page.locator('#pzBody .pz-keys button', { hasText: ch }).first().click(); await page.waitForTimeout(120); } }
      await page.waitForTimeout(700); await shot('puzzle-ok'); await page.waitForTimeout(1200); continue;
    }
    if (s.choice) { await page.waitForTimeout(700); await shot('choice'); await page.locator('#choiceOpts button').nth(pick).click(); await page.waitForTimeout(700); continue; }
    if (s.closeup) {
      const key = s.log.length; if (!closeShot.has(key)) { closeShot.add(key); await page.waitForTimeout(1100); await shot('closeup'); }
      if (qa.has('skip') || s.closeDone) await tap(.5, .5); await page.waitForTimeout(350); continue;
    }
    if (s.fog) {
      if (!promptShot.has('fog')) { promptShot.add('fog'); await page.waitForTimeout(500); await shot('fog'); }
      for (let r = 0; r < 4; r++) { const y = .36 + r * .14; await drag(P(.14, y), P(.86, y + .05), 8); await drag(P(.86, y + .08), P(.14, y + .03), 8); if (r === 1) await shot('fog-half'); }
      await page.waitForTimeout(1300); await shot('fog-clear'); continue;
    }
    if (s.mode === 'explore') {
      if (!promptShot.has('explore' + s.clues)) { promptShot.add('explore' + s.clues); await page.waitForTimeout(700); await shot('explore'); }
      const i = s.hs.findIndex(h => !h.seen);
      if (i < 0) { if (s.prompt && s.prompt.clickable) await page.click('#prompt'); await page.waitForTimeout(300); continue; }
      const cl = (x, a, b) => Math.min(b, Math.max(a, x));
      for (let k = 0; k < 10; k++) {
        const h = (await S()).hs[i]; if (!h) break;
        const inside = h.x > sx + 24 && h.x < sx + sw - 24 && h.y > sy + 24 && h.y < sy + sh - 24;
        if (h.on && inside) { await page.waitForTimeout(350); const h2 = (await S()).hs[i]; if (k === 0 || s.torch) await shot('hotspot-lit'); await page.mouse.click(h2.x, h2.y); break; }
        if (s.torch) { const to = [cl(h.x, sx + 14, sx + sw - 14), cl(h.y, sy + 14, sy + sh - 14)]; await drag(torchPos, to, 8); torchPos = to; await page.waitForTimeout(650); }
        else { const dx = cl((sx + sw / 2 - h.x) * .8, -sw * .35, sw * .35); await drag(P(.5, .4), [P(.5, .4)[0] + dx, P(.5, .4)[1]], 8); await page.waitForTimeout(600); }
        if (k === 9) problems.push('调查点够不着：' + i);
      }
      await page.waitForTimeout(500); continue;
    }
    if (s.prompt) {
      const g = s.prompt.g, key = s.prompt.text + s.log.length;
      if (!promptShot.has(key)) { promptShot.add(key); await page.waitForTimeout(500); await shot('prompt'); }
      if (g === 'hold') { const [x, y] = P(.5, .5); await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(1150); await page.mouse.up(); }
      else if (g === 'swipe_up') await drag(P(.5, .72), P(.5, .42), 5);
      else if (g === 'swipe_down') await drag(P(.5, .42), P(.5, .72), 5);
      else if (g === 'swipe_left') await drag(P(.75, .5), P(.3, .5), 5);
      else if (g === 'swipe_right') await drag(P(.3, .5), P(.75, .5), 5);
      else await tap(.5, .42);
      await page.waitForTimeout(1500); await shot('after-' + g); continue;
    }
    if (s.witness && !witShot.has(s.witness + s.log.length)) { witShot.add(s.witness + s.log.length); await page.waitForTimeout(700); await shot('witness'); }
    if (qa.has('skip') && s.subOn) { await tap(.5, .3); await page.waitForTimeout(120); continue; }
    await page.waitForTimeout(250);
  }
  if (qa.has('wrap')) await page.waitForTimeout(600);
  const end = await S(), extra = await page.evaluate(() => ({ texts: [...window.__texts.entries()], tl: window.__fh.tl.slice(), wrap: window.__wrap || null }));
  const full = { seconds: Math.round((Date.now() - t0) / 1000), final: end.final, clues: end.clues, problems, shots, events, texts: extra.texts, tl: extra.tl, wrap: extra.wrap };
  await page.evaluate(r => { window.__qa = r; }, full);   // 完整结果留在页面里，用 browser_evaluate 存文件；这里只回一个摘要
  const w = full.wrap;
  return { seconds: full.seconds, final: full.final, clues: full.clues, problems, shots: shots.length, events: events.length, texts: full.texts.length,
    wrap: w ? { blocks: w.length, mid: w.reduce((a, e) => a + e.mid.length, 0), midUnexplained: w.reduce((a, e) => a + e.mid.filter(m => !m.wide).length, 0), forbidden: w.reduce((a, e) => a + e.forbidden.length, 0), overflow: w.reduce((a, e) => a + e.overflow.length, 0), collide: w.reduce((a, e) => a + e.collide.length, 0) } : null };
}

