# 《Happy 入职第一天》技术约定 v1

所有执行方共用这一份。内容依据是 `script/outline_v1.md`（分镜和文字槽位）和 `script/final_v1.md`（最终文案，稍后到位）。有冲突时先停下来在汇报里说明，不要各自发挥。

项目根目录：`/Users/USERNAME/Desktop/多模态硬件/hp-invite12.31/happy-day1/`

只读参考（不要改动里面任何文件，需要就复制过来）：
1. `../game/` 上一个作品《寻找 Happy》的全部工程：`src/` 引擎、`tools/` 生图配音打包脚本、`vendor/three.js`（r170）。
2. `../HappyLab.Interaction/` Happy 正面坐姿模型的原始工程和说明（README.md）。
3. `../互动内容工作流.html` 作者的工作流和偏好。

## 1 目录与归属

每一方只改自己名下的文件。要别人名下的东西有变化，在汇报里提出来。

| 路径 | 内容 | 归属 |
| --- | --- | --- |
| `script/` | 大纲、最终文案 | 主控（Fable） |
| `docs/contract.md` | 本文件 | 主控 |
| `src/core/`、`src/page.template.html`、`src/style.css`、`tools/build.cjs`、`tools/lint_copy.*`、`vendor/`、`dist/` | 外壳、公共界面、打包 | 外壳方 |
| `src/scenes/<编号>/`、`content/<编号>.json` | 每个环节的程序和内容数据，编号是 T、S0 到 S7、E、G | 先由外壳方建占位，之后移交各环节方 |
| `src/happy/`（不含 `poses/`）、`assets/happy/front/`、`assets_src/happy/front/` | Happy 正面模型和角色总接口 | 正面模型方 |
| `src/happy/poses/`、`assets/happy/poses/`、`assets_src/happy/poses/`、`tools/pose_*` | Happy 新姿势 | 新姿势方 |
| `assets/scenes/`、`assets/props/`、`assets_src/scenes/`、`assets_src/props/`、`tools/art_*` | 背景图和小物件 | 场景方 |
| `assets/audio/`、`assets_src/audio/`、`tools/audio_*` | 叫声、音效、配乐、老板配音 | 声音方 |
| `audition/` | 给作者挑风格用的试看试听页，各方各建各的文件 | 各方 |
| `qa/<自己的名字>/` | 自己的截图和检查记录 | 各方 |

`assets_src/` 放原始生成结果、任务清单和日志；`assets/` 只放打包要用的成品，文件名就是素材键名。

## 2 舞台

1. 设计尺寸 390 × 844，竖屏。`#stage` 按这个尺寸排版，整体等比缩放到视口内居中，四周用背景色或背景图的延伸补齐。所有坐标都用设计尺寸的像素，原点在左上角。
2. `#stage` 内部从下到上的层：
   `#plate` 背景图
   `#scene .back` 环节自己的界面里要在 Happy 后面的部分
   `#happy` 一整块透明的 WebGL 画布，Happy 只画在这里
   `#scene .front` 环节自己的界面里要在 Happy 前面的部分
   `#hud` 常驻界面：左上角故事时间，右上角工牌缩略图
   `#overlay` 旁白、提示、转场
3. 字体用系统字体（苹方等）。界面要简洁，像一个干净友好的人事软件：米白纸张、深色字、红色只用在印章和爪印上。登记表、合同、考卷、报告共用外壳方提供的「纸张」样式。
4. 目标设备是手机浏览器（iOS Safari、安卓 Chrome、微信内置浏览器）。只用 Pointer 事件，单指。不依赖悬停。禁止页面滚动和双击缩放。

## 3 环节模块接口

每个环节一个文件夹 `src/scenes/<编号>/`，里面 `scene.js` 和 `scene.css`。

```js
Game.registerScene('S3', {
  preload: ['bg_train', 'cabinet_front'],     // 可选，素材键名
  async run(ctx) {
    // 环节从头演到尾，结束时 resolve。期间只用 ctx 提供的东西。
  }
});
```

`ctx` 提供：

