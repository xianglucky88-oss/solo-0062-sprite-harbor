// 工作台可控制的未压缩像素缓冲统一记账：原图、预览、图集页都计入。
// 已编码的输入（File/Blob）与成品（toBlob 输出）不经此记账。
export const MEMORY_LIMIT=16*1024*1024; // 16 MiB
let live=0, peak=0;
export class MemoryLimitError extends Error {}
export function acquire(bytes) {
  if(!Number.isInteger(bytes)||bytes<=0) throw new Error('像素缓冲大小必须为正整数。');
  if(live+bytes>MEMORY_LIMIT) throw new MemoryLimitError(`未压缩像素缓冲将超过 16 MiB 上限（当前 ${live}，申请 ${bytes}）。`);
  live+=bytes; peak=Math.max(peak,live); return bytes;
}
export function release(bytes) {
  if(live<bytes) throw new Error('释放了超出登记数量的像素缓冲。');
  live-=bytes;
}
export function liveBytes() { return live; }
export function peakBytes() { return peak; }
export function resetPeak() { const value=peak; peak=live; return value; }
// 仅供测试复位全局记账；生产代码不调用。
export function _resetForTesting() { live=0; peak=0; }
