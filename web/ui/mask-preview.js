import { channelIndex } from '../core/mask-channels.js';
export function showMaskPreview(canvas,image,channel) {
  const ctx=canvas.getContext('2d');
  if(!image) { ctx.clearRect(0,0,canvas.width,canvas.height); return; }
  canvas.width=image.width; canvas.height=image.height;
  if(channel==='all') { ctx.putImageData(new ImageData(image.data,image.width,image.height),0,0); return; }
  const at=channelIndex(channel), data=new Uint8ClampedArray(image.data.length);
  for(let index=0;index<image.width*image.height;index++) {
    const value=image.data[index*4+at];
    data.set([value,value,value,255],index*4);
  }
  ctx.putImageData(new ImageData(data,image.width,image.height),0,0);
}
