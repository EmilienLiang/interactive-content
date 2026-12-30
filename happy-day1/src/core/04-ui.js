// 公共界面：舞台缩放、背景、常驻界面、旁白、提示、气泡、通知、印章、爪印、转场幕布。坐标都是 390 × 844 的设计像素。
(function () {
  'use strict';
  const Game = window.Game, el = Game.el, T = Game.time, A = Game.assets, $ = s => document.querySelector(s);
  const stage = $('#stage'), plateBox = $('#plate'), backdrop = $('#backdrop'), hud = $('#hud'), overlay = $('#overlay'), veil = $('#veil'), canvas = $('#happy');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), UI = Game.ui = { stage, canvas, scale: 1 };

  // 交互继续使用 390 × 844 的坐标。竖屏把舞台和相机拓展到整个可视区。
  const onResize = new Set();
  function layout() {
    const vv = window.visualViewport, w = vv?.width || innerWidth, h = vv?.height || innerHeight;
    if (!w || !h) return;
    const portrait = w <= h, css = getComputedStyle(stage);
    const safe = edge => portrait ? parseFloat(css.getPropertyValue('--safe-' + edge)) || 0 : 0;
    const top = safe('top'), bottom = safe('bottom');
    const s = Math.min(w / Game.W, (h - top - bottom) / Game.H);
    if (s <= 0) return;
    UI.scale = s; UI.x = (w - Game.W * s) / 2; UI.y = (h - Game.H * s + top - bottom) / 2;
    const side = portrait ? Math.max(0,UI.x/s) : 0, up = portrait ? Math.max(0,UI.y/s) : 0;
    const down = portrait ? Math.max(0,h/s - Game.H - up) : 0;
    UI.view = { width: Game.W + 2*side, height: Game.H + up + down, side, up };
    stage.classList.toggle('portrait', portrait);
    stage.classList.toggle('extend', side > 42.375 || up > .01 || down > .01);
    for (const [key,value] of Object.entries({side,up,down})) stage.style.setProperty('--' + key, value + 'px');
    stage.style.width = UI.view.width + 'px'; stage.style.height = UI.view.height + 'px';
    stage.style.transform = 'translate(' + (portrait ? 0 : UI.x) + 'px,' + (portrait ? 0 : UI.y) + 'px) scale(' + s + ')';
    onResize.forEach(f => f());
  }
  UI.onResize = f => { onResize.add(f); f(); };
  UI.pixelRatio = () => Math.min(3, (window.devicePixelRatio || 1) * UI.scale);
  window.addEventListener('resize', layout); window.addEventListener('orientationchange', () => setTimeout(layout, 200));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', layout);
  layout();
  UI.toStage = e => ({ x: (e.clientX - UI.x) / UI.scale, y: (e.clientY - UI.y) / UI.scale });
  // 禁止页面滚动、双指缩放、双击缩放、长按菜单
  document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  for (const t of ['gesturestart', 'dblclick', 'contextmenu', 'dragstart', 'selectstart']) document.addEventListener(t, e => e.preventDefault());

  // ---------- 背景图 ----------
  // 原图按设计高度显示，超出 9:16 的部分只延展最外围，桌面、门和道具保持对齐。
  UI.scenery = (parent, cls, src) => {
    const node = el('div', 'scenery ' + cls, parent);
    node.style.borderImageSource = 'url("' + src + '")';
    return node;
  };
  let plateNo = 0;
  UI.plate = async (key, o) => {
    const no = ++plateNo, image = key ? await A.image(key) : null;
    if (no !== plateNo) return;
    const old = [...plateBox.children], fade = o && o.fade;
    const im = image && UI.scenery(plateBox, 'plate-img', image.src);
    if (im) { if (fade) { im.style.opacity = 0; T.tween(fade, k => { im.style.opacity = k; }, 'linear').then(() => old.forEach(n => n.remove())); } }
    if (!im || !fade) old.forEach(n => n.remove());
    // 舞台四周：把背景图缩到很小再放大，得到一块柔和的同色底
    let url = '';
    if (image) try { const c = document.createElement('canvas'); c.width = 13; c.height = 28; c.getContext('2d').drawImage(image, 0, 0, 13, 28); url = 'url(' + c.toDataURL() + ')'; } catch (e) { }
    if (no === plateNo) backdrop.style.backgroundImage = url;
  };

  // 舞台以外的底色，盖在背景图的延伸上面
  const around = el('div', 'around'); backdrop.after(around);
  UI.surround = (css, ms) => { around.style.transition = 'opacity ' + (ms == null ? 400 : ms) / T.speed + 'ms'; if (css) around.style.background = css; around.style.opacity = css ? 1 : 0; };

  // ---------- 常驻界面 ----------
  const clockEl = el('div', 'clock', hud), thumb = el('div', 'thumb', hud), thumbImg = el('img', '', el('div', 'thumb-photo', thumb));
  el('i', '', thumb); el('i', '', thumb); clockEl.hidden = thumb.hidden = true;
  let clockStop = null, clockVal = null;
  const mins = s => { const m = /^(\d+):(\d+)$/.exec(s); return m ? m[1] * 60 + +m[2] : null; }, show = m => Math.floor(m / 60) + ':' + String(Math.round(m) % 60).padStart(2, '0');
  UI.clock = str => {
    if (clockStop) clockStop();
    if (str == null) { clockEl.hidden = true; clockVal = null; return; }
    const from = clockVal, to = mins(str); clockVal = to; 
    if (from == null || to == null || to <= from || clockEl.hidden) { clockEl.hidden = false; clockEl.textContent = str; return; }
    const t0 = T.now; clockStop = T.frame(() => { const k = Math.min(1, (T.now - t0) / 900); clockEl.textContent = k < 1 ? show(Math.floor(from + (to - from) * Game.EASE.inOut(k))) : str; if (k >= 1) return false; });
  };
  UI.badge = {
    photo: null,
    rect: { x: 334, y: 12, w: 42, h: 56 },          // 缩略图在舞台上的位置，工牌飞过去时用
    set(url) { this.photo = url; thumbImg.src = url; },
    show() { if (this.photo && thumb.hidden) { thumb.hidden = false; thumb.classList.remove('pop'); void thumb.offsetWidth; thumb.classList.add('pop'); } },
    hide() { thumb.hidden = true; }
  };
  UI.hudVisible = v => { hud.hidden = !v; };

  // 等玩家的地方都不设时限：只有环节被中止时才会断开
  const forever = signal => new Promise((_, no) => { const f = () => no(new DOMException('环节已结束', 'AbortError')); if (signal) signal.aborted ? f() : signal.addEventListener('abort', f, { once: true }); });

  // ---------- 旁白：一直等玩家点，只有自动模式下才自己走 ----------
  UI.narrate = async (text, signal) => {
    const box = el('div', 'narr', overlay); box.dataset.modal = '1'; const card = el('div', 'narr-card', box); el('p', '', card, text); el('i', 'next', card);
    let tap; const tapped = new Promise(r => tap = r), t0 = T.now;
    box.addEventListener('click', () => { if (T.now - t0 > 350) tap(); });
    try { await Promise.race([tapped, Game.debug.auto ? T.wait(clamp(1500 + text.length * 135, 3200, 7000), signal) : forever(signal)]); }
    finally { box.classList.add('bye'); setTimeout(() => box.remove(), 220); }
  };

  // 折行之后把气泡收窄到最长那一行的宽度
  function fit(span) {
    const r = document.createRange(); r.selectNodeContents(span); const rows = [...r.getClientRects()]; if (rows.length < 2) return;
    const s = getComputedStyle(span), w = Math.max(...rows.map(q => q.width)) / (span.getBoundingClientRect().width / span.offsetWidth || 1);
    span.style.width = Math.ceil(w + parseFloat(s.paddingLeft) + parseFloat(s.paddingRight) + 1) + 'px';
  }

  // ---------- 操作提示 ----------
  const FINGER = '<svg viewBox="0 0 48 56"><path d="M17 52c-4-5-9-13-12-18-2-4 2-7 5-4l6 6V9a4 4 0 0 1 8 0v16l1-1a4 4 0 0 1 7 1l1 1a4 4 0 0 1 6 2 4 4 0 0 1 5 4v10c0 5-3 9-4 11z" fill="#fffdf8" stroke="#2b2723" stroke-width="2.4" stroke-linejoin="round"/></svg>';
  let hintEl = null, fingerEl = null;
  UI.hideHint = () => { for (const n of [hintEl, fingerEl]) if (n) { n.classList.add('bye'); setTimeout(() => n.remove(), 220); } hintEl = fingerEl = null; };
  // o: {y 提示条的纵坐标, finger: 'tap'|'hold'|'up'|'side'|'rub', at: {x, y} 手指位置}。text 传 null 就只出手指
  UI.hint = (text, o) => {
    UI.hideHint(); o = o || {};
    if (text) { hintEl = el('div', 'hint', overlay); el('span', '', hintEl, text); hintEl.style.top = (o.y == null ? 790 : o.y) + 'px'; }
    if (o.finger) { const p = o.at || { x: 195, y: 600 }; fingerEl = el('div', 'finger ' + o.finger, overlay); fingerEl.innerHTML = FINGER; fingerEl.style.left = p.x + 'px'; fingerEl.style.top = p.y + 'px'; }
  };

  // ---------- 气泡 ----------
  const speech = {};
  function say(kind, text, y, ms, signal, until) {
    if (speech[kind]) speech[kind].remove();
    const b = speech[kind] = el('div', 'say ' + kind, overlay); el('span', '', b, text); b.style.top = y + 'px'; fit(b.firstChild);
    return (async () => { try { await T.wait(ms, signal); if (until) await until(); } finally { b.classList.add('bye'); setTimeout(() => b.remove(), 240); if (speech[kind] === b) speech[kind] = null; } })();
  }
  UI.youSay = (text, o, signal) => say('you', text, o && o.y || 676, o && o.ms || clamp(800 + text.length * 120, 1500, 4000), signal);
  UI.bossSay = (text, o, signal, until) => say('boss', text, o && o.y || 96, o && o.ms || clamp(900 + text.length * 150, 1800, 5000), signal, until);

  // Happy 叫声的小字，跟着它的头走
  UI.woof = (text, happy, ms, signal) => {
    if (!text) return;
    const b = el('div', 'woof', overlay), t0 = T.now, tilt = (Math.random() * 14 - 7).toFixed(1); el('span', '', b, text); b.style.setProperty('--tilt', tilt + 'deg');
    let side = 0;
    const end = () => b.remove(), stop = T.frame(() => {
      if (T.now - t0 > ms) { end(); return false; }
      let r; try { r = happy.rect(); } catch (e) { } if (!r) r = { x: 145, y: 400, w: 100, h: 100 };
      if (!side) side = r.x + r.w / 2 > 230 ? -1 : 1;
      const w = b.offsetWidth, x = side > 0 ? r.x + r.w * .74 : r.x + r.w * .2 - w;
      b.style.left = clamp(x, 8, Game.W - w - 8) + 'px'; b.style.top = clamp(r.y - 14, 60, Game.H - 60) + 'px';
      if (T.now - t0 > ms - 160) b.classList.add('bye');
    }, signal);
    if (signal) signal.addEventListener('abort', () => { stop(); end(); }, { once: true });
  };

  // ---------- 通知：要玩家点一下才走的，默认从底部升上来，和旁白卡片同一个位置，手指够得着；不用点的从顶部滑下来 ----------
  // o: {from 来源, ms 停留时间（0 表示一直在）, y 给了就按这个高度放在上面, center 出现在画面正中间, wait 流程在等玩家看这条, mark 传 false 就不画小三角（环节自己另外画示意时用）}。返回 {el, tapped, close()}，tapped 在被点时得到 true、自己收起时得到 false
  // wait 为 true 时不设时限，点屏幕任意处都算看过，右下角有和旁白一样的小三角，每隔 nudge 毫秒（默认 4000）轻轻晃一下；自动模式下很快自己收起
  UI.notice = (body, o, signal) => {
    o = o || {}; const hold = o.wait ? el('div', 'notice-wait', overlay) : null, low = o.wait && !o.center && o.y == null, n = el('div', 'notice' + (o.center ? ' center' : low ? ' low' : ''), hold || overlay), t0 = T.now; if (!o.center && !low) n.style.top = (o.y == null ? 14 : o.y) + 'px';
    if (o.from) el('b', '', n, o.from); el('p', '', n, body); if (hold) { hold.dataset.modal = '1'; if (o.mark !== false) el('i', 'next', n); }
    let fin; const tapped = new Promise(r => fin = r), close = v => { if (n.dataset.off) return; n.dataset.off = 1; n.classList.remove('nudge'); n.classList.add('bye'); if (hold) hold.style.pointerEvents = 'none'; setTimeout(() => (hold || n).remove(), 320); fin(!!v); };
    (hold || n).addEventListener('click', () => { if (!hold || T.now - t0 > 350) close(true); });
    if (hold) (async () => { for (; ;) { await T.wait(o.nudge || 4000, signal); if (n.dataset.off) return; n.classList.remove('nudge'); void n.offsetWidth; n.classList.add('nudge'); } })().catch(() => { });
    const ms = hold ? (Game.debug.auto ? 1200 : 0) : o.ms == null ? clamp(1400 + body.length * 90, 2400, 5000) : o.ms;
    if (ms) T.wait(ms, signal).then(() => close(false), () => close(false)); else if (signal) signal.addEventListener('abort', () => close(false), { once: true });
    return { el: n, tapped, close: () => close(false) };
  };

  // ---------- 印章和爪印 ----------
  (function grain() {          // 印章的斑驳纹理，只画一次
    const c = document.createElement('canvas'); c.width = c.height = 180; const g = c.getContext('2d'); g.fillRect(0, 0, 180, 180); g.globalCompositeOperation = 'destination-out';
    let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 900; i++) { g.globalAlpha = .25 + r() * .6; g.beginPath(); g.arc(r() * 180, r() * 180, .3 + r() * r() * 1.7, 0, 7); g.fill(); }
    document.documentElement.style.setProperty('--grain', 'url(' + c.toDataURL() + ')');
  })();
  // 往 parent 上盖一个章。o: {x, y 章的中心（相对 parent）, rot 角度, size 字号, round 圆章}
  UI.stamp = (parent, text, o) => {
    o = o || {}; const s = el('div', 'stamp' + (o.round ? ' round' : ''), parent); el('span', '', s, text);
    s.style.cssText = 'left:' + (o.x || 0) + 'px;top:' + (o.y || 0) + 'px;font-size:' + (o.size || 26) + 'px;--rot:' + (o.rot == null ? -10 : o.rot) + 'deg'; return s;
  };
  const PAW = '<svg viewBox="0 0 100 100" fill="currentColor"><path d="M50 47c-13 0-27 15-27 28 0 9 7 13 14 12 5-1 9-2 13-2s8 1 13 2c7 1 14-3 14-12 0-13-14-28-27-28z"/><ellipse cx="17" cy="47" rx="9.5" ry="12.5" transform="rotate(-24 17 47)"/><ellipse cx="37" cy="26" rx="10" ry="14" transform="rotate(-7 37 26)"/><ellipse cx="63" cy="26" rx="10" ry="14" transform="rotate(7 63 26)"/><ellipse cx="83" cy="47" rx="9.5" ry="12.5" transform="rotate(24 83 47)"/></svg>';
  // 往 parent 上按一个红爪印。有 paw_red 素材时用图，没有时用画的
  UI.paw = (parent, o) => {
    o = o || {}; const p = el('div', 'paw', parent), s = o.size || 44; if (A.has('paw_red')) el('img', '', p).src = A.img('paw_red'); else p.innerHTML = PAW;
    p.style.cssText = 'left:' + (o.x || 0) + 'px;top:' + (o.y || 0) + 'px;width:' + s + 'px;height:' + s + 'px;--rot:' + (o.rot == null ? -8 : o.rot) + 'deg'; return p;
  };

  // ---------- 转场：幕布以 Happy 为圆心收拢，再打开 ----------
  const veilPaw = el('div', 'veil-paw', veil); veilPaw.innerHTML = PAW;
  function hole(r, c) { const m = r <= 0 ? 'none' : 'radial-gradient(circle at ' + c.x + 'px ' + c.y + 'px,transparent ' + r.toFixed(1) + 'px,#000 ' + (r + 1.2).toFixed(1) + 'px)'; veil.style.webkitMaskImage = m; veil.style.maskImage = m; }
  const center = p => ({ x: UI.x + (p ? p.x : 195) * UI.scale, y: UI.y + (p ? p.y : 422) * UI.scale }), full = c => Math.hypot(Math.max(c.x, innerWidth - c.x), Math.max(c.y, innerHeight - c.y)) + 4;
  UI.closeVeil = async p => { const c = center(p), R = full(c); veil.hidden = false; veil.classList.remove('shut'); await T.tween(420, k => hole(R * (1 - k), c), 'inOut'); hole(0); veil.classList.add('shut'); };
  UI.openVeil = async p => { const c = center(p), R = full(c); veil.classList.remove('shut'); await T.tween(480, k => hole(Math.max(.01, R * k), c), 'inOut'); veil.hidden = true; };

  // 换环节时把上一环节留下的东西清掉
  UI.clear = () => { stage.classList.remove('wide'); UI.hideHint(); overlay.textContent = ''; for (const k in speech) speech[k] = null; };
})();
