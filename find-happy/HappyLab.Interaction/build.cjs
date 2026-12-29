'use strict';
// Node.js 内置模块即可。路径均以当前工程为基准，支持直接移动整个文件夹。
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const local = name => path.join(__dirname, name);
const read = name => fs.readFileSync(local(name), 'utf8');
const png = name => 'data:image/png;base64,' + fs.readFileSync(local('assets/' + name)).toString('base64');

// 保留完整的原画深度数据。浏览器只用到角色所在区域的 224 × 236 个采样点。
function sampleDepth() {
  const d = fs.readFileSync(local('assets/hero.npy'));
  assert.equal(d.toString('ascii', 1, 6), 'NUMPY');
  assert.equal(d[6], 1);
  const start = 10 + d.readUInt16LE(8);
  const header = d.toString('ascii', 10, start);
  assert(header.includes("'<f4'") && header.includes('(941, 1672)') &&
    header.includes("'fortran_order': False"), '深度数据应为 941 × 1672 的小端 float32 数组');
  assert.equal(d.length, start + 1672 * 941 * 4);
  const result = Buffer.alloc(224 * 236);
  for (let y = 0; y < 236; y++) {
    for (let x = 0; x < 224; x++) {
      const pixel = 4 * y * 1672 + Math.min(1671, 780 + 4 * x);
      result[y * 224 + x] = Math.round(255 * d.readFloatLE(start + pixel * 4));
    }
  }
  return result.toString('base64');
}

const assets = {
  depth: sampleDepth(), tailMask: png('tail-mask.png'), tail: png('tail.png'),
  fur: png('hero.png'), room: png('roomplate.png'), poster: png('home.png')
};
const scripts = ['vendor/three.js', 'src/rig.js', 'src/world.js', 'src/intent.js', 'src/toys.js'];
const code = '/*' + read('vendor/three-LICENSE.txt') + '*/\n' +
  scripts.map(read).join('\n;\n') + '\nconst assets=' + JSON.stringify(assets) + ';';
assert(!/<\/script/i.test(code), '脚本中包含未转义的 HTML 结束标记');
let page = read('src/page.template.html');
for (const [key, value] of [['@CSS@', read('src/page.css')], ['@LIVE@', read('src/live.js')], ['@CODE@', code]]) {
  assert(page.includes(key), '模板缺少 ' + key);
  page = page.replace(key, () => value);
}
const output = 'Happy-Lab-Threejs-2.5D-v4.html';
if (process.argv.includes('--check')) {
  assert(fs.readFileSync(local(output)).equals(Buffer.from(page)), '页面与源码有差异，请重新构建。');
  console.log('页面与本地素材、源码一致。');
} else {
  fs.writeFileSync(local(output), page);
  console.log('已生成 ' + output);
}
