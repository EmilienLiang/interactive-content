# Happy Lab · Three.js 与多层 2.5D

双击 [Happy-Lab-Threejs-2.5D-v4.html](./Happy-Lab-Threejs-2.5D-v4.html) 体验完整交互。页面内嵌引擎和素材，可离线运行。实时动画需要浏览器支持 WebGL 2。文字指令使用本地规则，无需 API 密钥。

## 素材

| 文件 | 用途 |
| --- | --- |
| [hero.png](./assets/hero.png) | Happy 正面原画，骨骼与分层边界均按这张图的坐标设置 |
| [hero.npy](./assets/hero.npy) | 与原画对齐的全分辨率浮点深度数据，构建时采样 |
| [depth-preview.jpg](./assets/depth-preview.jpg) | 方便查看深度的灰度预览图 |
| [tail.png](./assets/tail.png) 和 [tail-mask.png](./assets/tail-mask.png) | 尾巴纹理与透明度遮罩 |
| [roomplate.png](./assets/roomplate.png) | 独立的客厅背景 |
| [home.png](./assets/home.png) | 页面加载和 WebGL 不可用时的静态预览 |

程序在运行时生成五张网格，分别对应尾巴、躯干与支撑腿、头与垂耳、右前腿、右前爪。前腿和脚掌共享腕部的蒙皮权重。点击「分层」查看各部分，切到「骨骼」并点击「抬前爪」可查看前腿侧视图。

## 源码

| 文件 | 内容 |
| --- | --- |
| [src/rig.js](./src/rig.js) | 深度、分层遮罩、着色器、24 个骨骼节点、蒙皮与前腿运动 |
| [src/world.js](./src/world.js) | Three.js 场景、相机、地面阴影与渲染 |
| [src/live.js](./src/live.js) | 动作时序、视线跟随、交互和骨骼叠加显示 |
| [src/intent.js](./src/intent.js) | 指令识别、动作参数与校验 |
| [src/toys.js](./src/toys.js) | 运行时生成的绒球和饼干道具 |
| [src/page.template.html](./src/page.template.html) 和 [src/page.css](./src/page.css) | 报告模板与样式 |
| [vendor/](./vendor/) | 本地 Three.js r170 与 MIT 许可 |

## 修改与验证

移动或备份时保留整个文件夹。只分享演示时，根目录的单个 HTML 就足够。请在 `src` 或 `assets` 中修改内容，构建会覆盖根目录同名 HTML。

在本目录使用 Node.js 18 或更高版本运行以下命令，无需安装依赖。

```sh
node build.cjs
node build.cjs --check
node tests/checkPaw.cjs
```

三条命令依次生成独立页面、核对页面和源文件是否一致、检查前爪形状与支撑脚是否稳定。
