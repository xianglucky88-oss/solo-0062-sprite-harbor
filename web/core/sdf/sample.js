import { readingToDistance } from './descriptor.js';

function clampIndex(value,count) { return value<0?0:value>count-1?count-1:value; }

// 读取某张图像在整数像素中心上的红通道。
function redAt(image,x,y) {
  return image.data[(y*image.width+x)*4];
}

// 把一张字形当作单独的原图做一次双线性读取。
// 整数坐标落在像素中心，坐标越过边缘最多半个原像素时，用这张字形自身的末端样本延续。
export function sampleGlyphRed(image,x,y) {
  const left=Math.floor(x), top=Math.floor(y), fx=x-left, fy=y-top;
  const x0=clampIndex(left,image.width), x1=clampIndex(left+1,image.width);
  const y0=clampIndex(top,image.height), y1=clampIndex(top+1,image.height);
  const p00=redAt(image,x0,y0), p10=redAt(image,x1,y0), p01=redAt(image,x0,y1), p11=redAt(image,x1,y1);
  const topRow=p00*(1-fx)+p10*fx, bottomRow=p01*(1-fx)+p11*fx;
  return topRow*(1-fy)+bottomRow*fy;
}

// 游戏端在图集页上用唯一的纹理坐标做一次双线性读取（与 GPU CLAMP_TO_EDGE 语义一致）。
// frame 原点 frame.x/frame.y 是原画布像素 (0,0) 的左边缘，其中心在 frame+0.5；
// 外扩边框位于 frame-1。局部坐标先夹到 [-0.5,w-0.5]（最多越过边缘半个原像素），
// 四个采样纹素即 frame+floor(local) 与 frame+floor(local)+1，权重取 local 的小数部分；
// 越过边缘（如 local=-0.5）时两个纹素都落在 frame-1 的末端样本上，
// 因此借不到同页图标或另一张字形。
export function samplePageRed(page,frame,x,y) {
  const localX=Math.max(-0.5,Math.min(frame.w-0.5,x));
  const localY=Math.max(-0.5,Math.min(frame.h-0.5,y));
  const left=Math.floor(localX), top=Math.floor(localY);
  const fx=localX-left, fy=localY-top;
  const x0=clampIndex(frame.x+left,page.width), x1=clampIndex(frame.x+left+1,page.width);
  const y0=clampIndex(frame.y+top,page.height), y1=clampIndex(frame.y+top+1,page.height);
  const p00=redAt(page,x0,y0), p10=redAt(page,x1,y0), p01=redAt(page,x0,y1), p11=redAt(page,x1,y1);
  const topRow=p00*(1-fx)+p10*fx, bottomRow=p01*(1-fx)+p11*fx;
  return topRow*(1-fy)+bottomRow*fy;
}

// 原 PNG 红通道双线性取样后换算出的参考距离（字内为正，单位：原像素）。
export function referenceDistance(image,descriptor,x,y) {
  return readingToDistance(sampleGlyphRed(image,x,y),descriptor);
}

// 游戏端经图集页一次双线性读取后换算出的距离。
export function pageDistance(page,frame,descriptor,x,y) {
  return readingToDistance(samplePageRed(page,frame,x,y),descriptor);
}

// 距离转覆盖：d>=0 为字内。收缩 inset 个原像素后，覆盖条件变为 d>=inset。
export function covers(distance,inset=0) { return distance>=inset; }