| 成员 | 作用 |
| --- | --- |
| `ctx.text(slot, vars)` | 按槽位编号取字，比如 `ctx.text('S2.sys', {n: 5})`。多条的槽位返回数组。取不到时返回带编号的占位字并在控制台报警 |
| `ctx.tune` | 本环节内容数据里的 `tune` 对象，放时长、速度这类可调数值 |
| `ctx.back`、`ctx.front` | 本环节的两个界面容器，进出环节时由外壳清空 |
| `ctx.plate(key)` | 换背景图。素材还没到时显示带键名的占位底色 |
| `ctx.img(key)` | 取图片素材的地址（data URI），没有时返回占位图 |
| `ctx.happy` | Happy 角色，接口见第 4 节 |
| `ctx.bark(kind, opts)` | Happy 叫一声：放声音、做叫的动作、头边冒气泡字。`kind` 见第 5 节的叫声键名 |
| `ctx.sfx(key, opts)` | 放音效，`opts` 可带 `loop`、`volume`，返回带 `stop()` 的对象 |
| `ctx.music(key)` | 切配乐，带淡入淡出 |
| `ctx.vo(key)` | 放老板配音，返回 Promise，放完才 resolve，期间自动压低配乐 |
| `ctx.narrate(slot)` | 在 `#overlay` 显示一句旁白，一直等到玩家点一下才消失，返回 Promise |
| `ctx.hint(slot)`、`ctx.hint.hide()` | 显示和收起操作提示（可带手指示意动画） |
| `ctx.notice(slot, o)` | 通知，返回 `{el, tapped, close()}`。`{wait: true}` 是要玩家点一下才走的，不设时限，点画面任何地方都算，默认贴在画面底部，和旁白卡片同一个位置；给了 `y` 就放在上面那个高度，`center: true` 放在画面正中间。不带 `wait` 的在顶部，到时间自己收。右下角默认有一个向下的小三角，`mark: false` 不画（环节自己在别处画示意时用） |
| `ctx.youSay(text)` | 「你」说的一句话，从屏幕下边冒出的气泡 |
| `ctx.bossSay(text)` | 老板说的话的字幕气泡 |
| `ctx.stats` | 统计数据对象，各环节读写自己的字段，字段名见分镜 |
| `ctx.clock(str)` | 设置左上角的故事时间，比如 `'17:40'` |
| `ctx.badge.set(dataURL)`、`ctx.badge.show()` | 设置和显示右上角工牌缩略图；`ctx.badge.photo` 取照片 |
| `ctx.wait(ms)` | 等待，受调试倍速影响，环节被跳过时会抛出中止 |
| `ctx.toStage(evt)` | 把指针事件换算成设计坐标 `{x, y}` |
| `ctx.signal` | AbortSignal，环节被跳过时触发，环节要据此清理自己的计时器和监听 |
| `ctx.debug` | `{fast, auto}` 调试开关 |

要玩家操作才算完成的步骤一律不设时限，玩家不操作就一直停在那里（2026-12-29 按作者的意见改，原来是有超时兜底的）。只有 `?auto=1` 时环节会自己走完，超过四分钟的保险也只在这时有效。细则见 `docs/scene_howto.md`「容易踩的地方」第 3 条。

调试参数（外壳方实现）：`?scene=S3` 直接从某环节开始（统计数据和工牌照用默认值）；`?fast=1` 所有等待加速四倍；`?auto=1` 不等玩家操作，每个等待很快自己走，供无人值守检查用；`?mute=1` 静音。

## 4 Happy 角色接口

全局只有一个 Happy，画在 `#happy` 画布上，用 Three.js 正交相机，一个单位等于一个设计像素。总接口由正面模型方实现（`src/happy/actor.js`，全局名 `HappyActor`）。外壳方另外做一个只有静态图的替身（`src/core/happy-stub.js`），接口完全相同，真模型没到位时自动顶上，保证各环节可以先开工。

