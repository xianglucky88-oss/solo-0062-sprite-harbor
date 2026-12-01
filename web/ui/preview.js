import { previewCode } from '../core/color.js';

// The canvas is an sRGB surface, so a Display P3 page cannot be shown
// truthfully without conversion.  Preview converts every page pixel to sRGB
// (clipping only for this on-screen approximation); downloaded pages keep
// their declared colour space and are never clipped.
export function showPreview(canvas,image,colorSpace='srgb') {
  const ctx=canvas.getContext('2d');
  if(!image) { ctx.clearRect(0,0,canvas.width,canvas.height); return; }
  let data=image.data;
  if(colorSpace&&colorSpace!=='srgb') {
    const copy=new Uint8ClampedArray(data);
    const cache=new Map();
    for(let index=0;index<copy.length;index+=4) {
      if(copy[index+3]===0) continue;
      const key=(copy[index]<<16)|(copy[index+1]<<8)|copy[index+2];
      let code=cache.get(key);
      if(!code) { code=previewCode([copy[index],copy[index+1],copy[index+2]],colorSpace,'srgb'); cache.set(key,code); }
      copy[index]=code[0]; copy[index+1]=code[1]; copy[index+2]=code[2];
    }
    data=copy;
  }
  canvas.width=image.width; canvas.height=image.height;
  ctx.putImageData(new ImageData(data,image.width,image.height),0,0);
}
