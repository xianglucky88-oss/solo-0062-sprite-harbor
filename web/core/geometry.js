// 旧页空位用自由矩形列表描述：整页初始为一个自由矩形，
// 每占用一个槽位就从相交的自由矩形中扣掉它。
export function initialFree(size) {
  return [{ x:0,y:0,w:size,h:size }];
}

function positive(rect) { return rect.w>0&&rect.h>0; }

// 从自由矩形列表中扣掉 occupied，返回互不重叠的新自由矩形列表。
export function removeRect(freeList,occupied) {
  const next=[];
  for(const free of freeList) {
    if(occupied.x>=free.x+free.w||occupied.x+occupied.w<=free.x
      ||occupied.y>=free.y+free.h||occupied.y+occupied.h<=free.y) { next.push(free); continue; }
    const left=Math.max(occupied.x,free.x), right=Math.min(occupied.x+occupied.w,free.x+free.w);
    const top=Math.max(occupied.y,free.y), bottom=Math.min(occupied.y+occupied.h,free.y+free.h);
    const bands=[
      {x:free.x,y:free.y,w:left-free.x,h:free.h},
      {x:right,y:free.y,w:free.x+free.w-right,h:free.h},
      {x:left,y:free.y,w:right-left,h:top-free.y},
      {x:left,y:bottom,w:right-left,h:free.y+free.h-bottom},
    ];
    for(const band of bands) if(positive(band)) next.push(band);
  }
  return next;
}

// 最紧适配：选能容纳 w×h 的面积最小自由矩形，保证与交图顺序无关。
export function bestFit(freeList,w,h) {
  let best=null;
  for(const rect of freeList) {
    if(rect.w<w||rect.h<h) continue;
    if(!best
      ||rect.w*rect.h<best.w*best.h
      ||rect.w*rect.h===best.w*best.h&&rect.w<best.w
      ||rect.w===best.w&&rect.h===best.h&&rect.y<best.y
      ||rect.w===best.w&&rect.h===best.h&&rect.y===best.y&&rect.x<best.x) best=rect;
  }
  return best;
}

export function intersects(a,b) {
  return a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
}

export function contains(outer,inner) {
  return inner.x>=outer.x&&inner.y>=outer.y
    &&inner.x+inner.w<=outer.x+outer.w&&inner.y+inner.h<=outer.y+outer.h;
}

// 基于占用网格重建自由矩形：对每个未占用像素向右、向下扩展出最大轴对齐矩形，
// 取面积最大者并标记覆盖，直到覆盖全部自由像素。对占用块的处理顺序不敏感。
export function reconstructFree(size,occupied) {
  const blocked=Array.from({length:size},()=>new Uint8Array(size));
  for(const rect of occupied) {
    const x0=Math.max(0,rect.x), y0=Math.max(0,rect.y);
    const x1=Math.min(size,rect.x+rect.w), y1=Math.min(size,rect.y+rect.h);
    for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++) blocked[y][x]=1;
  }
  const free=[];
  for(;;) {
    let best=null;
    for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
      if(blocked[y][x]) continue;
      let maxW=0;
      while(x+maxW<size&&!blocked[y][x+maxW]) maxW++;
      let h=1;
      while(y+h<size) {
        let ok=true;
        for(let dx=0;dx<maxW;dx++) if(blocked[y+h][x+dx]) { ok=false; break; }
        if(!ok) break;
        h++;
      }
      const area=maxW*h;
      if(!best||area>best.w*best.h||(area===best.w*best.h&&(maxW>best.w||(maxW===best.w&&h>best.h))))
        best={x,y,w:maxW,h};
    }
    if(!best) break;
    free.push(best);
    for(let y=best.y;y<best.y+best.h;y++) for(let x=best.x;x<best.x+best.w;x++) blocked[y][x]=1;
  }
  return free;
}
