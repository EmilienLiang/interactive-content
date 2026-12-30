// 素材：打包脚本把图片、声音、json、bin 写进 window.HD_ASSETS，这里按键名取。缺素材时给占位图，不报错。
(function () {
  'use strict';
  const Game = window.Game, D = Object.assign({ img: {}, audio: {}, json: {}, bin: {} }, window.HD_ASSETS), pics = {}, ph = {};
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function placeholder(key) {
    if (ph[key]) return ph[key];
    const big = /^bg_/.test(key), w = big ? 390 : 200, h = big ? 844 : 200;
    let hue = 0; for (const c of String(key)) hue = (hue * 31 + c.charCodeAt(0)) % 360;
    const name = Game.debug.labels ? '<text x="50%" y="' + (big ? 200 : 104) + '" text-anchor="middle" font-family="sans-serif" font-size="' + (big ? 18 : 24) + '" fill="#7a7268">' + esc(key) + '</text>' : '';
    const body = big ? '<rect width="390" height="844" fill="hsl(' + hue + ',22%,88%)"/><rect y="560" width="390" height="284" fill="hsl(' + hue + ',18%,80%)"/>'
      : '<rect x="6" y="6" width="188" height="188" rx="18" fill="hsl(' + hue + ',24%,84%)" stroke="#a79f92" stroke-width="3" stroke-dasharray="9 7"/>';
    return ph[key] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' + body + name + '</svg>');
  }
  Game.assets = {
    has: key => !!(D.img[key] || D.audio[key] || D.json[key] || D.bin[key]),
    img: key => D.img[key] || placeholder(key),
    // 解码好的 <img>，同一个键名只解码一次
    image(key) {
      return pics[key] || (pics[key] = new Promise(resolve => {
        const im = new Image(); im.draggable = false;
        im.onload = () => (im.decode ? im.decode().catch(() => { }) : Promise.resolve()).then(() => resolve(im));
        im.onerror = () => { console.warn('图片解码失败：' + key); resolve(im); };
        im.src = Game.assets.img(key);
      }));
    },
    json: key => D.json[key] || null,
    audio: key => D.audio[key] || null,          // base64
    audioKeys: () => Object.keys(D.audio),
    bin(key) { return D.bin[key] ? Game.assets.bytes(D.bin[key]) : null; },   // ArrayBuffer
    bytes(b64) { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; },
    preload: keys => Promise.all((keys || []).map(k => D.audio[k] ? Game.audio.load(k) : Game.assets.image(k)))
  };

  // ---------- 文字 ----------
  const C = window.HD_CONTENT || {}, texts = {};
  for (const id in C) Object.assign(texts, C[id].text);
  const fill = (s, vars) => vars ? String(s).replace(/\{(\w+)\}/g, (m, k) => k in vars ? vars[k] : m) : s;
  Game.text = (slot, vars) => {
    const v = texts[slot];
    if (v == null) { console.warn('没有这个文字槽位：' + slot); return '〔' + slot + '〕'; }
    return Array.isArray(v) ? v.map(s => fill(s, vars)) : fill(v, vars);
  };
  Game.tune = id => (C[id] && C[id].tune) || {};
})();
