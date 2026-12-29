'use strict';
// 把引擎、剧情数据和全部素材打成一个可离线运行的 HTML。只用 Node.js 内置模块。
//   node tools/build.cjs [--story script/story.json] [--out dist/find-happy.html] [--no-lint]
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..');
const at = p => path.isAbsolute(p) ? p : path.join(root, p);
const read = p => fs.readFileSync(at(p), 'utf8');
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const storyPath = arg('--story', 'script/story.json');
const outPath = arg('--out', 'dist/find-happy.html');
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const dataURI = file => 'data:' + MIME[path.extname(file).toLowerCase()] + ';base64,' + fs.readFileSync(file).toString('base64');

// Happy 的深度数据：与 HappyLab.Interaction/build.cjs 相同的采样方式，浏览器只用到角色所在的 224 × 236 个点。
function happyDepth() {
  const d = fs.readFileSync(at('assets_src/happy/hero.npy'));
  assert.equal(d.toString('ascii', 1, 6), 'NUMPY');
  const start = 10 + d.readUInt16LE(8), header = d.toString('ascii', 10, start);
  assert(header.includes("'<f4'") && header.includes('(941, 1672)'), '深度数据应为 941 × 1672 的 float32 数组');
  const out = Buffer.alloc(224 * 236);
  for (let y = 0; y < 236; y++) for (let x = 0; x < 224; x++) {
    const pixel = 4 * y * 1672 + Math.min(1671, 780 + 4 * x);
    out[y * 224 + x] = Math.round(255 * d.readFloatLE(start + pixel * 4));
  }
  return out.toString('base64');
}

function collect(dir, exts) {
  const out = {}, full = at(dir);
  if (!fs.existsSync(full)) return out;
  for (const f of fs.readdirSync(full).sort()) {
    const ext = path.extname(f).toLowerCase();
    if (exts.includes(ext)) out[path.basename(f, ext)] = path.join(full, f);
  }
  return out;
}

// ---- 文案检查（tools/lint_copy.py）：有错误就不出包；--no-lint 可以临时跳过 ----
if (process.argv.includes('--no-lint')) console.log('跳过文案检查（--no-lint）');
else {
  const r = require('node:child_process').spawnSync('python3', [at('tools/lint_copy.py'), '--story', at(storyPath), '--quiet'], { encoding: 'utf8' });
  if (r.error) console.warn('提示：没能运行文案检查（' + r.error.message + '），先照常打包。');
  else {
    process.stdout.write(r.stdout); if (r.stderr) process.stderr.write(r.stderr);
    if (r.status !== 0) { console.error('文案检查没通过，未生成。修好上面的错误，或加 --no-lint 临时跳过。'); process.exit(1); }
  }
}

const story = JSON.parse(read(storyPath));
const imgFiles = collect('assets/img', ['.webp', '.png', '.jpg', '.jpeg']);
const voFiles = collect('assets/vo', ['.mp3']);
// 配乐：assets/music/USE_TRACK.txt 存在时才打包乐曲文件（m_case 主循环，m_end 接受邀请之后的循环，可缺），引擎自动放文件；
// 没有这个标记就只用 audio.js 程序合成的配乐。换配乐的做法：放好文件、加上标记、重新打包。
const MUSIC_KEYS = ['m_case', 'm_end'];
const musicFiles = fs.existsSync(at('assets/music/USE_TRACK.txt')) ? collect('assets/music', ['.mp3']) : {};

// ---- 校验：剧情里引用的图片、配音都要存在 ----
const usedImg = new Set(), usedVo = new Set(), problems = [];
(function walk(o, key) {
  if (Array.isArray(o)) return o.forEach(v => walk(v, key));
  if (!o || typeof o !== 'object') return;
  for (const [k, v] of Object.entries(o)) {
    if (['plate', 'depthMap', 'prop', 'img', 'photo', 'thumb'].includes(k) && typeof v === 'string') usedImg.add(v);
    walk(v, k);
  }
  // 旁白（kind narr）只显示文字，没有配音；clip 是不出字幕的一段录音（回放里那一声 Happy）
  if (o.t === 'line' && o.id && o.kind !== 'narr') usedVo.add(o.id);
  if (o.text && o.id && (o.kind || key === 'lines') && o.kind !== 'narr') usedVo.add(o.id);
  if (o.t === 'clip' && o.id) usedVo.add(o.id);
})(story);
// 头像还没到时先用名字首字代替（引擎会自动退回），只提示不拦；其余图片缺了就是错误
const photos = new Set(Object.values(story.cast || {}).map(c => c.photo).filter(Boolean)), pendingImg = [];
for (const k of usedImg) if (!imgFiles[k]) (photos.has(k) ? pendingImg : problems).push(photos.has(k) ? k : '缺图片：' + k);
const missingVo = [...usedVo].filter(k => !voFiles[k]);

