# 精灵图集装箱台

裁掉透明边、将精灵排入多页图集，为游戏制作交付 PNG 和可恢复锚点的坐标表。普通图标与距离场字形（SDF）可混排在同一张图集页。

## 启动

使用 Python 3 启动本地静态站点。浏览器打开 `http://127.0.0.1:8162`。

```sh
python3 -m http.server 8162 --bind 127.0.0.1 --directory web
```

页面自带演示，媒体与计算均在浏览器本地处理。界面使用原生 HTML、CSS 和 JavaScript ES 模块，无第三方运行时依赖。

## 操作

使用内置透明精灵或选择不超过 32 张同批 PNG。打包后逐页下载 PNG，并下载对应 JSON。消费端以 `frame` 从图集取样，再按 `trim.x`、`trim.y` 放回 `source` 尺寸的透明画布。全透明图保留 1×1 空帧并显式标记。

### 距离场字形

在素材区勾选要登记为字形的 PNG，并填写：

- `contour`：红通道轮廓读数（常规 128）；
- `insideHigh`：字内读数相对轮廓偏高还是偏低；
- `ticksPerPixel`：一个原像素对应多少读数刻度。

字形不做透明裁边，即使源 Alpha 全零也保留整张原画布与全部距离样本；色彩描述与 Alpha 不参与读数。装箱时外扩边只复制字形自身的末端样本。游戏端只用下载的 PNG 与定位 JSON，按素材名及原画布坐标取样：整数坐标落在像素中心，取样范围可越过边缘半个原像素，越界部分由该字形自身的末端样本延续；每次查询只用一个纹理坐标做一次双线性读取，借不到同页图标或另一张字形。

定位 JSON 的字形条目带 `kind:"glyph"` 与 `sdf` 登记块，普通图标仍为 `kind:"icon"` 且不含 `sdf`。

### 工作台

界面底部上传下载得到的图集页 PNG 与定位 JSON，即可逐张画出距离不小于零的字形，以及向内收缩一原像素的结果；孔与外边按同一套图集取样逻辑正确处理。

## 命令行工具

`tools/` 下的脚本与浏览器共用 `web/core/` 的领域计算，仅依赖 Node 内置模块。

```sh
# 两张验收字形（第一张 Alpha 全零、字内偏高 16 刻度；第二张 Alpha 全满、字内偏低 8 刻度）
node tools/sdf-source.js --name glyph-high --insideHigh true  --ticksPerPixel 16 --transparent true
node tools/sdf-source.js --name glyph-low  --insideHigh false --ticksPerPixel 8  --transparent false
node tools/make-icon.js --name gray-icon.png
# 打包说明见下方；输出图集 PNG 与 sprites.json
node tools/atlas-pack.js pack-spec.json --out out/atlas
# 工作台成品与探针对照
node tools/workbench.js out/atlas --sources out/sources
```

`pack-spec.json` 示例：

```json
{
  "size": 128,
  "bleed": 1,
  "assets": [
    { "png": "sources/glyph-high.png", "sdf": { "contour": 128, "insideHigh": true, "ticksPerPixel": 16 } },
    { "png": "sources/glyph-low.png", "sdf": { "contour": 128, "insideHigh": false, "ticksPerPixel": 8 } },
    { "png": "sources/gray-icon.png" }
  ]
}
```

## 测试

```sh
npm test
```

覆盖读数登记与距离换算、PNG 编解码（含全部行过滤器）、128×128 单页混排验收、轮廓内外两像素内 ≤1/8 原像素误差、边缘/角/半像素不借样、工作台孔边与外边内缩，以及命令行工具链端到端。

## 源码布局

`web/core/` 存放领域计算和格式读写，其中 `web/core/sdf/` 是距离场字形模块；`web/ui/` 负责浏览器输入、显示与下载；`tools/` 是复用同一核心的命令行工具；`test/` 是 Node 内置 test runner 测试。
