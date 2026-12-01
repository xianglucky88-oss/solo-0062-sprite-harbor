# 精灵图集装箱台

裁掉透明边、将精灵排入多页图集，为游戏制作交付 PNG 和可恢复锚点的坐标表。港口的浮雕招牌是第二类作业：颜色稿与法线稿成对导入，成品在切换船灯与翻面时复用同一份文件。

## 启动

使用 Python 3 启动本地静态站点。浏览器打开 `http://127.0.0.1:8162`。

```sh
python3 -m http.server 8162 --bind 127.0.0.1 --directory web
```

页面自带演示：普通图集与招牌（受光预览）各一套示例，媒体与计算均在浏览器本地处理。界面使用原生 HTML、CSS 和 JavaScript ES 模块，无第三方运行时依赖。

```sh
npm test   # 离线验收测试（Node 22+）
```

## 普通图集作业

使用内置透明精灵或选择不超过 32 张同批 PNG。打包后逐页下载 PNG，并下载对应 JSON。消费端以 `frame` 从图集取样，再按 `trim.x`、`trim.y` 放回 `source` 尺寸的透明画布。全透明图保留 1×1 空帧并显式标记。

## 招牌作业

招牌成对导入：同画布尺寸的 8 位非隔行颜色 PNG 与法线 PNG。

- 颜色稿是 sRGB RGBA，决定画布上的可见位置与透明度，装入普通多页图集（sRGB 颜色稿按 sRGB 描述写出）。
- 法线稿只取 RGB 原通道读数；Alpha 与色彩描述不参与。红表示向右、蓝表示朝外；绿色默认向上，可按素材单独约定向下。
- 下载的法线页固定为一张 128×128 PNG，统一为向上约定。向下约定的稿在写入时把绿色反相，核对时同样以反相后的读数比对，方向读数逐像素精确保留。法线页写成 8 位非隔行 RGB PNG，不写 Alpha 与色彩描述。
- 每张招牌最多三条矩形定位：把原画布上的裁切矩形平移到法线页上的等尺寸矩形。定位覆盖每个可见像素；数据一致的多个招牌共用同一片法线。
- 定位 JSON 只含位置与取图信息，绝不含像素。预算放不下时明确报“单页法线预算内无法交付”，不降精度、不追加法线页。

### 受光

法线各通道从 0 至 255 线性映射到 −1 至 1 后归一化。照度为 `0.2 + 0.8 × max(0, n·l)`，在线性光下乘到原色，再转回 sRGB。镜像时位置绕原画布中心翻转，法线的左右分量同时翻转，灯向保持在画面坐标系。

### 离线绘制入口

`web/offline.js` 只读成品文件：

```js
import { assemble, renderAsset, renderAssetPng } from './web/offline.js';

const product = await assemble(files, manifestJson); // files: { 文件名: PNG 字节 }
const rgba = await renderAsset(product, 'harbor-first', { mirror: true, light: { x: 1, y: 0, z: 1 } });
const png = await renderAssetPng(product, 'harbor-second', { light: { x: 0, y: -1, z: 1 } });
```

按素材名、左右镜像开关和非零灯向还原原画布，全程复用同一份成品。

## 源码布局

`web/core/` 存放领域计算和格式读写（装箱、PNG 编解码、法线页、受光）。`web/ui/` 负责浏览器输入、显示与下载。`web/main.js` 接线并协调这两部分，`web/offline.js` 是只读成品的离线入口。
