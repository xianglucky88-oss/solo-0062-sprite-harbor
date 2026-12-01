export function utilization(result,page,level=0) {
  const entries=result.entries.filter(entry=>entry.page===page);
  const mip=result.mode==='mip', size=mip?result.levels[level].size:result.size;
  const area=entries.reduce((sum,entry)=>{
    const box=mip?entry.frames[level]:entry.slot;
    return sum+box.w*box.h;
  },0);
  return { items:entries.length,ratio:area/(size*size) };
}
