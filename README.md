# MeshShift · YDD + YTD 转 GLB

将 GTA V PC 传统版人物 MOD 转成内嵌贴图的 GLB 2.0。单文件工具可离线运行，无需上传模型或安装插件。

## 使用

1. 用新版 Chrome 或 Edge 打开 [dist/index.html](dist/index.html)。可把此文件单独复制到其他目录。
2. 在本机解压 MOD。把整个文件夹拖进页面，或点文件框多选 YDD、YTD、YFT。
3. 调整输出文件名和导出选项，点击「开始转换」。预览时左键旋转、右键平移、滚轮缩放、双击复位。
4. 点击「下载 GLB」。多组文件可以在队列里切换预览或打包下载 ZIP。关闭页面前请保存结果。

| 输入文件 | 用途 |
| --- | --- |
| .ydd | 必选，读取各部件最高可用细节层级、材质引用和内置骨架 |
| .ytd | 可选，按着色器采样器引用的名称匹配贴图 |
| .yft | 可选，仅在 YDD 没有内置骨架时读取配套人物骨架 |
| .ymt | 自动忽略，不处理游戏变体和服装组合配置 |

同一目录优先匹配同名资源，只有一份辅助文件时可共用。存在歧义时跳过该组。建议每个角色放在独立子文件夹，导入共同的父目录。重名输出自动追加序号。

## 转换范围

- 仅适配 GTA V 传统版 PC RSC7 人物资源，YDD 165、YTD 13、YFT 162。多套互斥服装可能同时显示。暂不支持增强版、加密资源、RPF、RAR、7z、ZIP 输入、碰撞体或动画。
- 网格支持常见 Float3 坐标、Float2 或 Half2 第一套 UV、16 位三角面索引及最多 4 个权重。转换时把 Z 轴朝上变为 Y 轴朝上并对齐地面。关闭骨骼选项可导出静态网格。
- 贴图支持 DXT1/3/5 和常用 32 位像素格式，以最高分辨率 PNG 内嵌。默认输出颜色、转换过绿色通道的法线和由高光强度估算的粗糙度。未复刻原游戏着色器，部分透明度与光泽可能有差异。关闭材质细节可仅导出颜色贴图。
- 预览需要 WebGL 2，解压使用内置解码器，支持原始 DEFLATE 流及带 Adler-32 校验尾的资源。单个资源解压后最大 384 MB，单张贴图最多 16777216 像素。已转换的结果达到 768 MB 后，后续任务将停止转换。大批量建议分次导入。

## 开发

使用 Node.js 22，无需 npm 依赖。第一条命令重新生成离线网页，第二条检查离线网页解压与校验，第三条运行基础检查。最后一条可使用本地样例检查 GLB 回读、权重、静态导出与 YFT 骨架回退。

```sh
node build.cjs
node test/inflate.cjs
node test/smoke.cjs
node test/smoke.cjs "/path/to/character.ydd"
```

| 源文件 | 职责 |
| --- | --- |
| src/inflate.js | 按数据块边界解压并检查资源长度与可选的尾部校验值 |
| src/rage.js | RSC7 分段、Drawable 字典、顶点声明、材质引用和骨架读取 |
| src/texture.js | YTD 像素解码、法线及粗糙度转换 |
| src/convert.js、src/pack.js | 坐标变换、蒙皮、GLB 组装、PNG 与 ZIP 编码 |
| src/pair.js、src/ui.js | 文件配对、任务队列和下载 |
| src/glb.js、src/render.js、src/preview.js | 回读与 WebGL 预览 |
| src/page.html、src/style.css、src/icons.js | 页面、样式和图标 |

格式参考包括 [RSC7 资源布局](https://blancodagoat.dev/gtav-rage-formats/resources/) 与 [CodeWalker 的资源页定义](https://github.com/dexyfex/CodeWalker/blob/master/CodeWalker.Core/GameFiles/RpfFile.cs)。

沿用 [DFF-to-GLB](https://github.com/CaoShenZhou/dff-to-glb) 和 [GLB Viewer](https://github.com/CaoShenZhou/glb-viewer) 的界面、打包和预览模块。代码采用 [MIT 许可证](LICENSE)，源码包不含人物模型或贴图。
