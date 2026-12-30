# 互动内容

这里存放日常做的互动内容作品，每个作品占一个文件夹。

在线体验：https://emilienliang.github.io/interactive-content/

做这类作品的通用方法写在根目录的「互动内容工作流.html」里，在线阅读地址是 https://emilienliang.github.io/interactive-content/互动内容工作流.html

## 作品列表

1. `find-happy`：《寻找 Happy》，2026 年 12 月。一个悬疑互动邀请游戏，手机竖屏，约 5 分钟，成品是一个可以离线打开的网页文件。在线地址是 https://emilienliang.github.io/interactive-content/find-happy/
2. `happy-day1`：《Happy 入职第一天》，2026 年 12 月。一个轻松的互动小游戏，手机竖屏，约 5 分钟，成品是一个可以离线打开的网页文件。在线地址是 https://emilienliang.github.io/interactive-content/happy-day1/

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

## happy-day1 里有什么

成品在 `happy-day1/dist/happy-day1.html`，用浏览器直接打开就能玩。

最终文案在 `happy-day1/script/final_v1.md`。每一环的文字和可调的数值在 `happy-day1/content` 里，一环一个文件。

每一轮改了什么、检查过什么、还有哪些没检查，写在 `happy-day1/交付说明.html` 里。

`happy-day1` 下各文件夹的用途：

1. `src` 是程序。
2. `content` 是每一环的文字和数值。
3. `script` 是大纲、剧本和最终文案。
4. `assets` 是成品里用到的图片、音效和配乐。
5. `audition` 是挑图和试听用的网页。
6. `tools` 是生图、配音、检查文案和打包用的脚本。
7. `qa` 是检查用的脚本。
8. `docs` 是给开发看的约定和说明。
9. `vendor` 是用到的第三方库。
10. `dist` 是打包好的成品。

重新打包的方法：进入 `happy-day1`，运行 `node tools/build.cjs`。

原始素材（包括没有选用的候选图和候选音频）有 1.2 GB，放在这个仓库的 `happy-day1-assets` 分支里，没有放在主分支。原因是在线体验的网页从主分支发布，体积上限是 1 GB。需要原始素材时，在主分支下运行 `git restore --source=origin/happy-day1-assets -- happy-day1/assets_src`，文件会出现在 `happy-day1/assets_src`，主分支已设置为不提交这个文件夹。

## 没有放进仓库的东西

1. Python 运行环境。
2. 生成深度图用的模型文件，需要时另外下载。
3. 各种接口密钥。工具脚本只从仓库以外的文件读取密钥，仓库里没有任何密钥。
4. happy-day1 的测试截图和历次试玩版本，共 1.5 GB，留在本机。
5. happy-day1 生图和配乐时接口返回的回执和日志。

happy-day1 里有几个脚本和文档原本写着本机的绝对路径，放进仓库时把其中的电脑用户名换成了 `USERNAME`，在别的电脑上运行这些脚本前要先改成自己的路径。
