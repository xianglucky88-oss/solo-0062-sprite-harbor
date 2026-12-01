import { clampCoordinate } from './clamp.js';
export function transfer(target,{image,rect,slot,frame,empty,edgeMode}) {
  if(empty) return;
  for(let y=slot.y;y<slot.y+slot.h;y++) for(let x=slot.x;x<slot.x+slot.w;x++) {
    const lx=x-frame.x, ly=y-frame.y;
    const inside=lx>=0&&ly>=0&&lx<rect.w&&ly<rect.h;
    const from=((rect.y+ly)*image.width+(rect.x+lx))*4;
    const to=(y*target.width+x)*4;
    if(edgeMode==='bleed') {
      // 框内：透明像素已在精灵自身切片内完成着色，直接复制。
      // 外扩环：保持 Alpha=0；落在原图内的环像素带着借来的 RGB，超出原图范围时
      // 回退到最近的边缘像素 RGB（仍是同精灵颜色），避免把黑场带进直通双线性取样。
      if(inside) for(let c=0;c<4;c++) target.data[to+c]=image.data[from+c];
      else {
        const sx=rect.x+clampCoordinate(lx,rect.w), sy=rect.y+clampCoordinate(ly,rect.h);
        const edge=(sy*image.width+sx)*4;
        target.data[to]=image.data[edge];
        target.data[to+1]=image.data[edge+1];
        target.data[to+2]=image.data[edge+2];
        target.data[to+3]=0;
      }
    } else {
      // clamp：沿用边缘像素钳制的旧行为。
      const sx=rect.x+clampCoordinate(lx,rect.w), sy=rect.y+clampCoordinate(ly,rect.h);
      const edge=(sy*image.width+sx)*4;
      for(let c=0;c<4;c++) target.data[to+c]=image.data[edge+c];
    }
  }
}
