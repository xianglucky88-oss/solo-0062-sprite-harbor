import { pageName } from './page-name.js';

function rectJson({x,y,w,h}) { return {x,y,w,h}; }

function quadJson({source,atlas,uv}) {
  return { source:rectJson(source),atlas:rectJson(atlas),uv:rectJson(uv) };
}

export function manifest(result) {
  const pages=Array.from({length:result.pages},(_,index)=>pageName(index));
  if(result.mode==='mesh') return {
    version:2, mode:'mesh', size:result.size, bleed:0, pages,
    sprites:result.entries.map(({key,page,image,rect,box,quads,empty})=>({
      key,page,
      source:{ w:image.width,h:image.height },
      trim:rectJson(rect),
      origin:rectJson(box),
      mesh:quads.map(quadJson),
      empty,
    })),
  };
  return {
    version:1, size:result.size, bleed:result.bleed, pages,
    sprites:result.entries.map(({key,page,image,rect,frame,empty})=>({
      key,page,frame:rectJson(frame),source:{ w:image.width,h:image.height },trim:rectJson(rect),empty,
    })),
  };
}
