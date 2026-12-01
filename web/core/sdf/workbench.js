import { samplePageRed,sampleGlyphRed,pageDistance,covers } from './sample.js';
import { readingToDistance } from './descriptor.js';

// 工作台成品图：在字形自己的原画布坐标上逐像素取样，只做一次双线性读取，
// 距离不小于零的像素视为字内。inset>0 时给出向内收缩 inset 个原像素的结果。
export function renderGlyph(page,sprite,{inset=0,scale=2}={}) {
  const {frame,source,sdf}=sprite;
  const width=source.w, height=source.h;
  const out={width,height,data:new Uint8ClampedArray(width*height*4)};
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const distance=pageDistance(page,frame,sdf,x,y);
    const inside=covers(distance,inset);
    const index=(y*width+x)*4;
    if(inside) {
      // 用灰度展示距离强度：越靠内越亮，仍保持不透明。
      const shade=Math.max(0,Math.min(255,Math.round(128+Math.min(distance,4)*sdf.ticksPerPixel*0.5)));
      out.data.set([shade,shade,shade,255],index);
    }
  }
  return scale===1?out:upscale(out,scale);
}
function upscale(image,scale) {
  const out={width:image.width*scale,height:image.height*scale,data:new Uint8ClampedArray(image.width*image.height*scale*scale*4)};
  for(let y=0;y<out.height;y++) for(let x=0;x<out.width;x++) {
    const sx=Math.floor(x/scale), sy=Math.floor(y/scale);
    out.data.set(image.data.subarray((sy*image.width+sx)*4,(sy*image.width+sx)*4+4),(y*out.width+x)*4);
  }
  return out;
}

// 探针：返回图集一次双线性读数、换算距离与覆盖结果；提供原图时额外给出参考读数。
export function probe(page,sprite,image,x,y) {
  const pageReading=samplePageRed(page,sprite.frame,x,y);
  const distance=readingToDistance(pageReading,sprite.sdf);
  const result={x,y,pageReading,distance,inside:covers(distance)};
  if(image) {
    const referenceReading=sampleGlyphRed(image,x,y);
    result.referenceReading=referenceReading;
    result.referenceDistance=readingToDistance(referenceReading,sprite.sdf);
  }
  return result;
}