```js
const h = ctx.happy;
h.view('front');                    // 切换姿势：'front' 正面坐姿（完整模型）、'creep' 侧面悄悄溜、'run' 侧面跑、'eat' 背面埋头吃、'trot' 背面小跑离开、'back' 背对镜头坐着摇尾巴
h.place({x, y, size, flip});        // 立刻放到某处。x、y 是脚底中心的设计坐标；size 是「正面坐姿从头顶到脚底的高度」对应的像素数，各姿势按同一只狗的真实比例换算；flip 为 true 时左右镜像（侧面姿势默认朝右）
await h.moveTo({x, y, size}, ms, {ease, hop});   // 移动过去，hop 为 true 时带小跳
h.show(); h.hide();
h.layer('mid');                     // 'back' 在 .back 之下、'mid' 默认、'front' 在 .front 之上
await h.act('popUp');               // 正面姿势的动作。一次性动作播完才 resolve；持续动作立刻 resolve 并一直保持到下一个 act
h.look(x, y);                       // 眼睛和头跟随某个设计坐标；传 null 取消
h.set({sad: 0.8, inkPaw: true, crumbs: true, pull: 0.5, speed: 1});
h.hit(x, y);                        // 某个设计坐标是否点在 Happy 身上
h.rect();                           // 当前包围盒 {x, y, w, h}
h.snapshot({w: 300, h: 400, bg: '#fff'});   // 把 Happy 的当前画面截成证件照，返回 dataURL。正面拍头和胸口，back 视图拍整个背影带尾巴，其他姿势按正面拍
h.state;                            // 只读：{view, act, facing, blur, eyesClosed, tongue, nose}，第 1 环用它判断拍到了什么。切到 back、eat、trot 时 facing 是 'back'，后面四项都是 false
```

正面姿势的动作清单（按环节需要排的优先级，前面的先做）：

| 动作 | 类型 | 说明 | 用在 |
| --- | --- | --- | --- |
| `idle` | 持续 | 呼吸、眨眼、耳朵和尾巴轻微动 | 全部 |
| `bark` | 一次 | 叫一声的身体动作 | 全部 |
| `popUp` | 一次 | 从屏幕下边蹦上来顶一下 | S0 |
| `lookL`、`lookR` | 持续 | 头明显转向一侧 | S1 |
| `tilt` | 一次 | 歪头（已有） | T、S1 |
| `yawn` | 一次 | 打哈欠，闭眼张嘴 | S1 |
| `tongue` | 持续 | 张嘴吐舌头哈气 | S1 |
| `shakeOff` | 一次 | 快速甩头，`state.blur` 为真 | S1 |
| `lunge` | 一次 | 整张脸扑到镜头前只剩大鼻子，`state.nose` 为真 | S1 |
| `tug` | 持续 | 咬住东西往后拽并左右甩头，力度看 `set({pull})` | S2 |
| `pawUp` | 持续 | 抬起右前爪（已有的握手动作前半段） | S2、S6 |
| `stamp` | 一次 | 右前爪用力拍下去 | S2、S3 |
| `sleep` | 持续 | 趴下睡，慢呼吸（已有的 rest） | S3 |
| `joy` | 持续 | 开心：伸舌头、摇尾巴、晃头，身体和前爪不动 | S3 到 S6 |
| `step` | 持续 | 两只前爪交替踩，身体跟着左右晃 | S5 |
| `shakeHand` | 一次 | 完整握手（已有的 shake） | S6 |
| `hopLoop` | 持续 | 原地一下一下往上蹦 | S7 |
| `held` | 持续 | 被人从腋下举起来，身体略拉长，后腿垂着 | S7 |

`set` 的开关：`sad` 0 到 1（耳朵下垂、头低、眼睛湿润）；`inkPaw` 右前爪变红；`crumbs` 嘴边沾饼干渣；`pull` 拔河力度；`speed` 侧面和背面姿势的步频倍数。

新姿势以插件的方式挂到总接口上，这样两方可以各写各的：

```js
HappyActor.registerView('creep', {
  assets: ['creep'],                         // 需要的素材键名，对应 assets/happy/poses/ 下的文件
  create(THREE, textures) {
    return {
      object3D,                              // 本姿势的显示对象。本地原点是脚底中心，y 向上，尺寸按「正面坐姿高度等于 1」归一
      tick(dt, {speed, moving}) {},          // 推进自己的循环动画
      rect() {}                              // 本地坐标的包围盒
    };
  }
});
```

位置、缩放、镜像、层级、移动都由总接口负责，姿势插件只管自己内部怎么动。

`back` 视图（2026-12-29 加，S1 用，代替原来只露尾巴的 `duck`）：

1. 背对镜头坐着，后脑勺和背影，尾巴在身子左边摇，隔两秒多歪一下头。坐姿和 `front` 一样高，`place` 的位置和大小不用改，可以原地互换。
2. `front` 和 `back` 互换时总接口播一个转身：轻轻一跳，身子收窄再展开，约 0.32 秒。其他姿势互换还是压扁回弹。
3. 它有自己的证件照取景范围（插件里的 `photo: {w, x, y}`，单位是坐姿高），比正面宽，把尾巴拍进去。`photoFrame` 和 `snapshot` 在切到 `back` 时自动用它；正转着身时按要转成的那一面拍。姿势插件带了 `photo` 才能这样拍。
4. `h.anchor(名字)` 在这个视图下不管传什么都返回头的位置。`act` 的动作只在正面看得见，在背面时只有持续动作会留到转回来以后。右前爪的红印被身子挡着，看不见。

