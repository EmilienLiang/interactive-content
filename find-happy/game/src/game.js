// game.js — 导演：按剧情数据一步步演出。引擎是「笨」的，所有演出都写在 FH_STORY 里。
(async function () {
  'use strict';
  const T = window.YQThree, STORY = window.FH_STORY, A = window.FH_ASSETS;
  const $ = id => document.getElementById(id), stageEl = $('stage'), glEl = $('gl');
  const qs = new URLSearchParams(location.search);
  // 调试入口：?at=标签 从某处开始；?auto=1&speed=8 自动通关；?accept=yes|no 自动回应邀请；?wrong=1 谜题先答错一次
  const DBG = { at: qs.get('at'), auto: qs.get('auto') === '1', speed: Math.max(1, Number(qs.get('speed')) || 1), accept: qs.get('accept'), wrong: qs.get('wrong') === '1', choice: Number(qs.get('choice')) || 0 };
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const wait = s => new Promise(r => setTimeout(r, s * 1000 / DBG.speed));
  const log = []; const note = (...a) => { log.push(a.join(' ')); };
  // 时间线：只给自测用，记下开始、接听、每句配音的起止（毫秒），不影响演出
  const tl = []; const mark = (...a) => { tl.push([Math.round(performance.now()), a.join(' ')]); };
  const state = { clues: new Map(), seen: new Set(), mode: 'idle', step: null, scene: null, started: false, flags: {} };

  // ---------- 舞台、Happy、声音 ----------
  let stage, live, audio;
  try {
    stage = createStage(T, glEl);
    await stage.initHappy(A.happy, happyRig, null);   // v3 去掉了蓝球和饼干，不再加载道具
    live = createHappyLive(stage);
  } catch (e) {
    console.error(e); $('loadText').textContent = '这台设备无法启动画面（需要 WebGL）'; return;
  }
  audio = createAudio(A.vo, A.music);   // 打包了乐曲文件（assets/music/USE_TRACK.txt）就放文件；没打包或解码失败时退回程序合成的配乐
  if (qs.get('mute') === '1') audio.setMuted(true);
  let W = 1, H = 1;
  function resize() {
    const w = stageEl.clientWidth, h = stageEl.clientHeight; if (!w || !h) return;
    W = w; H = h; stage.resize(w, h, Math.min(window.devicePixelRatio || 1, 2)); window.__fhUnit && window.__fhUnit();
    if (typeof relayoutAll === 'function') requestAnimationFrame(() => relayoutAll());   // 横竖屏或窗口一变，已排好的字按新宽度重排
    const fog = $('fog'); if (!fog.hidden) { /* 擦拭中不重建，避免丢进度 */ }
  }
  new ResizeObserver(resize).observe(stageEl); window.addEventListener('resize', resize); resize();

  // ---------- 补间 ----------
  const tweens = [];
  // key：同名的补间只留最新的一个；dropTween(key) 可以提前收掉（换场景时收掉慢推）
  function tween(get, set, to, dur, key) {
    if (key) dropTween(key);
    return new Promise(res => { const from = get(); if (!(dur > 0)) { set(to); return res(); } tweens.push({ from, to, set, t: 0, dur: dur / DBG.speed, res, key }); });
  }
  function dropTween(key) { for (let i = tweens.length - 1; i >= 0; i--) if (tweens[i].key === key) { const w = tweens[i]; tweens.splice(i, 1); w.res(); } }
  function tickTweens(dt) {
    for (let i = tweens.length - 1; i >= 0; i--) { const w = tweens[i]; w.t += dt; const k = clamp(w.t / w.dur, 0, 1), e = k * k * (3 - 2 * k); w.set(w.from + (w.to - w.from) * e); if (k >= 1) { tweens.splice(i, 1); w.res(); } }
  }

  // ---------- 输入 ----------
  const torch = { on: false, x: .5, y: .42, tx: .5, ty: .42 };
  const lookBase = [0, 0], lookDrag = [0, 0];
  let ptr = null, tapWaiter = null, gestureWaiter = null, holdTimer = 0, wipe = null, callAnswer = null;
  // 早于 tapGate 按下的点击作废：题卡出现前就按下、出现后才抬起的手指，不能把题卡点掉
  let tapGate = 0;
  // 载入画面或题卡盖着的时候，监控叠字和顶栏都藏起来（淡出），免得透过半透明的底露出来
  let veilLoad = true, veilCard = false;
  const applyVeil = () => { stageEl.dataset.veil = veilLoad || veilCard ? '1' : '0'; };
  applyVeil();
  const blocked = e => !!e.target.closest('button,#notebook,#puzzle,#invite,#closeup,#final,#start,#call');
  function local(e) { const r = stageEl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function aim(x, y) {
    torch.tx = clamp(x / W, 0, 1); torch.ty = clamp(1 - y / H, 0, 1);
    if (state.follow && stage.happy.visible) { const [fx, fy] = stage.happyPoint(stage.happy.rig.face); live.lookAt((x - fx) / (W * .42), (fy - y) / (H * .3)); }   // 场景 happy.follow 才跟手指；v3 里都是回放和监控画面，不跟
  }
  stageEl.addEventListener('pointerdown', e => {
    if (blocked(e)) return;
    const [x, y] = local(e); ptr = { id: e.pointerId, x0: x, y0: y, x, y, t: performance.now(), moved: 0 };
    try { stageEl.setPointerCapture(e.pointerId); } catch (err) { }
    aim(x, y); if (wipe) wipe.stroke(x, y, x, y);
    if (gestureWaiter && gestureWaiter.g === 'hold') startHold();
  });
  stageEl.addEventListener('pointermove', e => {
    const [x, y] = local(e);
    if (!ptr) { if (e.pointerType === 'mouse' && !blocked(e)) { aim(x, y); if (!torch.on) { lookDrag[0] = (x / W - .5) * .9; lookDrag[1] = (.5 - y / H) * .5; } } return; }
    if (e.pointerId !== ptr.id) return;
    const dx = x - ptr.x, dy = y - ptr.y; ptr.moved += Math.hypot(dx, dy);
    if (wipe) wipe.stroke(ptr.x, ptr.y, x, y);
    else if (!torch.on) { lookDrag[0] = clamp(lookDrag[0] - dx / W * 2.2, -1, 1); lookDrag[1] = clamp(lookDrag[1] + dy / H * 1.2, -1, 1); }
    ptr.x = x; ptr.y = y; aim(x, y);
    if (ptr.moved > 14) cancelHold();
  });
  function endPointer(e) {
    if (!ptr || e.pointerId !== ptr.id) return;
    const p = ptr; ptr = null; cancelHold();
    const dt = performance.now() - p.t, dx = p.x - p.x0, dy = p.y - p.y0, dist = Math.hypot(dx, dy);
    if (p.moved < 12 && dt < 500) onTap(p.x, p.y, false, p.t);
    else if (dist > Math.min(W, H) * .14 && dt < 900) onSwipe(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  }
  stageEl.addEventListener('pointerup', endPointer); stageEl.addEventListener('pointercancel', endPointer);
  window.addEventListener('deviceorientation', e => { if (e.gamma == null || ptr) return; lookBase[2] = clamp(e.gamma / 28, -1, 1) * .5; }, { passive: true });
  window.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (callAnswer) callAnswer(); else onTap(W / 2, H / 2, true); } });
  // 点到的是不是 Happy 的脑袋：返回 0 表示没点到，±1 表示点在脸的右侧 / 左侧
  function onHead(x, y) {
    if (!stage.happy.visible || !stage.happy.rig) return 0;
    const [fx, fy] = stage.happyPoint(stage.happy.rig.face), r = stage.happy.screen[2] * 330;
    return Math.hypot(x - fx, (y - fy) * 1.1) < r ? (x > fx ? 1 : -1) : 0;
  }
  function onTap(x, y, kb, downAt) {
    if (downAt !== undefined && downAt < tapGate) return;
    if (state.petWait) { const side = onHead(x, y); if (side) { state.petWait(side); return; } }
    // 小彩蛋：它闲着的时候点它的脑袋，会歪头看你。不吞掉这次点击，后面照常跳字幕、算手势。
    else if (state.follow && !kb && live.action === 'idle' && onHead(x, y)) { live.fire('tilt'); audio.sfx('hover'); }
    if (gestureWaiter && gestureWaiter.g === 'tap') { const w = gestureWaiter; gestureWaiter = null; w.res(); return; }
    if (gestureWaiter) { nudge(); return; }
    if (tapWaiter) { const w = tapWaiter; tapWaiter = null; w(); }
  }
  function onSwipe(dir) { if (gestureWaiter && gestureWaiter.g === 'swipe_' + dir) { const w = gestureWaiter; gestureWaiter = null; w.res(); } }
  function startHold() {
    cancelHold(); const t0 = performance.now(), need = 850, el = $('prompt');
    holdTimer = setInterval(() => {
      const p = clamp((performance.now() - t0) / need, 0, 1); el.style.setProperty('--p', p);
      if (p >= 1) { cancelHold(true); const w = gestureWaiter; gestureWaiter = null; if (w) w.res(); }
    }, 30);
  }
  function cancelHold(done) { if (holdTimer) { clearInterval(holdTimer); holdTimer = 0; if (!done) $('prompt').style.setProperty('--p', 0); } }
  function nudge() { const el = $('prompt'); el.classList.remove('nudge'); void el.offsetWidth; el.classList.add('nudge'); }
  const tapOr = s => new Promise(res => { let done = false; const fin = () => { if (!done) { done = true; if (tapWaiter === fin) tapWaiter = null; res(); } }; tapWaiter = fin; if (s != null) setTimeout(fin, s * 1000 / DBG.speed); });

  // ---------- 字幕与台词 ----------
  const subs = $('subs'), subText = $('subText'), subWho = $('subWho');
  function chunks(text) {
    const out = []; let cur = '';
    for (const part of (text.match(/[^。！？!?…；;]+[。！？!?…；;]*/g) || [text])) {
      if (!part) continue;
      if ((cur + part).length <= 30) cur += part;
      else {
        if (cur) out.push(cur); cur = '';
        if (part.length <= 34) cur = part;
        else { let piece = ''; for (const seg of (part.match(/[^，,、：:]+[，,、：:]*/g) || [part])) { if ((piece + seg).length > 28 && piece) { out.push(piece); piece = seg; } else piece += seg; } cur = piece; }
      }
    }
    if (cur) out.push(cur); return out;   // 句末标点照原文保留，字幕与定稿逐字一致
  }
  // ---------- 断行：整短语装行，不把词拆开 ----------
  // 在中文标点处切成短语（标点跟着前一个短语），按容器实测宽度把整短语装进行里：先求行数最少，再求断在句末标点而不是逗号上，再求各行宽度最匀。
  // 只有一个短语单独就比一行还宽时才在短语里面断：只断在词边界，不断在专名、时间、数字、英文词里，也不让一个字单独成行。
  // 排好的每一行是一个不换行的 span；尺寸、横竖屏一变，或者元素从隐藏变成显示，就按新宽度重排。原文留在 data-wt 上。
  const P_END = '。！？!?…', P_MID = '，、；：', P_CLOSE = '」』）》”’', P_OPEN = '「『（《“‘';
  const ATOM = /上海临港凯悦酒店|金大牙先生|12 月 31 日|\d{1,2}:\d{2}(?::\d{2})?|\d+(?:\.\d+)?|[A-Za-z]+/g;
  const segmenter = (typeof Intl !== 'undefined' && Intl.Segmenter) ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;
  const isP = c => (P_END + P_MID + P_CLOSE).indexOf(c) >= 0;
  function phrasesOf(text) {
    const out = []; let cur = '';
    for (let i = 0; i < text.length; i++) {
      const c = text[i]; cur += c;
      if ((P_END + P_MID).indexOf(c) >= 0) { while (i + 1 < text.length && isP(text[i + 1])) cur += text[++i]; out.push(cur); cur = ''; }
    }
    if (cur) out.push(cur); return out;
  }
  // 断在这一块后面算哪种断：0 句末标点，1 逗号一类，2 没有标点（只会是全文最后一块）
  function breakKind(s) { let i = s.length - 1; while (i > 0 && P_CLOSE.indexOf(s[i]) >= 0) i--; return P_END.indexOf(s[i]) >= 0 ? 0 : P_MID.indexOf(s[i]) >= 0 ? 1 : 2; }
  function wordsOf(ph) {   // 超宽短语里允许断开的位置：词边界（没有分词器就是字与字之间），去掉专名、时间、数字、英文词内部，标点和空格前，开引号后
    const ok = []; for (let i = 0; i <= ph.length; i++) ok.push(!segmenter);
    if (segmenter) for (const sg of segmenter.segment(ph)) ok[sg.index] = true;
    ATOM.lastIndex = 0; let m; while ((m = ATOM.exec(ph))) for (let i = m.index + 1; i < m.index + m[0].length; i++) ok[i] = false;
    for (let i = 1; i < ph.length; i++) if (isP(ph[i]) || ph[i] === ' ' || P_OPEN.indexOf(ph[i - 1]) >= 0) ok[i] = false;
    const out = []; let last = 0; for (let i = 1; i < ph.length; i++) if (ok[i]) { out.push(ph.slice(last, i)); last = i; } out.push(ph.slice(last)); return out;
  }
  const lone = s => { const t = s.replace(/[\s。！？!?…，、；：」』）》”’「『（《“‘]/g, ''); return t.length === 1 && /[\u3400-\u9fff]/.test(t); };
  const keyLess = (a, b) => { for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-6) return a[i] < b[i]; return false; };
  function packLines(text, measure, W) {
    const toks = [], kinds = [];
    for (const ph of phrasesOf(text)) {
      if (measure(ph.trim()) <= W + .5) { toks.push(ph); kinds.push(breakKind(ph)); continue; }
      const ws = wordsOf(ph); ws.forEach((w, k) => { toks.push(w); kinds.push(k < ws.length - 1 ? 3 : breakKind(ph)); });
    }
    // 动态规划，代价按顺序比：超宽行数、单字成行数、行数、短语内断开数、断在逗号上的数、各行宽度平方和（越小越匀）
    const n = toks.length, best = [{ key: [0, 0, 0, 0, 0, 0], prev: -1 }];
    for (let j = 1; j <= n; j++) {
      best[j] = null;
      for (let i = j - 1; i >= 0; i--) {
        if (!best[i]) continue;
        const line = toks.slice(i, j).join('').trim(), w = measure(line);
        if (w > W + .5 && j - i > 1) break;
        const k = j < n ? kinds[j - 1] : -1, b = best[i].key, r = w / W;
        const key = [b[0] + (w > W + .5 ? 1 : 0), b[1] + (lone(line) ? 1 : 0), b[2] + 1, b[3] + (k === 3 ? 1 : 0), b[4] + (k === 1 || k === 2 ? 1 : 0), b[5] + r * r];
        if (!best[j] || keyLess(key, best[j].key)) best[j] = { key, prev: i, line };
      }
    }
    const lines = []; for (let j = n; j > 0; j = best[j].prev) lines.unshift(best[j].line); return lines;
  }
  const wrapped = new Set();
  function layoutWrapped(el) {
    const text = el.dataset.wt || ''; el.textContent = text;
    if (!text || !el.getClientRects().length) return;   // 现在看不见：先放原文，显示出来时再排
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), sc = el.offsetWidth ? r.width / el.offsetWidth : 1;
    const W = (el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) * sc; if (!(W > 0)) return;
    const box = document.createElement('span'); box.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;white-space:pre;pointer-events:none'; el.append(box);
    const cache = new Map(), measure = t => { if (!cache.has(t)) { box.textContent = t; cache.set(t, box.getBoundingClientRect().width); } return cache.get(t); };
    const lines = []; for (const para of text.split('\n')) { if (para) lines.push(...packLines(para, measure, W)); else lines.push(''); }
    el.textContent = '';
    for (const l of lines) { const sp = document.createElement('span'); sp.className = 'ln'; sp.textContent = l || '\u00a0'; el.append(sp); }
  }
  function setWrapped(el, text) { el.dataset.wt = text === undefined || text === null ? '' : String(text); wrapped.add(el); layoutWrapped(el); }
  function relayoutAll() { for (const el of wrapped) { if (!el.isConnected) { wrapped.delete(el); continue; } if (el.getClientRects().length) layoutWrapped(el); } }
  new MutationObserver(ms => {
    for (const m of ms) { const t = m.target; if (t.hidden) continue; for (const el of wrapped) if (el.isConnected && t.contains(el) && el.getClientRects().length) layoutWrapped(el); }
  }).observe(stageEl, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayoutAll);
  const CAST = STORY.cast || {};
  // 纯拉丁字母的名字（如 Spring）不适合中文那样的大字距，单独换一套排法
  const isLatin = s => !!s && /^[\x20-\x7e]+$/.test(s);
  // 旁白的停留时间：每秒约 7 个字（不算空格），最少 2.5 秒
  // 旁白底板会不会碰到监控右下角的时间码（按排好后的位置算，不算入场动画的位移）；碰到就让时间码和下方角标在这句旁白期间淡掉
  const tcClash = () => { const tc = $('feedTime'); if ($('feed').hidden || !tc.getClientRects().length) return false; const sr = subs.getBoundingClientRect(), t = tc.getBoundingClientRect(), top = sr.top + subText.offsetTop; return top < t.bottom + 6 && sr.left + subText.offsetLeft + subText.offsetWidth > t.left; };
  const readTime = t => Math.max(2.5, String(t).replace(/\s/g, '').length / 7);
  async function speak(line, sink) {
    const kind = line.kind || 'narr', narr = kind === 'narr', who = line.who && CAST[line.who], parts = line.subs || (narr ? [line.text] : chunks(line.text)), total = parts.reduce((a, s) => a + s.length, 0) || 1;
    note('line', line.id || '', line.text.slice(0, 16));
    let dur = 0;
    if (!DBG.auto && !narr) { const vo = await audio.playVO(line.id, { fx: kind === 'speech' ? (line.fx || (who && who.fx) || 'phone') : kind === 'sys' ? 'phone' : null, gain: line.gain }); dur = vo.dur; }
    if (narr) dur = DBG.auto ? .12 : readTime(line.text);
    mark(dur && !narr ? 'vo' : narr ? 'narr' : 'novo', line.id || '', dur ? dur.toFixed(2) : '');
    if (!dur) dur = DBG.auto ? .12 : Math.max(1.2, total * .2 + .4);
    const t0 = performance.now(); let skipped = false;
    for (let i = 0; i < parts.length && !skipped; i++) {
      const until = dur * parts.slice(0, i + 1).reduce((a, s) => a + s.length, 0) / total + (i === parts.length - 1 ? (line.tail === undefined ? .32 : line.tail) : 0);
      if (sink) { if (i === 0) setWrapped(sink, line.text); }   // 特写的便签纸上一次给出整句，不随字幕分屏换掉前半句
      else {
        subs.dataset.kind = kind; stageEl.dataset.subkind = kind; subWho.textContent = kind === 'speech' && who ? who.name : (line.tag || ''); subWho.classList.toggle('latin', isLatin(subWho.textContent)); stageEl.dataset.sub = '1';
        subText.classList.remove('on'); await new Promise(r => requestAnimationFrame(r)); setWrapped(subText, parts[i]); stageEl.dataset.tcoff = narr && tcClash() ? '1' : '0'; subText.classList.add('on');
      }
      const left = until - (performance.now() - t0) / 1000 * DBG.speed;
      const guard = wait(.22); let tapped = false;
      await Promise.race([wait(Math.max(.05, left)), guard.then(() => tapOr(null)).then(() => { tapped = true; })]);
      tapWaiter = null; if (tapped) { skipped = true; audio.stopVO(); }
    }
    mark(skipped ? 'voskip' : 'voend', line.id || '');
    if (!sink && line.keep !== true) { subText.classList.remove('on'); stageEl.dataset.sub = '0'; await wait(skipped ? .06 : .16); }
  }

  // ---------- 提示 ----------
  function showPrompt(label, g) { const el = $('prompt'); $('promptText').textContent = label; el.dataset.g = g || 'tap'; el.style.setProperty('--p', 0); el.hidden = false; stageEl.dataset.prompt = '1'; }
  function hidePrompt() { $('prompt').hidden = true; stageEl.dataset.prompt = '0'; }
  function toast(text) { const el = $('toast'); el.hidden = true; void el.offsetWidth; el.textContent = text; el.hidden = false; setTimeout(() => { if (el.textContent === text) el.hidden = true; }, 2700); }
  async function act(step) {
    const g = step.gesture || 'tap'; note('act', g, step.label);
    showPrompt(step.label, g);
    // 回放画面（feed.holdOnAct）等玩家动手时，时间码不往前走，免得慢一点的玩家看到时间码倒跳
    const hold = feedClock && feedClock.run && feedClock.holdOnAct; if (hold) feedClock.run = false;
    if (DBG.auto) await wait(.15); else await new Promise(res => { gestureWaiter = { g, res }; });
    if (hold && feedClock) feedClock.run = true;
    gestureWaiter = null; hidePrompt(); if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) { }
    if (step.sfx !== false) audio.sfx(step.sfx || 'tap');
  }

  // ---------- 线索簿 ----------
  function addClue(c) {
    if (state.clues.has(c.id)) return; state.clues.set(c.id, c); note('clue', c.id);
    $('clueCount').textContent = state.clues.size; const b = $('btnClues'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
  }
  function renderNotebook() {
    const ul = $('nbList'); ul.textContent = ''; $('nbEmpty').hidden = state.clues.size > 0;
    for (const c of state.clues.values()) {
      const li = document.createElement('li'), th = document.createElement('div'), tx = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span');
      th.className = 'th'; if (c.img && A.img[c.img]) th.style.backgroundImage = 'url("' + A.img[c.img] + '")'; else th.textContent = (c.name || '?')[0];
      b.textContent = c.name; tx.append(b, s); setWrapped(s, c.desc || ''); li.append(th, tx); ul.append(li);
    }
  }
  $('btnClues').onclick = () => { renderNotebook(); $('notebook').hidden = false; audio.sfx('paper'); };
  $('nbClose').onclick = () => { $('notebook').hidden = true; audio.sfx('close'); };
  $('notebook').addEventListener('click', e => { if (e.target.id === 'notebook') $('nbClose').onclick(); });
  $('btnSound').onclick = () => { audio.setMuted(!audio.muted); $('btnSound').classList.toggle('muted', audio.muted); };

  // ---------- 调查点 ----------
  let hotspots = [];
  function setHotspots(list) {
    const box = $('hotspots'); box.textContent = ''; hotspots = [];
    for (const h of list || []) {
      const el = document.createElement('button'); el.className = 'hs'; el.setAttribute('aria-label', h.label || '调查');
      el.append(document.createElement('i')); if (h.label) { const s = document.createElement('span'); s.textContent = h.label; el.append(s); }
      const item = { h, el, lit: 0 }; el.onclick = () => { if (item.open) item.open(); };
      if (state.seen.has(h.id)) el.classList.add('seen');
      box.append(el); hotspots.push(item);
    }
  }
  function updateHotspots() {
    const R = stage.shadeU.radius.value * H;
    for (const it of hotspots) {
      const [x, y] = stage.project(it.h.at[0], it.h.at[1]); it.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)'; const side = x > W * .8 ? 'r' : x < W * .2 ? 'l' : ''; if (side !== it.side) { it.side = side; it.el.dataset.side = side; }
      let on = state.mode === 'explore';
      if (on && torch.on && !state.seen.has(it.h.id)) on = Math.hypot(x - torch.x * W, y - (1 - torch.y) * H) < R * .78;
      if (on !== it.on) { it.on = on; it.el.classList.toggle('on', on); it.el.classList.toggle('off', !on); if (on && torch.on) audio.sfx('sparkle'); }
    }
  }
  async function openHotspot(h) {
    state.mode = 'closeup'; note('hotspot', h.id); audio.sfx('open');
    const cu = $('closeup'), img = $('cuImg'), hasImg = !!(h.prop && A.img[h.prop]);
    img.parentElement.hidden = !hasImg; if (hasImg) img.src = A.img[h.prop];
    $('cuTitle').textContent = h.title || h.label || ''; setWrapped($('cuText'), ''); $('cuStamp').hidden = true; cu.hidden = false;
    const focus0 = stage.view.focusT.slice(); dropTween('zoom'); stage.view.focusT = h.at.slice(); stage.view.zoomT = 1.22; tween(() => stage.plateUniforms.blur.value, v => stage.plateUniforms.blur.value = v, 1, .4);
    const isNew = h.clue && !state.clues.has(h.clue.id);
    cu.onclick = () => { if (tapWaiter) { const w = tapWaiter; tapWaiter = null; w(); } };
    for (let i = 0; i < (h.lines || []).length; i++) {
      await speak(h.lines[i], $('cuText'));
      if (i === 0 && isNew) { $('cuStamp').hidden = false; audio.sfx('stamp'); addClue({ img: h.prop, ...h.clue }); }
    }
    if (isNew && !(h.lines || []).length) { $('cuStamp').hidden = false; audio.sfx('stamp'); addClue({ img: h.prop, ...h.clue }); }
    cu.classList.add('done'); if (!DBG.auto) await new Promise(res => { cu.onclick = res; }); cu.onclick = null; cu.classList.remove('done');
    audio.stopVO(); audio.sfx('close'); cu.hidden = true; state.seen.add(h.id);
    stage.view.zoomT = state.sceneZoom || 1; stage.view.focusT = focus0; tween(() => stage.plateUniforms.blur.value, v => stage.plateUniforms.blur.value = v, 0, .4);
    state.mode = 'explore';
  }
  async function explore(step) {
    state.mode = 'explore'; setHotspots(step.hotspots);
    const need = step.need || step.hotspots.filter(h => h.clue || h.required).map(h => h.id);
    const ready = () => need.every(id => state.seen.has(id)), all = () => step.hotspots.every(h => state.seen.has(h.id));
    if (step.hint) toast(step.hint);
    if (DBG.auto) { for (const h of step.hotspots) if (need.includes(h.id) || step.autoAll) await openHotspot(h); }
    else await new Promise(res => {
      let busy = false, leaving = false; const el = $('prompt');
      const finish = () => { if (leaving) return; leaving = true; el.onclick = null; el.style.pointerEvents = ''; hidePrompt(); res(); };
      const refresh = () => {
        for (const it of hotspots) it.el.classList.toggle('seen', state.seen.has(it.h.id));
        if (all()) return setTimeout(finish, 500);
        if (ready()) { showPrompt(step.done || '继续', 'tap'); el.style.pointerEvents = 'auto'; el.onclick = () => { audio.sfx('tap'); finish(); }; }
      };
      for (const it of hotspots) it.open = async () => { if (busy || state.mode !== 'explore') return; busy = true; hidePrompt(); await openHotspot(it.h); busy = false; refresh(); };
      refresh();
    });
    state.mode = 'idle'; setHotspots([]);
  }

  // ---------- 人物卡 ----------
  async function witness(step) {
    const who = CAST[step.who] || {}, el = $('witness'), ava = $('witAva');
    $('witName').textContent = who.name || ''; $('witRole').textContent = step.via ? step.via + '\u3000' + (who.role || '') : (who.role || '');
    el.classList.toggle('latin', isLatin(who.name));
    if (who.photo && A.img[who.photo]) { ava.style.backgroundImage = 'url("' + A.img[who.photo] + '")'; ava.textContent = ''; } else { ava.style.backgroundImage = ''; ava.textContent = (who.name || '?')[0]; }
    el.hidden = false; if (step.sfx !== false) audio.sfx(step.sfx || 'beep');
    await wait(step.lead === undefined ? .35 : step.lead);
    for (const l of step.lines) { el.classList.add('talk'); await speak({ kind: 'speech', who: step.who, ...l }); el.classList.remove('talk'); await wait(l.gap === undefined ? .12 : l.gap); }
    el.hidden = true;
  }

  // ---------- 谜题 ----------
  async function puzzle(step) {
    note('puzzle', step.kind); state.mode = 'puzzle';
    const box = $('puzzle'), body = $('pzBody'), fb = $('pzFb'); $('pzTab').textContent = step.tab || '推理'; $('pzTitle').textContent = step.title || ''; setWrapped($('pzAsk'), step.ask || '');
    body.textContent = ''; setWrapped(fb, ''); fb.className = 'fb'; $('pzReset').hidden = $('pzOk').hidden = true; box.hidden = false; audio.sfx('paper');
    let wrongN = 0; const hint = key => { const w = step.wrong; const t = Array.isArray(w) ? w[Math.min(wrongN, w.length - 1)] : (w && (w[key] || w._)) || '再想想。'; wrongN++; fb.className = 'fb'; setWrapped(fb, t); audio.sfx('wrong'); };
    await new Promise(res => {
      const win = () => { fb.className = 'fb ok'; setWrapped(fb, step.ok || '对上了。'); audio.sfx('right'); setTimeout(res, 1500 / DBG.speed); };
      if (step.kind === 'order' || step.kind === 'pick') {
        const wrap = document.createElement('div'); wrap.className = 'pz-cards'; body.append(wrap); let picked = [], lock = false;
        const cards = step.cards.map(c => {
          const b = document.createElement('button'); b.className = 'pz-card';
          if (step.kind === 'order') { const n = document.createElement('span'); n.className = 'n'; b.append(n); }
          const tx = document.createElement('span'); if (c.small) { const sm = document.createElement('small'); sm.textContent = c.small; tx.append(sm); } tx.append(document.createTextNode(c.text)); b.append(tx);
          b.onclick = () => pick(c.id); wrap.append(b); return { c, b };
        });
        const paint = () => cards.forEach(({ c, b }) => { const i = picked.indexOf(c.id); b.classList.toggle('sel', i >= 0); const n = b.querySelector('.n'); if (n) n.textContent = i >= 0 ? i + 1 : ''; });
        const pick = id => {
          if (lock) return; audio.sfx('tap');
          if (step.kind === 'pick') {
            const card = cards.find(x => x.c.id === id);
            if (id === step.answer) { lock = true; card.b.classList.add('good'); win(); } else { card.b.classList.remove('bad'); void card.b.offsetWidth; card.b.classList.add('bad'); hint(id); }
            return;
          }
          const i = picked.indexOf(id); if (i >= 0) picked.splice(i, 1); else picked.push(id); paint();
          if (picked.length === step.cards.length) {
            lock = true;
            if (picked.join() === step.answer.join()) { cards.forEach(x => x.b.classList.add('good')); win(); }
            else { cards.forEach(x => { x.b.classList.remove('bad'); void x.b.offsetWidth; x.b.classList.add('bad'); }); hint(); setTimeout(() => { picked = []; paint(); lock = false; }, 900); }
          }
        };
        if (DBG.auto) (async () => { if (DBG.wrong) { if (step.kind === 'pick') pick(step.cards.find(c => c.id !== step.answer).id); else { for (const id of [...step.answer].reverse()) pick(id); await wait(1.2); } await wait(.2); } if (step.kind === 'pick') pick(step.answer); else for (const id of step.answer) pick(id); })();
      } else if (step.kind === 'code') {
        const disp = document.createElement('div'); disp.className = 'pz-code'; const n = String(step.answer).length, cells = [];
        for (let i = 0; i < n; i++) { const b = document.createElement('b'); disp.append(b); cells.push(b); }
        const keys = document.createElement('div'); keys.className = 'pz-keys'; let val = '', lock = false;
        const paint = () => cells.forEach((b, i) => b.textContent = val[i] || '');
        const press = k => {
          if (lock) return; audio.sfx('beep');
          if (k === '⌫') val = val.slice(0, -1); else if (val.length < n) val += k; paint();
          if (val.length === n) { lock = true; if (val === String(step.answer)) { audio.sfx('lock'); win(); } else { disp.classList.remove('bad'); void disp.offsetWidth; disp.classList.add('bad'); hint(); setTimeout(() => { val = ''; paint(); lock = false; }, 800); } }
        };
        for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫']) { const b = document.createElement('button'); b.textContent = k; if (!k) b.style.visibility = 'hidden'; b.onclick = () => press(k); keys.append(b); }
        body.append(disp, keys);
        if (DBG.auto) (async () => { if (DBG.wrong) { for (const ch of String(step.answer).split('').reverse().join('')) press(ch); await wait(1.2); } for (const ch of String(step.answer)) press(ch); })();
      }
    });
    box.hidden = true; state.mode = 'idle'; audio.sfx('close');
  }

  // ---------- 来电 ----------
  // {"t":"call","from":"上海临港凯悦酒店","sub":"大堂经理 Spring","hint":"右滑接听"}，可选 kick（顶上的小字）、who 或 photo（头像）
  async function call(step) {
    const box = $('call'), knob = $('callKnob'), track = $('callTrack'), ava = $('callAva'), hint = $('callHint');
    const who = step.who && CAST[step.who], photo = step.photo || (who && who.photo);
    $('callKick').textContent = step.kick === undefined ? '来电' : step.kick;
    $('callFrom').textContent = step.from || (who && who.name) || ''; $('callSub').textContent = step.sub || (who && who.role) || '';
    hint.textContent = step.hint || '右滑接听';
    if (photo && A.img[photo]) { ava.style.backgroundImage = 'url("' + A.img[photo] + '")'; ava.classList.add('photo'); } else { ava.style.backgroundImage = ''; ava.classList.remove('photo'); }
    box.classList.remove('answered', 'out'); knob.style.transform = ''; hint.style.opacity = ''; track.style.setProperty('--k', 0);
    box.hidden = false; state.mode = 'call'; note('call', step.from || ''); mark('ring'); if (step.preload) audio.preload(step.preload);
    // 铃声：每 1.6 秒响一轮，能震动的手机跟着震
    const ring = () => { audio.sfx('phone'); if (navigator.vibrate) try { navigator.vibrate([450, 120, 450]); } catch (e) { } };
    ring(); const ringer = setInterval(ring, 1600 / DBG.speed);
    await new Promise(res => {
      let drag = null, done = false;
      const travel = () => track.clientWidth - knob.offsetWidth - knob.offsetLeft * 2;
      const place = k => { knob.style.transform = 'translateX(' + (k * travel()).toFixed(1) + 'px)'; track.style.setProperty('--k', k.toFixed(3)); hint.style.opacity = Math.max(0, 1 - k * 1.6).toFixed(2); };
      const answer = () => {
        if (done) return; done = true; callAnswer = null;
        knob.classList.remove('drag'); place(1); box.classList.add('answered'); hint.textContent = step.done || '已接通';
        mark('answer'); res();
      };
      callAnswer = answer;
      knob.onpointerdown = e => { if (done) return; e.preventDefault(); try { knob.setPointerCapture(e.pointerId); } catch (err) { } drag = { id: e.pointerId, x0: e.clientX, t: performance.now(), k: 0 }; knob.classList.add('drag'); };
      knob.onpointermove = e => { if (!drag || e.pointerId !== drag.id) return; drag.k = clamp((e.clientX - drag.x0) / Math.max(1, travel()), 0, 1); place(drag.k); };
      knob.onpointerup = knob.onpointercancel = e => {
        if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null;
        const tapped = Math.abs(e.clientX - d.x0) < 8 && performance.now() - d.t < 600 && e.type === 'pointerup';
        if (d.k > .72 || tapped) answer(); else { knob.classList.remove('drag'); place(0); }   // 没滑到头就弹回去
      };
      if (DBG.auto) setTimeout(answer, 600 / DBG.speed);
    });
    clearInterval(ringer); knob.onpointerdown = knob.onpointermove = knob.onpointerup = knob.onpointercancel = null;
    if (navigator.vibrate) try { navigator.vibrate(0); navigator.vibrate(15); } catch (e) { }
    audio.sfx('beep');
    if (step.fast) { await wait(.15); box.classList.add('out'); setTimeout(() => { if (box.classList.contains('out')) box.hidden = true; }, 600 / DBG.speed); state.mode = 'idle'; return; }
    await wait(.45);
    box.classList.add('out'); await wait(.6); box.hidden = true; state.mode = 'idle';
  }

  // ---------- 选择 / 邀请 / 结尾 ----------
  async function choice(step) {
    const box = $('choice'), opts = $('choiceOpts'); opts.textContent = ''; note('choice');
    subText.classList.remove('on'); stageEl.dataset.sub = '0';
    let q = box.querySelector('.q'); if (!q) { q = document.createElement('p'); q.className = 'q'; box.insertBefore(q, opts); } setWrapped(q, step.ask || ''); q.hidden = !step.ask; box.hidden = false;
    const picked = new Promise(res => {
      step.opts.forEach((o, k) => { const b = document.createElement('button'); b.textContent = o.label; b.onclick = () => { audio.sfx('tap'); b.classList.add('picked'); [...opts.children].forEach(c => c !== b && c.classList.add('fadeout')); q.classList.add('fadeout'); setTimeout(() => res(k), 450 / DBG.speed); }; opts.append(b); });
      if (DBG.auto) setTimeout(() => opts.children[clamp(DBG.choice, 0, step.opts.length - 1)].click(), 150);
    });
    // 选项占住屏幕下半截时，字幕和人物卡整体让到选项上方（和 par 一起用、边说边选时才会同时出现）
    const top = box.getBoundingClientRect().top - stageEl.getBoundingClientRect().top;
    stageEl.style.setProperty('--lift', Math.round(H - top + H * .025) + 'px'); stageEl.dataset.choice = '1';
    const i = await picked;
    box.hidden = true; stageEl.dataset.choice = '0'; q.classList.remove('fadeout'); state.flags[step.id || 'choice'] = i; await run(step.opts[i].steps || []);
  }
  async function invite(step) {
    const box = $('invite'), tk = box.querySelector('.ticket');
    $('ivKick').textContent = step.kick || ''; $('ivTitle').textContent = step.title; $('ivDate').textContent = step.date; $('ivPlace').textContent = step.place; setWrapped($('ivBody'), step.body);
    $('ivYes').textContent = step.yes; $('ivNo').textContent = step.no; note('invite');
    for (let round = 0; ; round++) {
      tk.classList.remove('accepted'); box.hidden = false; audio.sfx('paper'); state.mode = 'invite';
      const yes = await new Promise(res => {
        $('ivYes').onclick = () => res(true); $('ivNo').onclick = () => res(false);
        if (DBG.auto && DBG.accept) setTimeout(() => res(DBG.accept === 'yes' || round > 0), 300);
      });
      if (yes) { audio.sfx('stamp'); if (navigator.vibrate) try { navigator.vibrate([20, 40, 30]); } catch (e) { } tk.classList.add('accepted'); await wait(.7); box.hidden = true; state.flags.accepted = true; try { localStorage.setItem('fh_accepted', '1'); } catch (e) { } await run(step.onYes || []); return; }
      audio.sfx('close'); box.hidden = true; await run(step.onNo || []);
      if (step.noAgain) $('ivNo').textContent = step.noAgain;
    }
  }
  async function finalCard(step) {
    $('fnKick').textContent = step.kick || ''; $('fnTitle').textContent = step.title; setWrapped($('fnBody'), step.body || ''); $('fnFoot').textContent = step.foot || '';
    $('final').hidden = false; state.mode = 'final'; note('final'); mark('finalshown'); $('fnAgain').onclick = () => location.reload();
    roam(null); stage.setHappy({ visible: false, instant: true });
    if (step.flash) {
      const flash = async () => {
        if (state.mode !== 'final') return; mark('flash');
        setTimeout(flash, (6000 + Math.random() * 1000) / DBG.speed);   // 两次闪现的起点相隔六到七秒
        stage.noiseU.amt.value = .28; stage.setHappy({ visible: true, instant: true }); await wait(.34);
        stage.setHappy({ visible: false, instant: true }); stage.noiseU.amt.value = .14; await wait(.1); stage.noiseU.amt.value = 0;
      };
      // 结束卡淡入 1.4 秒，淡入完成后约 2 秒第一次闪；之后每隔六七秒一次
      setTimeout(flash, 3400 / DBG.speed);
    }
    await new Promise(() => { });
  }

  // ---------- 擦拭 ----------
  async function wipeStep(step) {
    const c = $('fog'), g = c.getContext('2d'), dpr = Math.min(window.devicePixelRatio || 1, 2); c.width = Math.round(W * dpr * .5); c.height = Math.round(H * dpr * .5); c.hidden = false; c.style.opacity = 1;
    const k = c.width / W, gr = g.createLinearGradient(0, 0, 0, c.height); gr.addColorStop(0, 'rgba(196,212,226,.93)'); gr.addColorStop(1, 'rgba(160,180,198,.96)');
    g.globalCompositeOperation = 'source-over'; g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 900; i++) { g.fillStyle = 'rgba(255,255,255,' + (.03 + Math.random() * .07) + ')'; const r = (2 + Math.random() * 9) * k; g.beginPath(); g.arc(Math.random() * c.width, Math.random() * c.height, r, 0, 7); g.fill(); }
    const GX = 12, GY = 20, grid = new Uint8Array(GX * GY), area = step.area || [0, 0, 1, 1]; let cleared = 0, total = 0, lastS = 0;
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) { const u = (i + .5) / GX, v = (j + .5) / GY; if (u >= area[0] && u <= area[2] && v >= area[1] && v <= area[3]) total++; else grid[j * GX + i] = 2; }
    showPrompt(step.label || '擦去水雾', 'swipe_right'); note('wipe');
    await new Promise(res => {
      wipe = { stroke(x0, y0, x1, y1) {
        g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round'; g.lineWidth = W * .17 * k; g.strokeStyle = 'rgba(0,0,0,.9)'; g.shadowColor = '#000'; g.shadowBlur = W * .05 * k; g.beginPath(); g.moveTo(x0 * k, y0 * k); g.lineTo(x1 * k + .01, y1 * k); g.stroke();
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (W * .05)));
        for (let s = 0; s <= n; s++) { const x = x0 + (x1 - x0) * s / n, y = y0 + (y1 - y0) * s / n;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const i = Math.floor(x / W * GX) + di, j = Math.floor(y / H * GY) + dj; if (i >= 0 && j >= 0 && i < GX && j < GY && grid[j * GX + i] === 0) { grid[j * GX + i] = 1; cleared++; } } }
        const now = performance.now(); if (now - lastS > 260) { lastS = now; audio.sfx('wipe'); }
        if (cleared / total >= (step.clear || .5)) { wipe = null; res(); }
      } };
      if (DBG.auto) setTimeout(() => { wipe = null; res(); }, 200);
    });
    hidePrompt(); c.style.opacity = 0; await wait(.9); c.hidden = true;
  }

  // ---------- 场景 ----------
  const lids = $('lids');
  let feedClock = null;
  function parseTime(s) { const [h, m, x] = s.split(':').map(Number); return h * 3600 + m * 60 + (x || 0); }
  function setFeed(f) {
    $('feed').hidden = !f; $('feedLost').hidden = true; stage.noiseU.scan.value = f ? 1 : 0;
    if (f) { $('feedLabel').textContent = f.label || 'CAM'; $('feedRec').textContent = f.tag || 'REC'; $('feed').dataset.replay = f.tag ? '1' : '0'; feedClock = f.time ? { t: parseTime(f.time), run: f.run !== false, holdOnAct: !!f.holdOnAct } : null; } else feedClock = null;
    setSys(null);
  }
  // 回放画面上的一行系统字（「回放里有人喊了一声：Happy」「回放结束」），text 为空就收起
  function setSys(text) { const el = $('feedSys'); if (!text) { el.hidden = true; return; } el.textContent = text; el.hidden = false; note('sys', text); }
  // 画面定格：happy 让它停在当前姿势；stage 让底图、灰尘、镜头呼吸也停下（噪点照常跳）
  const frozen = { happy: false, stage: false };
  // 它自己待着：眨眼一直有；cam 是回放里冲着镜头摇尾巴，around 是大堂里左右张望。玩家碰不到它
  let roamTimer = 0;
  function roam(mode) {
    clearTimeout(roamTimer); roamTimer = 0; live.hold = null; if (!mode) return;
    const looks = mode === 'cam' ? [[0, .06], [-.22, .1], [0, .02], [.2, .08]] : [[-.85, .06], [0, .04], [.85, .1], [-.45, -.04], [.6, .02]];
    let i = 0;
    const next = () => {
      if (!stage.happy.visible) { roamTimer = 0; return; }
      const r = Math.random();
      if (r < (mode === 'cam' ? .55 : .35)) live.fire('wag', { duration: 2.4 + Math.random() * 1.6 });
      else { live.hold = looks[i++ % looks.length]; if (mode === 'around' && r > .85) live.fire('tilt'); }
      roamTimer = setTimeout(next, (1500 + Math.random() * 1500) / DBG.speed);
    };
    next();
  }
  function tickFeed(dt) {
    if (!feedClock) return; if (feedClock.run) feedClock.t += dt;
    const t = Math.floor(feedClock.t) % 86400, p = n => String(n).padStart(2, '0'); const s = p(Math.floor(t / 3600)) + ':' + p(Math.floor(t / 60) % 60) + ':' + p(t % 60);
    if (s !== feedClock.s) { feedClock.s = s; $('feedTime').textContent = (feedClock.date ? feedClock.date + '  ' : '') + s; }
  }
  async function applyScene(id, o = {}) {
    const sc = STORY.scenes[id]; if (!sc) throw new Error('没有这个场景：' + id);
    state.scene = id; note('scene', id); if (veilCard) { veilCard = false; applyVeil(); }
    roam(null); if (!o.quiet) audio.ambLevel(1, .3);
    await stage.setPlate(A.img[sc.plate], sc.depthMap && A.img[sc.depthMap], { depth: sc.depth, gamma: sc.gamma });
    stage.clearSprites(); stage.clearFx(); setHotspots([]);
    const g = sc.grade || {}; stage.plateUniforms.gain.value.set(...(g.gain || [1, 1, 1])); stage.plateUniforms.sat.value = g.sat === undefined ? 1 : g.sat; stage.plateUniforms.contrast.value = g.contrast === undefined ? 1 : g.contrast; stage.plateUniforms.lift.value = g.lift || 0; stage.plateUniforms.blur.value = 0;
    for (const f of sc.fx || []) stage.addFx(f);
    for (const s of sc.sprites || []) await stage.addSprite(s.id, A.img[s.img], s);
    const hp = sc.happy; stage.setHappy(hp ? { at: hp.at, h: hp.h, z: hp.z, tint: hp.tint || [1, 1, 1], shadow: hp.shadow, visible: !!hp.visible, instant: true } : { visible: false, instant: true });
    if (hp && hp.vigor !== undefined) live.vigor = hp.vigor; state.follow = !!(hp && hp.follow);
    const d = sc.dark; stage.shadeU.dark.value = d ? 1 : 0; if (d) { stage.shadeU.ambient.value = d.ambient === undefined ? .07 : d.ambient; state.torchR = d.radius || .23; stage.shadeU.radius.value = d.torch === false ? .0001 : state.torchR; if (d.tint) stage.shadeU.ambTint.value.set(...d.tint); }
    torch.on = !!(d && d.torch !== false); stage.shadeU.vig.value = sc.vig === undefined ? .55 : sc.vig;
    setFeed(sc.feed || null); if (sc.feed && sc.feed.date && feedClock) feedClock.date = sc.feed.date;
    stage.noiseU.amt.value = 0; stage.view.roll = 0; lookDrag[0] = lookDrag[1] = 0; lookBase[0] = (sc.look || [0, 0])[0]; lookBase[1] = (sc.look || [0, 0])[1];
    dropTween('zoom'); state.sceneZoom = sc.zoom || 1; stage.view.zoomT = state.sceneZoom; stage.view.focusT = (sc.focus || [.5, .5]).slice(); stage.view.par = sc.par === undefined ? .05 : sc.par;
    if (o.snap !== false) { stage.view.zoom = stage.view.zoomT; stage.view.focus = stage.view.focusT.slice(); stage.view.look = [lookBase[0], lookBase[1]]; }
    if (sc.chapter !== undefined) $('chapter').textContent = sc.chapter;
    if (!o.quiet) { audio.setAmb(sc.amb || null); if (sc.music !== undefined) audio.setMusic(sc.music); }
  }
  async function sceneStep(step) {
    const tr = step.transition || 'fade', q = { quiet: !!step.quiet };
    // dark：在黑场后面先把场景摆好（不出声），由后面的 fx fade 把它亮出来；quiet：换场景时不动环境声和配乐
    if (tr === 'dark') { await applyScene(step.id, q); stage.fade.v = stage.fade.t = 0; }
    else if (tr === 'blink') { lids.classList.toggle('slow', !!step.slow); lids.classList.add('shut'); await wait(step.slow ? 1.15 : .3); await applyScene(step.id, q); await wait(.12); lids.classList.remove('shut'); await wait(step.slow ? .9 : .28); }
    else if (tr === 'cut') { await applyScene(step.id, q); stage.fade.v = stage.fade.t = 1; }
    else { stage.fade.k = 4; stage.fade.t = 0; await wait(.55); await applyScene(step.id, q); await wait(.1); stage.fade.k = step.slow ? 1.2 : 2.6; stage.fade.t = 1; await wait(step.slow ? 1.4 : .6); }
  }

  // ---------- 逐步执行 ----------
  async function exec(s) {
    state.step = s;
    switch (s.t) {
      case 'label': note('label', s.name); break;
      case 'card': {
        const el = $('card'); $('cardKick').textContent = s.kick || ''; $('cardTitle').textContent = s.title; $('cardSub').textContent = s.sub || ''; el.classList.remove('out'); el.hidden = false; note('card', s.title); veilCard = true; applyVeil();
        tapGate = performance.now();   // 轻触可以跳过题卡；题卡出现前就按下的那一下不算
        if (s.sfx) audio.sfx(s.sfx); if (s.then) await exec(s.then);
        await Promise.race([wait(s.dur || 2.4), wait(.4).then(() => tapOr(null))]); tapWaiter = null; el.classList.add('out'); await wait(.7); el.hidden = true; break;
      }
      case 'scene': await sceneStep(s); break;
      case 'line': await speak(s); break;
      case 'wait': await wait(s.s || .5); break;
      case 'hush': audio.hush(s.s || 1.5); await wait(s.s || 1.5); break;   // 对讲里的安静：只留底噪，没有字幕
      case 'sfx': audio.sfx(s.name, s.delay || 0); break;
      case 'amb': if (s.level !== undefined) audio.ambLevel(s.level, s.dur || .5); if (s.name !== undefined) audio.setAmb(s.name); break;   // level：底噪调大调小（1 是正常）
      case 'freeze': if (s.happy !== undefined) frozen.happy = !!s.happy; if (s.stage !== undefined) frozen.stage = !!s.stage; note('freeze', frozen.happy ? 'happy' : '', frozen.stage ? 'stage' : ''); break;
      case 'sys': setSys(s.text); break;
      case 'clip': { const d = DBG.auto ? 0 : await audio.playClip(s.id, { fx: s.fx, delay: s.delay || 0, gain: s.gain, dip: s.dip }); mark('clip', s.id, d ? d.toFixed(2) : ''); break; }   // 不出字幕、不压配乐的一段录音（回放里那一声 Happy）；等它开始再往下走
      case 'music': audio.setMusic(s.name); break;
      case 'cam': {
        const v = stage.view;
        if (s.zoom !== undefined) { dropTween('zoom'); if (s.dur) tween(() => v.zoomT, z => v.zoomT = z, s.zoom, s.dur, 'zoom'); else v.zoomT = s.zoom; if (s.hold !== false) state.sceneZoom = s.zoom; }   // dur：慢推，不等它推完
        if (s.focus) v.focusT = s.focus.slice();
        if (s.look) { lookBase[0] = s.look[0]; lookBase[1] = s.look[1]; lookDrag[0] = lookDrag[1] = 0; } if (s.shake) v.shake = s.shake; if (s.roll !== undefined) v.roll = s.roll; if (s.wait) await wait(s.wait); break;
      }
      case 'fx': {
        const jobs = [];
        if (s.glitch !== undefined) { if (s.glitch > 0) audio.sfx(s.glitch >= 1 ? 'static' : 'glitch'); jobs.push(tween(() => stage.noiseU.amt.value, v => stage.noiseU.amt.value = v, s.glitch, s.dur || .25)); }
        if (s.jolt) { stageEl.classList.remove('jolt'); void stageEl.offsetWidth; stageEl.classList.add('jolt'); audio.sfx('glitch'); }
        if (s.lost !== undefined) $('feedLost').hidden = !s.lost;
        if (s.feed !== undefined) setFeed(s.feed || null);
        if (s.feedRun !== undefined && feedClock) feedClock.run = s.feedRun;
        if (s.feedTime && feedClock) feedClock.t = parseTime(s.feedTime);
        if (s.dark !== undefined) jobs.push(tween(() => stage.shadeU.dark.value, v => stage.shadeU.dark.value = v, s.dark, s.dur || .6));
        if (s.torch !== undefined) { torch.on = s.torch; if (s.torch) { torch.tx = torch.x = .5; torch.ty = torch.y = .45; audio.sfx('lock'); } jobs.push(tween(() => stage.shadeU.radius.value, v => stage.shadeU.radius.value = v, s.torch ? (state.torchR || .23) : .0001, s.torch ? .5 : .3)); }
        if (s.ambient !== undefined) jobs.push(tween(() => stage.shadeU.ambient.value, v => stage.shadeU.ambient.value = v, s.ambient, s.dur || .6));
        if (s.blur !== undefined) jobs.push(tween(() => stage.plateUniforms.blur.value, v => stage.plateUniforms.blur.value = v, s.blur, s.dur || .5));
        if (s.fade !== undefined) { stage.fade.k = 1 / Math.max(.08, (s.dur || .6) / 3); stage.fade.t = s.fade; jobs.push(wait(s.dur || .6)); }
        if (s.sprite) { const sp = stage.sprites.get(s.sprite); if (sp && s.opacity !== undefined) jobs.push(tween(() => sp.mat.uniforms.opacity.value, v => sp.mat.uniforms.opacity.value = v, s.opacity, s.dur || .5)); }
        if (s.addSprite) await stage.addSprite(s.addSprite.id, A.img[s.addSprite.img], s.addSprite);
        if (s.removeSprite) stage.removeSprite(s.removeSprite);
        if (s.blink) { lids.classList.add('shut'); await wait(.3); if (s.blink.steps) await run(s.blink.steps); lids.classList.remove('shut'); await wait(.28); }
        if (s.await !== false) await Promise.all(jobs); break;
      }
      case 'happy': {
        if (s.at || s.h || s.tint || s.show !== undefined) stage.setHappy({ at: s.at, h: s.h, tint: s.tint, ...(s.show !== undefined ? { visible: s.show, instant: !!s.instant } : {}) });
        if (s.vigor !== undefined) live.vigor = s.vigor;
        if (s.roam !== undefined) roam(s.roam);
        if (s.look) live.hold = s.look === 'free' ? null : s.look;
        if (s.action) { const d = live.fire(s.action, { intensity: s.intensity, duration: s.duration }); if (s.sfx) audio.sfx(s.sfx); if (s.action === 'ball' && s.sfx !== false) { audio.sfx('squeak'); audio.sfx('thud', .35); } if (s.action === 'sniff') audio.sfx('sniff', 1.2); if (s.action === 'wag') audio.sfx('swish', .3); if (s.wait) await wait(typeof s.wait === 'number' ? s.wait : d || 1); }
        break;
      }
      case 'pet': {
        showPrompt(s.label || '摸摸 Happy 的头', 'tap'); note('pet');
        for (let i = 0; i < (s.count || 1); i++) {
          const side = DBG.auto ? (await wait(.15), 1) : await new Promise(res => { state.petWait = res; }); state.petWait = null;
          live.fire('pet', { side }); audio.sfx('swish'); if (navigator.vibrate) try { navigator.vibrate(10); } catch (e) { }
          if (i === 0) hidePrompt(); await wait(i === (s.count || 1) - 1 ? (s.after || 1.6) : .5);
        }
        hidePrompt(); break;
      }
      case 'act': await act(s); break;
      case 'wipe': await wipeStep(s); break;
      case 'explore': await explore(s); break;
      case 'clue': addClue(s.clue); if (s.toast !== false) toast('线索：' + s.clue.name); audio.sfx('clue'); break;
      case 'toast': toast(s.text); break;
      case 'witness': await witness(s); break;
      case 'call': await call(s); break;
      case 'puzzle': await puzzle(s); break;
      case 'choice': await choice(s); break;
      case 'invite': await invite(s); break;
      case 'final': await finalCard(s); break;
      case 'hud': $('hud').hidden = !s.show; break;
      case 'par': await Promise.all(s.steps.map(exec)); break;
      default: console.warn('未知步骤', s);
    }
  }
  // 题卡后面紧跟着换场景时，等新场景摆好再把叠字和顶栏放出来；否则题卡一收就放
  function sceneNext(steps, i) { for (; i < steps.length; i++) { const t = steps[i].t; if (t === 'scene') return true; if (['label', 'fx', 'wait', 'amb', 'music', 'sfx'].indexOf(t) < 0) return false; } return false; }
  async function run(steps) { for (let i = 0; i < steps.length; i++) { await exec(steps[i]); if (steps[i].t === 'card' && !sceneNext(steps, i + 1)) { veilCard = false; applyVeil(); } } }

  // ---------- 主循环 ----------
  let last = performance.now(), hidden = false;
  document.addEventListener('visibilitychange', () => { hidden = document.hidden; audio.suspend(hidden); last = performance.now(); });
  function loop(ms) {
    requestAnimationFrame(loop); if (hidden) return;
    const dt = Math.min(.05, Math.max(.001, (ms - last) / 1000)); last = ms;
    tickTweens(dt); live.tick(frozen.happy ? 0 : dt);
    const k = 1 - Math.exp(-14 * dt); torch.x += (torch.tx - torch.x) * k; torch.y += (torch.ty - torch.y) * k; stage.shadeU.torch.value.set(torch.x, torch.y);
    if (!ptr && !torch.on) { lookDrag[0] *= Math.exp(-.35 * dt); lookDrag[1] *= Math.exp(-1.4 * dt); }
    stage.view.lookT[0] = clamp(lookBase[0] + lookDrag[0] + (lookBase[2] || 0) + (torch.on ? (torch.x - .5) * 2 : 0), -1, 1); stage.view.lookT[1] = clamp(lookBase[1] + lookDrag[1] + (torch.on ? (torch.y - .5) * .9 : 0), -1, 1);
    stage.frame(frozen.stage ? 0 : dt, live.q, dt); updateHotspots(); tickFeed(dt);
  }
  requestAnimationFrame(loop);

  // ---------- 开场 ----------
  const meta = STORY.meta || {}, flow = STORY.flow || [];
  $('stTitle').textContent = meta.title || '寻找 Happy';   // v3c：开始页只有标题、按钮和一行小字
  window.__fh = { state, stage, live, audio, log, tl, torch, exec, run, STORY, tap: onTap };
  if (meta.cover) { try { await applyScene(meta.cover); stage.fade.v = 0; stage.fade.k = .9; stage.fade.t = meta.coverFade === undefined ? .55 : meta.coverFade; } catch (e) { console.error(e); } }
  // 载入画面淡完再露监控叠字：等它自己的淡出过渡结束（慢机器上计时器会跑在过渡前面），4 秒兜底（万一过渡事件没来）
  { const lo = $('loading'); let off = false; const lift = how => { if (off) return; off = true; mark('veil', how); veilLoad = false; applyVeil(); };
    lo.addEventListener('transitionend', e => { if (e.target === lo && e.propertyName === 'opacity') lift('transitionend'); }); setTimeout(() => lift('timeout'), 4000); }
  stageEl.dataset.state = 'ready'; $('start').hidden = false;
  const begin = async () => {
    if (state.started) return; state.started = true; mark('start');
    await audio.unlock(); audio.sfx('tap'); $('start').classList.add('out'); setTimeout(() => { $('start').hidden = true; }, 900);
    $('hud').hidden = meta.hud === false;
    let from = 0;
    if (DBG.at) { const i = flow.findIndex(s => s.t === 'label' && s.name === DBG.at); if (i >= 0) { from = i; let sc = null, hs = null, fd, cm = null; for (let k = 0; k < i; k++) { if (flow[k].t === 'scene') { sc = flow[k]; hs = null; fd = undefined; cm = null; } if (flow[k].t === 'cam' && (flow[k].zoom !== undefined || flow[k].focus)) cm = flow[k]; if (flow[k].t === 'happy' && flow[k].show !== undefined) hs = flow[k].show; if (flow[k].t === 'fx' && flow[k].feed !== undefined) fd = flow[k].feed; if (flow[k].t === 'hud') $('hud').hidden = !flow[k].show; if (flow[k].t === 'clue') addClue(flow[k].clue); if (flow[k].t === 'explore') flow[k].hotspots.forEach(h => { if (h.clue) addClue({ img: h.prop, ...h.clue }); }); } if (sc) { await applyScene(sc.id); stage.fade.t = 1; if (cm) { if (cm.zoom !== undefined) { stage.view.zoomT = cm.zoom; state.sceneZoom = cm.zoom; } if (cm.focus) stage.view.focusT = cm.focus.slice(); } if (hs !== null) stage.setHappy({ visible: hs, instant: true }); if (fd !== undefined) setFeed(fd || null); } } }
    try { await run(flow.slice(from)); } catch (e) { console.error(e); note('error', e.message); }
  };
  $('stGo').onclick = begin;
  if (DBG.auto) setTimeout(begin, 300);
})();
