'use strict';
// 文案检查：content/*.json 的槽位有没有缺、和最终文案是否逐字一致、有没有禁用符号、环节程序里有没有写死的中文。
//   node tools/lint_copy.cjs             检查
//   node tools/lint_copy.cjs --fill      把 script/final_v1.md 的文字填进 content/*.json（只改 text，不动 tune）
//   node tools/lint_copy.cjs --fill S3   只填一个环节
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..'), at = p => path.join(root, p), IDS = ['T', 'S0', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'E', 'G'];
const FINAL = at('script/final_v1.md'), OUTLINE = at('script/outline_v1.md');

// 分镜里列出的全部槽位编号
function outlineSlots() { return [...fs.readFileSync(OUTLINE, 'utf8').matchAll(/^\d+\.\s+((?:T|G|E|S\d)\.[\w.]+)(?:\s|$)/gm)].map(m => m[1]); }

// 最终文案：[编号] 文字；多条的在编号下分行写「1. 文字」。选择题里的「题干：」和「（Happy 选了这一项）」是制作说明，不上屏
function finalCopy() {
  if (!fs.existsSync(FINAL)) return null;
  const out = {}; let cur = null;
  for (const line of fs.readFileSync(FINAL, 'utf8').split(/\r?\n/)) {
    const m = /^\[((?:T|G|E|S\d)\.[\w.]+)\]\s*(.*)$/.exec(line), n = /^(\d+)\.\s+(.*)$/.exec(line);
    if (m) { cur = m[1]; if (out[cur] !== undefined) throw Error('最终文案里槽位重复：' + cur); const t = m[2].trim(); out[cur] = t === '（空）' ? '' : t || []; }
    else if (n && Array.isArray(out[cur])) { let t = n[2].trim(); if (/^S4\.q\d$/.test(cur)) t = t.replace(/^题干：/, '').replace(/（Happy 选了这一项）$/, ''); out[cur].push(t); }
    else if (line.trim()) cur = null;
  }
  return out;
}
const read = id => { const f = at('content/' + id + '.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; };
const BAD = /[·•・\-‐‑‒–—―－]/;

function fill(only) {
  const copy = finalCopy(); if (!copy) throw Error('还没有 script/final_v1.md');
  for (const id of IDS) {
    if (only && id !== only) continue;
    const old = read(id) || { text: {}, tune: {} }, text = {};
    for (const k in copy) if (k.split('.')[0] === id) text[k] = copy[k];
    fs.writeFileSync(at('content/' + id + '.json'), JSON.stringify({ text, tune: old.tune || {} }, null, 2) + '\n');
  }
}

function lint() {
  const errors = [], warns = [], copy = finalCopy(), need = new Set(outlineSlots()), seen = new Set();
  for (const id of IDS) {
    const c = read(id); if (!c) { errors.push('缺少 content/' + id + '.json'); continue; }
    for (const [k, v] of Object.entries(c.text || {})) {
      seen.add(k); if (k.split('.')[0] !== id) errors.push(k + ' 放错了文件（content/' + id + '.json）');
      if (!need.has(k)) errors.push(k + ' 不在分镜的槽位表里');
      for (const s of [].concat(v)) { const b = BAD.exec(s); if (b) errors.push(k + ' 出现禁用符号「' + b[0] + '」：' + s); }
      if (copy) { if (copy[k] === undefined) errors.push(k + ' 在最终文案里没有'); else if (JSON.stringify(copy[k]) !== JSON.stringify(v)) errors.push(k + ' 和最终文案不一致\n      文案：' + JSON.stringify(copy[k]) + '\n      数据：' + JSON.stringify(v)); }
    }
  }
  for (const k of need) { if (!seen.has(k)) errors.push('内容数据缺槽位 ' + k); if (copy && copy[k] === undefined) errors.push('最终文案缺槽位 ' + k); }
  for (const id of IDS) {      // 环节程序里写死的中文（注释和 console 不算）
    const f = at('src/scenes/' + id + '/scene.js'); if (!fs.existsSync(f)) continue;
    fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, '')).split('\n').forEach((l, i) => {
      l = l.replace(/(^|[\s;{}),])\/\/.*$/, '$1'); if (/[\u4e00-\u9fff]/.test(l) && !/console\./.test(l)) warns.push('src/scenes/' + id + '/scene.js 第 ' + (i + 1) + ' 行有写死的中文：' + l.trim().slice(0, 60));
    });
  }
  return { errors, warns, slots: need.size, hasFinal: !!copy };
}
module.exports = { lint, fill, IDS };

if (require.main === module) {
  const i = process.argv.indexOf('--fill'); if (i > 0) { fill(process.argv[i + 1]); console.log('已按最终文案填好内容数据。'); }
  const r = lint();
  r.warns.forEach(w => console.log('提醒：' + w)); r.errors.forEach(e => console.log('错误：' + e));
  console.log('槽位 ' + r.slots + ' 个，错误 ' + r.errors.length + ' 处，提醒 ' + r.warns.length + ' 处' + (r.hasFinal ? '' : '（还没有最终文案，只查了槽位和禁用符号）'));
  process.exitCode = r.errors.length ? 1 : 0;
}
