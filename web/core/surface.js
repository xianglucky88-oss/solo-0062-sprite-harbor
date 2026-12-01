import { acquire,release } from './budget.js';
// RGBA 未压缩页缓冲。surface 自身记账，dispose 后不得再访问 data。
export function surface(size) {
  const bytes=acquire(size*size*4);
  const data=new Uint8ClampedArray(size*size*4);
  return { width:size,height:size,bytes,data,disposed:false,dispose(){ if(this.disposed) return; this.disposed=true; release(this.bytes); this.data=null; } };
}
export function clearSurface(target) {
  target.data.fill(0);
}
