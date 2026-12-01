import { transfer } from './transfer.js';
// 流式绘制一页：同一时刻只持有一个解码源缓冲，逐张解码、搬运、释放。
// onYield 在每个 await 边界后被调用；返回 false 表示任务已过期，立即中止。
export async function paintPageStreaming(result,page,{decode,target,onYield=()=>true}) {
  for(const entry of result.entries) {
    if(entry.page!==page) continue;
    if(entry.empty) continue;
    const image=await decode(entry.source);
    try {
      if(!onYield()) return false;
      transfer(target,entry,image);
    } finally { image.dispose(); }
    if(!onYield()) return false;
  }
  return true;
}
