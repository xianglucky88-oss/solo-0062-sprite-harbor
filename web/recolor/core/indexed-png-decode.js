import { parseChunks } from './png-chunk.js';
import { inflate } from './stream-codec.js';
function paeth(left,up,upLeft) {
  const p=left+up-upLeft, pa=Math.abs(p-left), pb=Math.abs(p-up), pc=Math.abs(p-upLeft);
  return pa<=pb&&pa<=pc?left:pb<=pc?up:upLeft;
}
async function unfilter(raw,width,height) {
  const stride=width, out=new Uint8Array(stride*height);
  let pos=0;
  for(let row=0;row<height;row++) {
    const filter=raw[pos++], start=row*stride;
    if(pos+stride>raw.length) throw new Error('PNG 图像数据长度不足。');
    for(let column=0;column<stride;column++) {
      const value=raw[pos++], left=column>=1?out[start+column-1]:0;
      const up=row>=1?out[start-stride+column]:0, upLeft=row>=1&&column>=1?out[start-stride+column-1]:0;
      out[start+column]=filter===0?value
        :filter===1?value+left
        :filter===2?value+up
        :filter===3?value+((left+up)>>1)
        :filter===4?value+paeth(left,up,upLeft)
        :(()=>{throw new Error('PNG 使用了不支持的过滤器类型。');})();
    }
  }
  if(pos!==raw.length) throw new Error('PNG 图像数据存在多余字节。');
  return out;
}
export async function decodeIndexedPng(bytes) {
  const chunks=parseChunks(bytes);
  const ihdr=chunks[0].data;
  if(ihdr.length!==13) throw new Error('PNG IHDR 长度非法。');
  const view=new DataView(ihdr.buffer,ihdr.byteOffset);
  const width=view.getUint32(0), height=view.getUint32(4);
  const bitDepth=ihdr[8], colorType=ihdr[9], compression=ihdr[10], filter=ihdr[11], interlace=ihdr[12];
  if(bitDepth!==8) throw new Error('换装素材必须是 8 位 PNG。');
  if(colorType!==3) throw new Error('换装素材必须是索引（调色板）PNG。');
  if(compression!==0||filter!==0) throw new Error('PNG 使用了不支持的压缩或过滤方案。');
  if(interlace!==0) throw new Error('换装素材必须是非隔行 PNG。');
  if(width<1||height<1||width>1024||height>1024) throw new Error('换装素材边长必须在 1 到 1024 之间。');
  let plte=null, trns=new Uint8Array(0), idat=[];
  for(const {type,data} of chunks.slice(1)) {
    if(type==='PLTE') plte=data;
    else if(type==='tRNS') trns=data;
    else if(type==='IDAT') idat.push(data);
  }
  if(!plte||plte.length<3||plte.length%3) throw new Error('索引 PNG 缺少合法的 PLTE 数据块。');
  const paletteCount=plte.length/3;
  if(paletteCount>256) throw new Error('PNG 调色板条目数超过 256。');
  if(trns.length>paletteCount) throw new Error('tRNS 条目数与调色板不匹配。');
  const palette=Array.from({length:paletteCount},(_,index)=>{
    const offset=index*3;
    return [plte[offset],plte[offset+1],plte[offset+2],index<trns.length?trns[index]:255];
  });
  const raw=await inflate(concat(idat));
  const indices=await unfilter(raw,width,height);
  for(const index of indices) if(index>=paletteCount) throw new Error('像素引用了调色板之外的索引。');
  return {width,height,indices,palette};
}
function concat(list) {
  const total=list.reduce((sum,part)=>sum+part.length,0);
  const out=new Uint8Array(total);
  let offset=0;
  for(const part of list) { out.set(part,offset); offset+=part.length; }
  return out;
}
