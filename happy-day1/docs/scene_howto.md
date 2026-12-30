# 怎么写一个环节

只改自己的 `src/scenes/<编号>/`（`scene.js`、`scene.css`）和 `content/<编号>.json`。S0 到 S7 现在是占位，整个替换即可，完整例子看 `T` 和 `E`。文字已从最终文案填好，可调的时长、速度写进 `tune`。

## 命令
1. 打包：`node tools/build.cjs`，然后打开 `dist/happy-day1.html?scene=S3`，可叠加 `&fast=1`、`&auto=1`、`&mute=1`。调试时按右方向键跳过当前环节。
2. 截图：`node tools/shot.cjs "?scene=S3" qa/我的名字/S3 1500,4000`。它起独立浏览器，几方同时用不冲突，并打印控制台报错。从头玩到尾用 `node qa/shell/full/play_full.cjs`。
3. 文案有更新：`node tools/lint_copy.cjs --fill S3`（不动 `tune`）。交付前不带参数再跑一次，自己这一环要没有错误和提醒。

## 例子
```js
Game.registerScene('S3', {
  preload: ['bg_train', 'cabinet_front'],
  async run(ctx) {
    const h = ctx.happy;
    ctx.clock('10:30'); ctx.plate('bg_train');
    h.place({ x: 82, y: 562, size: 150 }); h.show();                    // 第一个 await 之前的代码在幕布后面执行
    const btn = ctx.el('button', 'btn', ctx.front, ctx.text('S3.hold'));
    await ctx.opened;                                                    // 等幕布完全打开
    ctx.hint('S3.hint', { finger: 'hold', at: { x: 195, y: 760 }, y: 640 });
    ctx.pointer({ down: p => { if (!h.hit(p.x, p.y)) return false; ctx.stats.stops++; ctx.youSay('S3.you.run'); } });
    await ctx.tap(btn);                                                  // 一直等到玩家点；自动模式下约 0.9 秒后自己往下走
    ctx.hint.hide();
    const munch = ctx.bark('munch'); await ctx.wait(2000); munch.stop(); // growl、munch、snore 默认循环，要自己停
    await ctx.narrate('S3.narr');                                        // run 结束就自动转场
  }
});
```

## 容易踩的地方
1. 只有 `button` 和带 `touch` 类的元素能点，其他元素不挡手指。点 Happy、拖动、擦拭用 `ctx.pointer({down, move, up})`，监听整个舞台并换算好坐标，`down` 返回 `false` 表示不归它管。
2. 计时只用 `ctx.wait`、`ctx.tween(毫秒, k => {})`、`ctx.frame(dt => {})`，监听用 `ctx.on(目标, 类型, 函数)`。它们受倍速影响、切后台会暂停、环节结束自动清理。不要用 `setTimeout`。
3. **不自动往下过。** 凡是要玩家点、按、拖才算完成的步骤，一律不设时限，玩家不操作就一直停在那里，旁白、通知、按钮、结果卡片都算。具体规矩：
   1. 闲置时可以隔一阵重新出提示（`ctx.hint`），Happy 可以原地做小动作，但不能替玩家完成步骤，也不能改变结果和统计数字。
   2. 纯演出照常按时间播，播完停在下一个要玩家操作的地方。
   3. 有时间压力的玩法从玩家第一次动手开始计时。
   4. 「你」说的话、叫声的小字这类不属于流程的气泡照常自己消失。
   5. `ctx.debug.auto` 为真时所有等待都要很快自己走。`ctx.tap(目标)`、`ctx.narrate`、`ctx.notice(…, {wait: true})` 自带这一条，自己写的手势要自己处理。`ctx.tap` 的第二个参数（时限）流程里不要用。
4. 进环节时外壳已清空界面和背景，Happy 复位成隐藏、正面、idle、中间层；S3 起 `inkPaw` 默认为真。配乐也按环节自动放，中途要换才调 `ctx.music`。
5. 一次性动作播完回到之前的持续动作。`ctx.bark` 会顺带做叫的动作，不要就传 `{act: false}`。
6. `S4.q1` 到 `q3` 是 `[题干, A, B, C]`，Happy 都选了 C。`S5.replies`、`S6.group.cheer` 按「：」拆成职务和内容。`[图片：工牌照]` 换成 `ctx.badge.photo`，这几个字不上屏。
7. 类名以环节编号开头，如 `s3-screen`。

## 现成的界面
样式类：`paper` 纸张、`sheet > row > b + span` 表格、`btn`、`btn light`。工具：`ctx.notice(槽位, {from, ms, y})` 顶部通知，返回 `{tapped, close()}`，流程要等玩家看完的写 `await ctx.notice(槽位, {wait: true}).tapped`（出现在画面底部，手指够得着；不设时限，点屏幕任意处都算，隔一阵轻轻晃一下），加 `center: true` 就出现在画面正中间，给了 `y` 就放在上面那个高度，`mark: false` 不画小三角；`ctx.hint(null, {finger, at})` 只出手指不出字；`ctx.stamp(父元素, 槽位, {x, y, size, rot, round})` 盖章带声音；`ctx.paw(父元素, {x, y, size, rot})` 红爪印；`ctx.meta` 是场景方给的站位数据；`ctx.badge.rect` 是工牌缩略图的位置。`ctx.surround(颜色)` 设置舞台以外露出的边的底色，传 `null` 恢复，换环节时自动恢复。屏幕矮一点的手机两边会露出约 50 个设计像素的边，画面里有东西在舞台边上会被竖着切断时，给舞台加 `Game.ui.stage.classList.add('wide')`，环节里的画面就能往两边多画 64 像素（Happy 的画布除外），换环节时自动去掉，S5 和 S6 在用。老板说话写成 `ctx.bossSay('S6.boss.l1'); await ctx.vo('boss_l1');`，字幕等配音放完才收。
