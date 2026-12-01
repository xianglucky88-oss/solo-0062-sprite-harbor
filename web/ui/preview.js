import { acquire,release } from '../core/budget.js';

// 预览画布的未压缩后备缓冲同样计入 16 MiB；尺寸切换时重新记账。
let tracked={ canvas:null, bytes:0, width:0, height:0 };
function resizeTracked(canvas,width,height) {
  if(tracked.canvas===canvas && tracked.width===width && tracked.height===height) return;
  if(tracked.canvas) release(tracked.bytes);
  const bytes=acquire(width*height*4);
  tracked={ canvas, bytes, width, height };
}
export function showPreview(canvas,image) {
  if(!image) {
    if(tracked.canvas===canvas) { release(tracked.bytes); tracked={ canvas:null, bytes:0, width:0, height:0 }; }
    canvas.width=1; canvas.height=1;
    canvas.getContext('2d').clearRect(0,0,1,1);
    return;
  }
  resizeTracked(canvas,image.width,image.height);
  canvas.width=image.width; canvas.height=image.height;
  canvas.getContext('2d').putImageData(new ImageData(image.data,image.width,image.height),0,0);
}
