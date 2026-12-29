# 互动内容

这里存放日常做的互动内容作品，每个作品占一个文件夹。

在线体验：https://emilienliang.github.io/interactive-content/

做这类作品的通用方法写在根目录的「互动内容工作流.html」里，在线阅读地址是 https://emilienliang.github.io/interactive-content/互动内容工作流.html

## 作品列表

1. `find-happy`：《寻找 Happy》，2026 年 12 月。一个悬疑互动邀请游戏，手机竖屏，约 5 分钟，成品是一个可以离线打开的网页文件。在线地址是 https://emilienliang.github.io/interactive-content/find-happy/

## find-happy 里有什么

成品在 `find-happy/game/dist/find-happy.html`，用浏览器直接打开就能玩。

最终文案在 `find-happy/game/script/final_v3.md`，屏幕上的每一个字和每一句台词都以它为准。

`find-happy/game` 下各文件夹的用途：

1. `src` 是程序。
2. `script` 是剧本、最终文案和内容数据 `story.json`。
3. `assets` 是成品里用到的图片、配音和配乐。
4. `assets_src` 是原始素材和历次备份。
5. `qa` 是测试截图和试听页。
6. `tools` 是生图、配音、检查文案和打包用的脚本。
7. `vendor` 是用到的第三方库。
8. `dist` 是打包好的成品。

`find-happy/HappyLab.Interaction` 是小狗 Happy 的动画工程，游戏里的 Happy 取自这里。

重新打包的方法：进入 `find-happy/game`，运行 `node tools/build.cjs`。

## 没有放进仓库的东西

1. Python 运行环境。
2. 生成深度图用的模型文件，需要时另外下载。
3. 各种接口密钥。工具脚本只从仓库以外的文件读取密钥，仓库里没有任何密钥。
