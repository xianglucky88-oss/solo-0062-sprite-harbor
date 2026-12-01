import { trim } from './trim.js';
import { meshRects, alphaMask } from './mesh.js';
import { assetKey } from './keys.js';
import { packingOrder } from './order.js';

function prepare(assets,size) {
  if(!assets.length||assets.length>32) throw new Error('请提供 1 到 32 张素材。');
  const seen=new Set();
  return assets.map(asset=>{
    const key=assetKey(asset.name);
    if(seen.has(key)) throw new Error(`素材名重复：${key}`);
    seen.add(key);
    const item=trim(asset), {rect,image,empty}=item;
    if(!empty&&(rect.w>size||rect.h>size)) throw new Error(`${key} 的裁切区域超出图集边长。`);
    if(empty) return {...item,key,w:1,h:1,rects:[],rows:[]};
    const mask=alphaMask(image,rect);
    return {...item,key,w:rect.w,h:rect.h,rects:meshRects(image,rect),rows:maskRuns(mask,rect.w,rect.h)};
  });
}

/** 每行非零透明度像素的连续区间，装箱碰撞只比较区间，不逐像素扫描。 */
function maskRuns(mask,width,height) {
  const rows=[];
  for(let y=0;y<height;y++) {
    const runs=[];
    let start=-1;
    for(let x=0;x<width;x++) {
      if(mask[y*width+x]) { if(start<0) start=x; }
      else if(start>=0) { runs.push([start,x-1]); start=-1; }
    }
    if(start>=0) runs.push([start,width-1]);
    rows.push(runs);
  }
  return rows;
}

function emptyPage(size) {
  return { size,rows:Array.from({length:size},()=>[]),placed:[] };
}

function collides(page,item,left,top) {
  if(left+item.rect.w>page.size||top+item.rect.h>page.size) return true;
  const rows=page.rows;
  for(let y=0;y<item.rect.h;y++) {
    const runs=item.rows[y];
    if(!runs.length) continue;
    const row=rows[top+y];
    if(!row.length) continue;
    for(const [from,to] of runs) {
      const a=left+from, b=left+to;
      for(const [start,end] of row) if(a<=end&&start<=b) return true;
    }
  }
  return false;
}

function reserve(page,item,left,top) {
  for(let y=0;y<item.rect.h;y++) {
    const runs=item.rows[y];
    if(!runs.length) continue;
    const row=page.rows[top+y];
    for(const [from,to] of runs) row.push([left+from,left+to]);
  }
  page.placed.push({ ...item,box:{ x:left,y:top,w:item.rect.w,h:item.rect.h } });
}

function crowdedCandidates(page) {
  const points=[];
  for(const entry of page.placed) {
    points.push([entry.box.x+entry.box.w,entry.box.y],[entry.box.x,entry.box.y+entry.box.h]);
  }
  return points;
}

function linearCandidates(page,item) {
  const points=[];
  const maxLeft=page.size-item.rect.w, maxTop=page.size-item.rect.h;
  for(let top=0;top<=maxTop;top++) for(let left=0;left<=maxLeft;left++) points.push([left,top]);
  return points;
}

/**
 * 优先放到左上角；其余按已放素材的右下贴边点试探，最后对小图集线性扫描。
 * 1024 级图集不做平方级扫描，避免拖慢浏览器。
 */
function place(page,item,exhaustive) {
  if(!collides(page,item,0,0)) { reserve(page,item,0,0); return true; }
  for(const [left,top] of crowdedCandidates(page)) {
    if(!collides(page,item,left,top)) { reserve(page,item,left,top); return true; }
  }
  if(!exhaustive) return false;
  const maxLeft=page.size-item.rect.w, maxTop=page.size-item.rect.h;
  for(let top=0;top<=maxTop;top++) for(let left=0;left<=maxLeft;left++) {
    if(!collides(page,item,left,top)) { reserve(page,item,left,top); return true; }
  }
  return false;
}

function quadsFor(entry,size) {
  const box=entry.box, trimRect=entry.rect;
  return entry.rects.map(source=>{
    const atlas={ x:box.x+source.x-trimRect.x,y:box.y+source.y-trimRect.y,w:source.w,h:source.h };
    return {
      source:{ x:source.x,y:source.y,w:source.w,h:source.h },
      atlas,
      uv:{
        x:atlas.x/size,y:atlas.y/size,w:atlas.w/size,h:atlas.h/size,
        corners:[
          [atlas.x/size,atlas.y/size],
          [(atlas.x+atlas.w)/size,atlas.y/size],
          [(atlas.x+atlas.w)/size,(atlas.y+atlas.h)/size],
          [atlas.x/size,(atlas.y+atlas.h)/size],
        ],
      },
    };
  });
}

/**
 * 零外扩网格装箱。
 *
 * 不同素材的外接矩形允许相交，唯一约束是同一页上一个像素不能被两张素材
 * 的非零透明度区域同时占用。素材只平移、不旋转；网格坐标记录其在原画布
 * 坐标系里的位置，运行时按原偏移逐格绘制即可与源图重合。
 *
 * 返回的 entries 中每个素材带有 box（裁切区域在页上的位置）与 quads
 * （网格矩形；atlas 为页内绝对坐标，uv 为归一化纹理坐标）。
 */
export function packMesh(assets,size) {
  const items=packingOrder(prepare(assets,size));
  const exhaustive=size<=256;
  const pages=[];
  for(const item of items) {
    if(item.empty) {
      if(!pages.length) pages.push(emptyPage(size));
      pages[0].placed.push({ ...item,box:{ x:0,y:0,w:1,h:1 },rects:[] });
      continue;
    }
    let target=pages.find(page=>place(page,item,exhaustive));
    if(!target) {
      target=emptyPage(size);
      pages.push(target);
      if(!place(target,item,true)) throw new Error(`${item.key} 无法放入 ${size} × ${size} 图集。`);
    }
  }
  const entries=pages.flatMap((page,index)=>page.placed.map(({rects,...entry})=>({
    ...entry,page:index,slot:entry.box,quads:quadsFor({...entry,rects},size),
  })));
  const triangles=entries.reduce((sum,entry)=>sum+entry.quads.length*2,0);
  return { mode:'mesh',size,bleed:0,entries,pages:pages.length,triangles };
}
