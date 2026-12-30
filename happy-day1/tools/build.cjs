'use strict';
// 把程序、内容数据和全部素材打成一个可以离线打开的网页：node tools/build.cjs [--out dist/别的名字.html]
// 只用 Node.js 自带模块。素材按文件名（不含扩展名）作键名，同名会报错。没有任何程序用到的素材和姿势不打进成品，会列出来。
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { lint, IDS } = require('./lint_copy.cjs');
const root = path.join(__dirname, '..'), at = p => path.join(root, p), read = p => fs.readFileSync(at(p), 'utf8');
const oi = process.argv.indexOf('--out'), out = oi > 0 ? process.argv[oi + 1] : 'dist/happy-day1.html';
const IMG = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' }, SND = ['.mp3', '.m4a', '.wav'];
const problems = [], notes = [];

function walk(dir) {
  const full = at(dir); if (!fs.existsSync(full)) return [];
  return fs.readdirSync(full, { withFileTypes: true }).filter(e => !e.name.startsWith('.')).sort((a, b) => a.name < b.name ? -1 : 1).flatMap(e => e.isDirectory() ? walk(dir + '/' + e.name) : [dir + '/' + e.name]);
}

// ---------- 哪些素材有人用 ----------
const isJs = f => f.endsWith('.js'), sceneIds = IDS.filter(id => id !== 'G'), userSrc = [...walk('src/core'), ...sceneIds.map(id => 'src/scenes/' + id + '/scene.js')].filter(isJs).map(read).join('\n');
const tunes = {}; for (const id of sceneIds) tunes[id] = JSON.parse(read('content/' + id + '.json')).tune || {};
const quoted = new Set([...[...userSrc.matchAll(/(['"`])([\w]+)\1/g)].map(m => m[2]), ...Object.values(tunes).flatMap(t => Object.values(t)).filter(v => typeof v === 'string')]);
const used = k => quoted.has(k) || quoted.has(k.replace(/\d+$/, ''));            // 'boss_l' + n 这种拼出来的也算
const allFiles = [...walk('assets'), ...walk('src/core/stub')], unused = [];
// 没有环节用到的姿势，程序和贴图都不要（_ 开头的是姿势共用的程序）
const runs = new Set(Object.values(tunes).map(t => t.runView).filter(Boolean)), usedPose = n => /^run(_|$)/.test(n) ? runs.has(n) : used(n);      // 疯跑有两版，用哪版看 tune 里的 runView
const pose = f => { const m = /^(?:src|assets)\/happy\/poses\/([^_/][^/]*)\.\w+$/.exec(f); return m && m[1]; };

// ---------- 素材 ----------
const assets = { img: {}, audio: {}, json: {}, bin: {} }, from = {}, size = { img: 0, audio: 0, json: 0, bin: 0 };
for (const f of allFiles) {
  const ext = path.extname(f).toLowerCase(), key = path.basename(f, path.extname(f));
  if (ext !== '.json' && !f.startsWith('assets/happy/front/') && !(pose(f) ? usedPose(pose(f)) : used(key))) { unused.push(key); continue; }
  const buf = fs.readFileSync(at(f)); let kind, val;
  // 几方同时开工，读到别人写了一半的图片时直接说明，不要打进去
  if (ext === '.webp' && buf.length !== (buf.length > 12 ? buf.readUInt32LE(4) + 8 : -1) || ext === '.png' && buf.lastIndexOf('IEND') < buf.length - 12) { problems.push('图片不完整（可能正在写入，稍后重跑）：' + f); continue; }
  if (IMG[ext]) { kind = 'img'; val = 'data:' + IMG[ext] + ';base64,' + buf.toString('base64'); }
  else if (SND.includes(ext)) { kind = 'audio'; val = buf.toString('base64'); }
  else if (ext === '.json') { kind = 'json'; try { val = JSON.parse(buf.toString('utf8')); } catch (e) { problems.push('JSON 格式不对：' + f + ' ' + e.message); continue; } }
  else if (ext === '.bin' || ext === '.npy') { kind = 'bin'; val = buf.toString('base64'); }
  else { notes.push('没有打包（不认识的类型）：' + f); continue; }
  if (from[kind + key]) { problems.push('素材重名「' + key + '」：' + from[kind + key] + ' 和 ' + f); continue; }
  from[kind + key] = f; assets[kind][key] = val; size[kind] += buf.length;
}

// ---------- 内容数据 ----------
const content = {};
for (const id of IDS) content[id] = JSON.parse(read('content/' + id + '.json'));

// ---------- 程序和样式 ----------
const js = files => files.map(f => {
  const s = read(f); try { new vm.Script(s, { filename: f }); } catch (e) { problems.push('语法错误 ' + f + '：' + (e.stack || '').split('\n').slice(0, 4).join(' ')); }
  if (!f.startsWith('vendor/')) for (const m of s.matchAll(/https?:\/\/[^\s'"`)]+/g)) if (!/www\.w3\.org/.test(m[0])) problems.push('引用了外部地址 ' + f + '：' + m[0]);
  return '/* ' + f + ' */\n' + s;
}).join('\n;\n').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const actor = 'src/happy/actor.js', happyAll = walk('src/happy').filter(isJs).filter(f => !pose(f) || usedPose(pose(f)) || (unused.push(f), false));
const happy = [...happyAll.filter(f => f === actor), ...happyAll.filter(f => f !== actor && !f.startsWith('src/happy/poses/')), ...happyAll.filter(f => f.startsWith('src/happy/poses/'))];
if (happy.length && happy[0] !== actor) { notes.push('还没有 ' + actor + '，先不打包新姿势：' + happy.join(' ')); happy.length = 0; }
const scenes = sceneIds.map(id => 'src/scenes/' + id + '/scene.js'), css = sceneIds.map(id => 'src/scenes/' + id + '/scene.css').filter(f => fs.existsSync(at(f)));
const parts = {
  '@TITLE@': [].concat(content.T.text['T.title'])[0],
  '@CSS@': ['src/style.css', ...css].map(f => '/* ' + f + ' */\n' + read(f)).join('\n'),
  '@VENDOR@': js(['vendor/three.js']),
  '@DATA@': ('window.HD_CONTENT=' + JSON.stringify(content) + ';\nwindow.HD_ASSETS=' + JSON.stringify(assets) + ';').replace(/</g, '\\u003c'),
  '@CORE@': js(walk('src/core').filter(isJs)), '@HAPPY@': js(happy), '@SCENES@': js(scenes)
};
let page = read('src/page.template.html');
for (const k in parts) page = page.replace(k, () => parts[k]);

// ---------- 文案检查：先只提示，不拦打包 ----------
const L = lint(); L.errors.forEach(e => notes.push('文案错误：' + e)); if (L.warns.length) notes.push('文案提醒 ' + L.warns.length + ' 处，运行 node tools/lint_copy.cjs 查看');

if (problems.length) { console.error('没有打包成功：\n  ' + problems.join('\n  ')); process.exit(1); }
fs.mkdirSync(path.dirname(at(out)), { recursive: true }); fs.writeFileSync(at(out), page);
const mb = n => (n / 1048576).toFixed(2) + ' MB', n = k => Object.keys(assets[k]).length;
console.log('已生成 ' + at(out) + '  ' + mb(Buffer.byteLength(page)));
console.log('  图片 ' + n('img') + ' 张 ' + mb(size.img) + '，声音 ' + n('audio') + ' 个 ' + mb(size.audio) + '，数据 ' + (n('json') + n('bin')) + ' 份 ' + mb(size.json + size.bin) + '，Happy ' + (happy.length ? happy.join(' ') : '用替身'));
const kb = o => Object.entries(o).map(([k, v]) => k + ' ' + (v / 1024).toFixed(0) + ' KB').join('，'), group = {};
for (const k in from) { const g = from[k].replace(/^assets\//, '').replace(/^happy\/(\w+).*/, 'happy/$1').replace(/^(scenes|props|audio|src)\/.*/, '$1'); group[g] = (group[g] || 0) + fs.statSync(at(from[k])).size; }
console.log('  素材原始大小：' + kb(group) + '；three.js ' + mb(parts['@VENDOR@'].length) + '，自己的程序和样式 ' + mb(parts['@CORE@'].length + parts['@HAPPY@'].length + parts['@SCENES@'].length + parts['@CSS@'].length));
// 程序里会放的声音：直接写键名的、叫声各变体、配乐、老板配音、tune 里指定的
const calls = new Set(['m_main', 'm_rush', 'm_end', 'boss_l1', 'boss_l2', 'boss_l3']), BARKS = { bark: ['bark1', 'bark2', 'bark3'], double: ['bark_double'], awoo: ['awoo1', 'awoo2'], whimper: ['whimper1', 'whimper2'] };
for (const m of userSrc.matchAll(/\b(?:sfx|play|music)\('(\w+)'/g)) calls.add(m[1]); for (const m of userSrc.matchAll(/\bbark\('(\w+)'/g)) for (const k of BARKS[m[1]] || [m[1]]) calls.add(k); for (const k in BARKS) if (new RegExp("[?:] '" + k + "'").test(userSrc)) BARKS[k].forEach(x => calls.add(x)); for (const id in tunes) if (tunes[id].stepSound) calls.add(tunes[id].stepSound);
const lost = [...calls].filter(k => !assets.audio[k]), idle = Object.keys(assets.audio).filter(k => !calls.has(k)); notes.push('声音：' + n('audio') + ' 个 ' + mb(size.audio) + (assets.json.mix ? '，已接 mix.json' : '，还没有 mix.json') + '；会调用但没有文件的：' + (lost.join(' ') || '无') + '；打进来了但没找到调用的：' + (idle.join(' ') || '无'));
if (unused.length) notes.push('没人用、不打包：' + unused.join(' '));
notes.forEach(s => console.log('  ' + s));
if (Buffer.byteLength(page) > 12 * 1048576) console.log('  注意：超过了 12 MB 的目标体积');
