import { triangleCount } from './triangles.js';

export function utilization(result,page) {
  const entries=result.entries.filter(entry=>entry.page===page);
  if(result.mode==='mesh') {
    const area=entries.reduce((sum,entry)=>sum+(entry.empty?0:entry.rect.w*entry.rect.h),0);
    return { items:entries.length,triangles:triangleCount(entries),ratio:area/(result.size*result.size) };
  }
  const area=entries.reduce((sum,{slot})=>sum+slot.w*slot.h,0);
  return { items:entries.length,ratio:area/(result.size*result.size) };
}
