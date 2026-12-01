import { crc32 } from './crc32.js';
const encoder=new TextEncoder();
export function pngChunk(type,data=new Uint8Array(0)) {
  const typeBytes=encoder.encode(type);
  const body=new Uint8Array(typeBytes.length+data.length);
  body.set(typeBytes,0); body.set(data,typeBytes.length);
  const out=new Uint8Array(12+data.length);
  const view=new DataView(out.buffer);
  view.setUint32(0,data.length);
  out.set(body,4);
  view.setUint32(8+data.length,crc32(body));
  return out;
}
export function parseChunks(bytes) {
  const signature=[137,80,78,71,13,10,26,10];
  if(bytes.length<8+25||signature.some((value,index)=>bytes[index]!==value)) throw new Error('不是有效的 PNG：签名不匹配。');
  const chunks=[];
  let offset=8;
  while(offset+8<=bytes.length) {
    const view=new DataView(bytes.buffer,bytes.byteOffset);
    const length=view.getUint32(offset), start=offset+8;
    if(length>bytes.length||start+4+length>bytes.length) throw new Error('PNG 数据块长度越界。');
    const type=String.fromCharCode(...bytes.slice(start-4,start));
    if(!/^[A-Za-z]{4}$/.test(type)) throw new Error('PNG 数据块类型非法。');
    const data=bytes.subarray(start,start+length);
    if(view.getUint32(start+length)!==crc32(bytes.subarray(start-4,start+length))) throw new Error(`PNG 数据块 ${type} 校验失败。`);
    chunks.push({type,data});
    offset=start+length+4;
  }
  if(offset!==bytes.length||!chunks.length||chunks[0].type!=='IHDR'||chunks[chunks.length-1].type!=='IEND') throw new Error('PNG 结构不完整。');
  return chunks;
}
