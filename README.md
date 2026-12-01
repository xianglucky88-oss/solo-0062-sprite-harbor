# 精灵图集装箱台

裁掉透明边、将精灵排入多页图集，为游戏制作交付 PNG 和可恢复锚点的坐标表。

## 启动

使用 Python 3 启动本地静态站点。浏览器打开 `http://127.0.0.1:8162`。

```sh
python3 -m http.server 8162 --bind 127.0.0.1 --directory web
```

页面自带演示，媒体与计算均在浏览器本地处理。界面使用原生 HTML、CSS 和 JavaScript ES 模块，无第三方运行时依赖。

## 操作

使用内置透明精灵或选择不超过 32 张同批 PNG。打包后逐页下载 PNG，并下载对应 JSON。消费端以 `frame` 从图集取样，再按 `trim.x`、`trim.y` 放回 `source` 尺寸的透明画布。全透明图保留 1×1 空帧并显式标记。

## 队伍换色（索引换装）

普通彩色素材继续使用上面的装箱台。同一角色按队伍换色的素材由美术另开换装作业，入口是 `web/recolor/recolor.html`。

导入要求：八位、非隔行、按 sRGB 解释的索引 PNG；每个素材在配置框指定 1 到 2 个可替换颜色的原始索引（每行 `素材名 索引 [索引]`）。即使两个索引的默认 RGBA 肉眼完全相同（例如队伍色与中性色共用同一默认外观），它们在图集中也会保留为不同的调色板槽位，换其中一个不会波及另一个。

交付物与现有管线并列：

- 逐页索引 PNG（PLTE + tRNS），逐像素数据仍是调色板索引，透明度写在 tRNS 中；
- `version: 2`、`kind: "indexed-recolor"` 的定位 JSON，`frame`/`trim`/`source` 语义不变，`colors` 给出每个精灵可替换槽位及其默认 RGBA。

游戏端离线入口在 `web/recolor/core/recolor-library.js`，只依赖导出的图集 PNG 与定位 JSON：

```js
import { loadRecolorAtlas } from './recolor/core/recolor-library.js';
const atlas = await loadRecolorAtlas(manifest, [page0Png, page1Png]); // 路径、Blob 或字节数组均可
const image = atlas.recolor('hero', [255, 0, 0]); // 按精灵名恢复原画布并替换 RGB，alpha 保持原值
atlas.restore('hero');                            // 恢复默认外观
atlas.restoreAll();
```

已读的页只解码一次并缓存在库中，换色只改写工作调色板的 RGB 分量，不需要重新打包或重新上传纹理；默认颜色、裁边偏移和每个像素原有的透明度均保留。

## 验收测试

```sh
npm test
```

测试用内置的零依赖 PNG 编解码器现场构造两张透明边不同的角色稿，覆盖：索引 4/9 默认 RGBA 相同（alpha 均为 128）时单独换色互不影响、两套队伍配色来回切换后恢复默认并按原画布逐像素比对、裁边偏移与透明通道还原，以及非 8 位/隔行/非索引 PNG 的拒绝。

## 源码布局

`web/core/` 存放领域计算和格式读写。`web/ui/` 负责浏览器输入、显示与下载。`web/main.js` 接线并协调这两部分。换装作业的对应代码在 `web/recolor/core/` 与 `web/recolor/ui/`，页面入口为 `web/recolor/recolor-main.js`；Node 验收测试在 `test/`。
