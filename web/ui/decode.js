import { acquire,release } from '../core/budget.js';
import { pngDimensions } from './png-header.js';

// 解码台面：单块共享离屏画布，仅在单次解码期间存在，用完缩回 1×1 释放后备存储，
// 不保留任何常驻像素。16 MiB 预算记账的是需求点名的三类工作台缓冲：
// 解码出的原图（ImageData）、预览画布后备、图集页 surface；编码输入/成品与浏览器内部位图不经此账。
let scratch=null, scratchContext=null;
function getScratchContext(width,height) {
  if(!scratch) {
    scratch=typeof OffscreenCanvas==='function' ? new OffscreenCanvas(1,1) : document.createElement('canvas');
    scratchContext=scratch.getContext('2d');
  }
  scratch.width=width; scratch.height=height;
  return scratchContext;
}
function releaseScratch() {
  if(scratch) { scratch.width=1; scratch.height=1; }
}

// 解码单个编码 PNG；返回的 image 计入像素预算，调用方必须 dispose。
export async function decodeImage(source) {
  const [width,height]=await pngDimensions(source);
  if(width<1||height<1||width>1024||height>1024) throw new Error(`${source.name} 的最大边长是 1024。`);
  const context=getScratchContext(width,height);
  const bitmap=await createImageBitmap(source);
  try {
    context.clearRect(0,0,width,height);
    context.drawImage(bitmap,0,0,width,height);
  } finally { bitmap.close(); }
  const imageData=context.getImageData(0,0,width,height);
  releaseScratch();
  const bytes=acquire(imageData.data.byteLength);
  return { name:source.name,width,height,data:imageData.data,
    dispose(){ if(this.data){ release(bytes); this.data=null; } } };
}
