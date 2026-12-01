function sameColor(a,b) { return a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2]&&a[3]===b[3]; }
export function buildPalette(items) {
  const palette=[];
  const shared=[];
  function allocate(color) {
    palette.push([...color]);
    if(palette.length>256) throw new Error('合并后的调色板超过 256 个条目，无法写入 8 位索引 PNG。');
    return palette.length-1;
  }
  function sharedSlot(color) {
    const hit=shared.find(entry=>sameColor(entry.color,color));
    if(hit) return hit.slot;
    const slot=allocate(color);
    shared.push({color:[...color],slot});
    return slot;
  }
  const mapped=items.map(item=>{
    const map=new Map(), owned=new Set(item.asset.replaceable);
    for(const sourceIndex of new Set(item.asset.indices)) {
      const color=item.asset.palette[sourceIndex];
      map.set(sourceIndex,owned.has(sourceIndex)?allocate(color):sharedSlot(color));
    }
    for(const sourceIndex of item.asset.replaceable) {
      if(!map.has(sourceIndex)) map.set(sourceIndex,allocate(item.asset.palette[sourceIndex]));
    }
    return {...item,map};
  });
  return {palette,mapped};
}