## 5 素材键名

画面（场景方交付，`assets/scenes/` 和 `assets/props/`，webp 或 png）：

| 键名 | 内容 | 用在 |
| --- | --- | --- |
| `bg_desk` | 俯视的人事办公桌桌面，中间大片留空放纸 | S0、S2 |
| `bg_photo` | 证件照拍摄角：白背景布、中间一张小凳子 | S1 |
| `bg_train` | 培训室，低机位，上半是墙（投影幕由程序画），下半是地面 | S3 |
| `stool`、`cabinet`、`cabinet_front` | 小板凳、矮零食柜、零食柜的前脸遮挡层 | S3 |
| `bg_laptop` | 坐在工位上看笔记本：屏幕占上六成，键盘占下四成 | S5 |
| `bg_office` | 工位全景，低机位，远处有门 | S6 |
| `bg_door` | 公司门口，傍晚的光 | S7 |
| `boss_legs`、`boss_hand` | 老板的西裤皮鞋下半身、伸下来的一只手，透明底 | S6 |
| `door_open` | 开着的门的贴片，叠在 `bg_office` 上淡入就是门开了，摆法见 meta.json 的 `bg_office.doorOpen` | S6 |
| `inkpad`、`jerky`、`paw_red`、`crumbs`、`paper1` 到 `paper3`、`mat` | 印泥盒、鸡肉干、红爪印、饼干渣、散落文件、小垫子，透明底 | 多处 |

场景方另外交一份 `assets/scenes/meta.json`，写明每张背景里的关键位置（设计坐标）：地面线、Happy 的站位和大小、屏幕区域的四个角等。

声音（声音方交付，`assets/audio/`，mp3）：

| 类别 | 键名 |
| --- | --- |
| 叫声 | `bark1`、`bark2`、`bark3`（清脆单声汪，三个变体）、`bark_double`（汪汪两连）、`awoo1`、`awoo2`（低声嗷呜）、`whimper1`、`whimper2`（撒娇哼唧）、`growl`（拔河时的呜噜，可循环）、`pant`、`sniff`、`munch`（吧唧，可循环）、`yawn`、`snore`（可循环）、`yip`（开心短叫） |
| 音效 | `ui_tap`、`notify`、`paper`、`stamp`、`shutter`、`squeak`、`tear`、`ink`、`paw_pat`、`slide_next`、`glitch`、`boing`、`keys`、`msg_send`、`msg_in`、`recall`、`steps`（皮鞋走近，约十秒）、`step1`（单步皮鞋声，老板走路时逐步触发）、`tick`、`wipe`、`pickup`、`door`、`crunch`、`cheer`、`beep_ok`、`beep_no`、`whoosh`、`card` |
| 配乐 | `m_main`（主循环，轻快）、`m_rush`（第 5、6 环用，紧张又好笑）、`m_end`（结尾，温暖） |
| 配音 | `boss_l1`、`boss_l2`、`boss_l3` |

`ctx.bark(kind)` 的 `kind`：`bark`（随机取 bark1 到 3）、`double`、`awoo`、`whimper`、`yip`、`growl`、`munch`、`snore`、`yawn`、`pant`、`sniff`。

素材没到位时程序不能报错：图片显示占位，声音静默。

## 6 内容数据

1. 每个环节一个 `content/<编号>.json`：`{"text": {"S3.cover": "……", "S3.you.steal": ["……", "……"]}, "tune": {…}}`。
2. `text` 里的字必须和 `script/final_v1.md` 逐字一致。屏幕上不出现最终文案里没有的字。
3. 所有文字里不出现「·」「-」和破折号。
4. 打包时合并成一份数据。`tools/lint_copy` 检查：槽位有没有缺、和最终文案是否一致、有没有禁用符号。

## 7 打包与检查

1. `node tools/build.cjs` 生成 `dist/happy-day1.html`，单个文件，可离线打开，不引用任何外部地址。目标体积 12 MB 以内。
2. 检查用手机尺寸的视口（390 × 844）。可以用 Playwright 的浏览器工具截图，截图存到 `qa/<自己的名字>/`，不要存到别处。用 `?scene=` 和 `?fast=1` 只看自己改的那一段，不要每次都从头玩到尾。
3. 汇报时把检查过的和没检查过的分开写，没做完的直接说没做完。

