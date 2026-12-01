import { distanceTransform } from './edt.js';
// 为一张精灵的透明像素着色。只允许借用同一精灵、同一切片内非零 Alpha 像素的 RGB；
// 以原图像素中心的直线（欧氏）距离为准，最近源点距离记为 dmin，
// 凡距离不超过 dmin+1（平方距离不超过 dmin²+2dmin+1）的源点都算近邻，
// 各通道着色值取这些近邻颜色的凸组合（小半径取算术平均，大透明内腔退化为最近源点颜色），
// 因此必然落在近邻最小值与最大值之间。
// 所有像素的 Alpha 与非零 Alpha 像素的 RGB 原样保留。
//
// 着色域 = 紧贴轮廓的裁切框向外扩 bleed 像素（钳制在原图范围内），
// 与 transfer 的取样矩形完全一致：原画布里紧贴轮廓的透明带在裁边后仍保留可取样位置，
// 轮廓内部的透明窄缝在裁切框内同样处理。
const EXACT_RADIUS_LIMIT=4; // 轮廓附近的透明点 dmin 通常为 1~2，精确枚举代价很小
export function colorizeEdges(image,rect,bleed=0) {
  const {width,height,data}=image;
  const output=new Uint8ClampedArray(data);
  // 着色域与 transfer 的取样矩形保持一致：裁切框向外扩 bleed 像素并钳制在原图内。
  const x0=Math.max(0,rect.x-bleed), y0=Math.max(0,rect.y-bleed);
  const x1=Math.min(width,rect.x+rect.w+bleed), y1=Math.min(height,rect.y+rect.h+bleed);
  const w=x1-x0,h=y1-y0;
  const offsetOf=(lx,ly)=>((y0+ly)*width+(x0+lx))*4;
  // 距离变换工作在着色域局部坐标 (lx,ly) 上，offsetOf 负责映射回原图。
  const isSource=(lx,ly)=>data[offsetOf(lx,ly)+3]!==0;
  const {dist2,label}=distanceTransform(w,h,isSource);
  const EPS=1e-9;
  for(let ly=0;ly<h;ly++) for(let lx=0;lx<w;lx++) {
    const local=ly*w+lx;
    const base=offsetOf(lx,ly);
    if(data[base+3]!==0) continue;
    const nearest=label[local];
    if(nearest<0) continue; // 全透明精灵：无颜色可借，保持全透明
    const dmin=Math.sqrt(dist2[local]);
    // “直线距离最多多一个像素”：D ≤ dmin+1
    const limitSquared=(dmin+1)*(dmin+1)+EPS;
    const radius=Math.ceil(dmin+1);
    if(radius>EXACT_RADIUS_LIMIT) {
      // 深内腔透明点：最近源点本身就是近邻成员，其颜色天然落在近邻最小/最大值之间。
      const nlx=nearest%w,nly=(nearest/w)|0;
      const from=offsetOf(nlx,nly);
      output[base]=data[from]; output[base+1]=data[from+1]; output[base+2]=data[from+2];
      continue;
    }
    let r=0,g=0,b=0,count=0;
    const sx0=Math.max(0,lx-radius),sx1=Math.min(w-1,lx+radius);
    const sy0=Math.max(0,ly-radius),sy1=Math.min(h-1,ly+radius);
    for(let sy=sy0;sy<=sy1;sy++) for(let sx=sx0;sx<=sx1;sx++) {
      const dx=sx-lx,dy=sy-ly;
      if(dx*dx+dy*dy>limitSquared) continue;
      const index=offsetOf(sx,sy);
      if(data[index+3]===0) continue;
      r+=data[index];g+=data[index+1];b+=data[index+2];count++;
    }
    if(!count) continue;
    output[base]=Math.round(r/count);
    output[base+1]=Math.round(g/count);
    output[base+2]=Math.round(b/count);
    // Alpha 保持 0
  }
  return {width,height,data:output};
}
