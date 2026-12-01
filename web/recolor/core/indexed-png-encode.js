import { pngChunk } from './png-chunk.js';
import { deflate } from './stream-codec.js';
export async function encodeIndexedPng({width,height,indices,palette}) {
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1) throw new Error('图集尺寸非法。');
  if(indices.length!==width*height) throw new Error('索引数据与图集尺寸不一致。');
  if(palette.length<1||palette.length>256) throw new Error('调色板必须包含 1 到 256 个条目。');
  const ihdr=new Uint8Array(13), view=new DataView(ihdr.buffer);
  view.setUint32(0,width); view.setUint32(4,height);
  ihdr[8]=8; ihdr[9]=3; ihdr[10]=0; ihdr[11]=0; ihdr[12]=0;
  const plte=new Uint8Array(palette.length*3);
  palette.forEach(([r,g,b],index)=>plte.set([r,g,b],index*3));
  let trnsLength=0;
  for(let index=palette.length-1;index>=0;index--) {
    if(palette[index][3]!==255) { trnsLength=index+1; break; }
  }
  const trns=new Uint8Array(trnsLength);
  for(let index=0;index<trnsLength;index++) trns[index]=palette[index][3];
  const stride=width, raw=new Uint8Array((stride+1)*height);
  for(let row=0;row<height;row++) {
    raw[row*(stride+1)]=0;
    raw.set(indices.subarray(row*stride,(row+1)*stride),row*(stride+1)+1);
  }
  const imageData=await deflate(raw);
  const parts=[
    new Uint8Array([137,80,78,71,13,10,26,10]),
    pngChunk('IHDR',ihdr),
    pngChunk('sRGB',new Uint8Array([0])),
    pngChunk('PLTE',plte),
  ];
  if(trnsLength) parts.push(pngChunk('tRNS',trns));
  parts.push(pngChunk('IDAT',imageData),pngChunk('IEND'));
  return concat(parts);
}
function concat(list) {
  const total=list.reduce((sum,part)=>sum+part.length,0);
  const out=new Uint8Array(total);
  let offset=0;
  for(const part of list) { out.set(part,offset); offset+=part.length; }
  return out;
}
