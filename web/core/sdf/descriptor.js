// 距离场字形的登记信息。红通道读数以 contour 为轮廓（常规为 128），
// insideHigh 表示字内读数高于轮廓；ticksPerPixel 是一个原像素对应的读数刻度数。
// 色彩描述与 Alpha 不参与字形读数，全透明稿也按原画布保留。
export function makeSdfDescriptor({contour=128,insideHigh=true,ticksPerPixel=16} = {}) {
  if(!Number.isInteger(contour)||contour<1||contour>254) throw new Error('轮廓读数必须在 1 到 254 之间。');
  if(typeof insideHigh!=='boolean') throw new Error('字内高低标记必须是布尔值。');
  if(!Number.isInteger(ticksPerPixel)||ticksPerPixel<1||ticksPerPixel>128) throw new Error('每像素刻度数必须是 1 到 128 的整数。');
  return { contour,insideHigh,ticksPerPixel };
}
export function normalizeSdfDescriptor(source= {}) {
  return makeSdfDescriptor({contour:source.contour,insideHigh:source.insideHigh,ticksPerPixel:source.ticksPerPixel});
}
// 单个红通道读数到带符号距离（原像素，字内为正）。
export function readingToDistance(reading,descriptor) {
  const signed=descriptor.insideHigh ? reading-descriptor.contour : descriptor.contour-reading;
  return signed/descriptor.ticksPerPixel;
}
