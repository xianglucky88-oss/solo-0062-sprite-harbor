export function utilization(result,page) {
  const entries=result.entries.filter(entry=>entry.page===page);
  const area=entries.reduce((sum,{slot})=>sum+slot.w*slot.h,0);
  return { items:entries.length,ratio:area/(result.size*result.size) };
}
