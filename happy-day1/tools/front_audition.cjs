'use strict';
// 生成正面模型的试看页 audition/happy_front.html（单文件，可离线打开）：node tools/front_audition.cjs
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..'), at = p => path.join(root, p), read = p => fs.readFileSync(at(p), 'utf8');
const img = {}, json = {}, walk = (d, re) => !fs.existsSync(at(d)) ? [] : fs.readdirSync(at(d), { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name, re) : re.test(e.name) ? [d + '/' + e.name] : []);
for (const f of walk('assets/happy', /\.(webp|png|jpe?g|json)$/)) { const x = path.extname(f), k = path.basename(f, x), b = fs.readFileSync(at(f)); if (x === '.json') json[k] = JSON.parse(b); else img[k] = 'data:image/' + (x === '.webp' ? 'webp' : x === '.png' ? 'png' : 'jpeg') + ';base64,' + b.toString('base64'); }
const js = f => read(f).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--'), all = walk('src/happy', /\.js$/), first = 'src/happy/actor.js', files = [first, ...all.filter(f => f !== first && !f.includes('/poses/')), ...all.filter(f => f.includes('/poses/'))];
let page = read('tools/front_audition.html'); const put = (k, v) => { page = page.replace(k, () => v); };
put('/*THREE*/', js('vendor/three.js')); put('/*DATA*/', 'window.DEMO=' + JSON.stringify({ img, json }).replace(/</g, '\\u003c')); put('/*HAPPY*/', files.map(js).join('\n;\n'));
fs.mkdirSync(at('audition'), { recursive: true }); fs.writeFileSync(at('audition/happy_front.html'), page); console.log('已生成 audition/happy_front.html ' + (page.length / 1048576).toFixed(2) + ' MB，脚本：' + files.join(' '));