## 8 调用外部模型

1. 生图用模型广场的香蕉 3（banana-3），现成脚本在 `../game/tools/lk_gen.py` 和 `gen_batch.py`，复制到本项目 `tools/` 下再用。配音脚本在 `../game/tools/volc_tts.py`、`voice_audition.py`。上一个作品的配乐调用记录在 `../game/assets_src/music/`。
2. 密钥在脚本默认读取的环境文件里，脚本自己会读。不要打印、不要复制、不要写进任何文件或汇报。
3. 发给外部模型的内容里不要出现「谢睿」这个名字，也不要出现作者的任何个人信息。
4. 每次调用把任务清单和日志留在 `assets_src/` 下，汇报里写清调用了多少次、花了多少。

## 9 外壳落地后的补充约定（2026-12-29，外壳方已实现，以这一节为准）

1. **HappyActor 的创建方式。** 外壳调用 `await HappyActor.create(o)`，没有 `create` 就用 `new HappyActor(o)`。`o = {canvas, THREE, width, height, labels, img(键名), image(键名) 得到 Promise<Image>, json(键名), bin(键名) 得到 ArrayBuffer, has(键名), setLayer('back'|'mid'|'front')}`，完整说明在 `src/core/05-happy-stub.js` 开头的注释里。外壳每帧调用 `tick(dt)`（秒，已含倍速），尺寸变化时调用 `resize({width, height, pixelRatio})`，模型不要自己开动画循环。启动时抛错外壳会自动换成替身。
2. **`state.facing` 的取值**：`front`、`left`、`right`、`back`，左右以屏幕为准。
3. **一次性动作播完后回到之前的持续动作。**
4. **能点的元素**：`.front` 和 `.back` 里只有 `button` 和带 `touch` 类的元素能点；点 Happy、拖动、擦拭用 `ctx.pointer`。
5. **`ctx.bark` 返回带 `stop()` 的 Promise**，`growl`、`munch`、`snore` 默认循环，要自己停。
6. **占位图上的键名**只在带调试参数时显示。
7. **声音方可以交一份 `assets/audio/mix.json`**（键名对应音量倍数），不用重新导出音频就能调响度。已交付。配乐在里面写的是 2.4 倍，是按 `src/core/03-audio.js` 里配乐总线的数值算出来的，改了总线数值要重跑 `tools/audio_mix.py`。循环素材（`growl`、`munch`、`snore`、`pant` 和三条配乐）要用 WebAudio 的 loop 播放。
8. **环节写法**见 `docs/scene_howto.md`。多方同时开发时，各自打包到自己的文件：`node tools/build.cjs --out dist/dev_<自己的名字>.html`，不要覆盖别人的。
9. **故事时间**：S0 9:00，S1 9:30，S2 10:40，S3 14:00，S4 16:50，S5 17:40，S6 17:50，S7 18:00。

## 10 正面模型落地后多出来的接口（2026-12-29，已实现，各环节可以用）

1. `h.set({clip: {x, y, w, h}})` 把 Happy 限制在一个框里显示（S1 的取景框），用完传 `clip: null`。
2. `h.anchor(名字)` 返回身体某处的设计坐标：`mouth`、`nose`、`eyes`、`head`、`top`、`pawR`、`pawL`。
3. `h.on(事件, 函数)`：`stamp`、`step`、`land`、`bump`、`bark`、`nose`，用来对准音效和盖印的时刻。
4. `h.photoFrame` 和 `h.snapshot({frame})`：证件照的取景范围。
5. 多出的动作和开关：`act('peek')` 睡着时睁一只眼偷看；`act('bark', {times: 2})` 连叫两声；`act('tilt', {side: 1})` 换一边歪头；`set({shadow, tint, face})` 影子深浅、整体染色、指定表情。
6. 限制：转头时嘴边的饼干渣会淡出；`rect()` 不含尾巴，判断点击用 `hit()`；`held` 时头的位置和坐姿相同，身体和手臂垂在 `y` 以下。
7. 姿势插件的贴图按原色传入、不做颜色转换，`MeshBasicMaterial` 直接设颜色会偏暗，建议用贴图或自写着色器。
