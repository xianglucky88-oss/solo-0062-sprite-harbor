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

工作台的「碰撞 Alpha 阈值」默认 128。定位 JSON 中每张精灵额外带 `collision`：

```json
"collision": { "threshold": 128, "width": 12, "height": 10, "runs": [[2, 3, 8], [3, 3, 3], [4, 3, 3], [4, 6, 6], ...] }
```

`runs` 的每项是 `[行, 起始列, 结束列]`，行列均为源 PNG 原画布的像素坐标；像素格 `(x, y)` 占据单位方格 `[x, x+1) × [y, y+1)`。只有 Alpha 达到阈值的像素才计入，外扩像素不进入碰撞区，图集边长与外扩只影响 `frame` 和装箱，碰撞数据保持不变。

## 离线碰撞查询

服务器只收定位 JSON，纹理页留在客户端。查询入口不加载纹理或源 PNG：

```sh
node tools/collide.mjs sprites.json <精灵 A> <A 起点 x> <A 起点 y> <A 终点 x> <A 终点 y> <精灵 B> <B 起点 x> <B 起点 y> <B 终点 x> <B 终点 y>
```

位置是精灵原画布左上角在源画布坐标系的整数坐标，两个精灵在归一化时间 `0..1` 内各自匀速平移。输出这一帧内两者发生正面积重叠的全部连续时段，按先后排列，端点写成最简分数：

```json
[
  { "start": { "numerator": 1, "denominator": 9, "overlaps": false }, "end": { "numerator": 1, "denominator": 3, "overlaps": false }, "startIncluded": false, "endIncluded": false }
]
```

`overlaps` 标明端点本身是否属于重叠区间，`startIncluded`/`endIncluded` 给出该端点是否落在帧内。只共边或共点不算重叠；两个时段若只在一个未重叠的端点相接，仍分别保留。

同一入口的可编程版本是 `web/core/collision-query.js` 的 `queryCollisions(manifest, aName, aFrom, aTo, bName, bFrom, bTo)`，同样只用定位 JSON。

## 测试

```sh
npm test
```

## 源码布局

`web/core/` 存放领域计算和格式读写（`collision.js` 抽取碰撞区，`collision-query.js` 求解重叠时段）。`web/ui/` 负责浏览器输入、显示与下载。`web/main.js` 接线并协调这两部分。`tools/collide.mjs` 是离线查询命令行入口。