const assets = {
  img: Object.fromEntries(Object.entries(imgFiles).filter(([k]) => usedImg.has(k) || k.startsWith('ui_')).map(([k, f]) => [k, dataURI(f)])),
  vo: Object.fromEntries(Object.entries(voFiles).filter(([k]) => usedVo.has(k)).map(([k, f]) => [k, fs.readFileSync(f).toString('base64')])),
  music: Object.fromEntries(Object.entries(musicFiles).filter(([k]) => MUSIC_KEYS.includes(k)).map(([k, f]) => [k, fs.readFileSync(f).toString('base64')])),
  happy: {
    depth: happyDepth(),
    fur: dataURI(at('assets_src/happy/hero.png')),
    tail: dataURI(at('assets_src/happy/tail.png')),
    tailMask: dataURI(at('assets_src/happy/tail-mask.png'))
  }
};

const engine = ['src/happy-rig.js', 'src/happy-live.js', 'src/stage.js', 'src/audio.js'].map(read).join('\n;\n');   // v3 去掉了蓝球和饼干（happy-toys.js 不再打包）
const vendor = '/*' + read('vendor/three-LICENSE.txt') + '*/\n' + read('vendor/three.js');
// 配音指导只在制作时用，不进成品
const runtimeStory = JSON.parse(JSON.stringify(story, (k, v) => (k === 'voices' || k === 'say' || k === 'tone' || k === 'ttsRate' || k === 'ttsTone' || k === 'ttsContext' || k === 'maxPause') ? undefined : v));
const data = 'window.FH_STORY=' + JSON.stringify(runtimeStory) + ';\nwindow.FH_ASSETS=' + JSON.stringify(assets) + ';';
const parts = {
  '@TITLE@': story.meta && story.meta.title || '寻找 Happy',
  '@CSS@': read('src/style.css'), '@VENDOR@': vendor, '@ENGINE@': engine, '@DATA@': data, '@MAIN@': read('src/game.js')
};
let page = read('src/page.template.html');
for (const [key, value] of Object.entries(parts)) {
  assert(page.includes(key), '模板缺少 ' + key);
  if (key !== '@TITLE@' && key !== '@CSS@') assert(!/<\/script/i.test(value), key + ' 中包含未转义的 </script');
  page = page.replace(key, () => value);
}
// ---- 已作废的人名：成品里任何位置（剧情数据、属性、注释、配音指令）都不许出现，出现就不出包。名单和 tools/lint_copy.py 的 BANNED_NAMES 一致 ----
const BANNED_NAMES = ['周师傅', '周小麦', '陈墨', '林远'];
// 员工称呼玩家一律「金大牙先生」，旧称呼也不许留在成品里
const BANNED_PHRASES = ['金大牙叔叔'];
const bannedHits = [];
for (const name of BANNED_NAMES.concat(BANNED_PHRASES)) for (let i = page.indexOf(name); i >= 0; i = page.indexOf(name, i + 1)) bannedHits.push('「' + name + '」 第 ' + i + ' 字符处：' + page.slice(Math.max(0, i - 24), i + name.length + 24).replace(/\s+/g, ' '));
if (bannedHits.length) { console.error('成品里出现了已作废的人名，未生成：\n  ' + bannedHits.join('\n  ')); process.exit(1); }
fs.mkdirSync(path.dirname(at(outPath)), { recursive: true });
fs.writeFileSync(at(outPath), page);

const mb = n => (n / 1048576).toFixed(2) + ' MB';
const sum = o => Object.values(o).reduce((a, s) => a + s.length, 0);
console.log('已生成 ' + outPath + '  ' + mb(Buffer.byteLength(page)));
console.log('  图片 ' + Object.keys(assets.img).length + ' 张 ' + mb(sum(assets.img)) + '；配音 ' + Object.keys(assets.vo).length + ' 条 ' + mb(sum(assets.vo)) +
  '；配乐 ' + (Object.keys(assets.music).join(' ') || '程序合成') + ' ' + mb(sum(assets.music)) + '；Happy ' + mb(sum(assets.happy)) + '；引擎与库 ' + mb(vendor.length + engine.length + parts['@MAIN@'].length));
if (missingVo.length) console.log('  提示：' + missingVo.length + ' 段配音还没有文件（' + missingVo.join(' ') + '），运行时按字数估时静音播放。');
if (pendingImg.length) console.log('  提示：头像还没有文件（' + pendingImg.join(' ') + '），先用名字首字代替。');
if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
if (Buffer.byteLength(page) > 20 * 1048576) { console.error('超过 GI 的 20 MB 上限。'); process.exitCode = 1; }
