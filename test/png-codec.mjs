import { deflateSync, inflateSync } from 'node:zlib';
const SIGNATURE=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
const CRC_TABLE=(()=>{
  const table=new Uint32Array(256);
  for(let n=0;n<256;n++) {
    let c=n;
    for(let k=0;k<8;k++) c=c&1?0xedb88320^(c>>>1):c>>>1;
    table[n]=c>>>0;
  }
  return table;
})();
function crc32(buffers) {
  let c=0xffffffff;
  for(const buffer of buffers) for(const byte of buffer) c=CRC_TABLE[(c^byte)&0xff]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
function chunk(type,data) {
  const out=Buffer.alloc(12+data.length);
  out.writeUInt32BE(data.length,0);
  out.write(type,4,'ascii');
  data.copy(out,8);
  out.writeUInt32BE(crc32([Buffer.from(type,'ascii'),data]),8+data.length);
  return out;
}
export function encodePng({width,height,data}) {
  const stride=width*4, raw=Buffer.alloc((stride+1)*height);
  for(let y=0;y<height;y++) {
    raw[y*(stride+1)]=0;
    Buffer.from(data.buffer,data.byteOffset+y*stride,stride).copy(raw,y*(stride+1)+1);
  }
  const ihdr=Buffer.alloc(13);
  ihdr.writeUInt32BE(width,0); ihdr.writeUInt32BE(height,4);
  ihdr[8]=8; ihdr[9]=6;
  return Buffer.concat([SIGNATURE,chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
function paeth(a,b,c) {
  const p=a+b-c, pa=Math.abs(p-a), pb=Math.abs(p-b), pc=Math.abs(p-c);
  return pa<=pb&&pa<=pc?a:pb<=pc?b:c;
}
export function decodePng(buffer) {
  if(!buffer.subarray(0,8).equals(SIGNATURE)) throw new Error('不是 PNG 文件。');
  let offset=8,width=0,height=0; const idat=[];
  while(offset<buffer.length) {
    const length=buffer.readUInt32BE(offset), type=buffer.toString('ascii',offset+4,offset+8);
    const data=buffer.subarray(offset+8,offset+8+length);
    if(type==='IHDR') {
      width=data.readUInt32BE(0); height=data.readUInt32BE(4);
      if(data[8]!==8||data[9]!==6) throw new Error('仅支持 8 位 RGBA PNG。');
    } else if(type==='IDAT') idat.push(Buffer.from(data));
    else if(type==='IEND') break;
    offset+=12+length;
  }
  if(!width||!height||!idat.length) throw new Error('PNG 缺少 IHDR 或 IDAT。');
  const raw=inflateSync(Buffer.concat(idat)), stride=width*4;
  const out=new Uint8ClampedArray(width*height*4);
  let prev=new Uint8Array(stride);
  for(let y=0;y<height;y++) {
    const filter=raw[y*(stride+1)], line=raw.subarray(y*(stride+1)+1,(y+1)*(stride+1));
    const cur=new Uint8Array(stride);
    for(let x=0;x<stride;x++) {
      const a=x>=4?cur[x-4]:0, b=prev[x], c=x>=4?prev[x-4]:0;
      let value;
      switch(filter) {
        case 0: value=line[x]; break;
        case 1: value=line[x]+a; break;
        case 2: value=line[x]+b; break;
        case 3: value=line[x]+((a+b)>>1); break;
        case 4: value=line[x]+paeth(a,b,c); break;
        default: throw new Error(`未知 PNG 滤镜：${filter}`);
      }
      cur[x]=value&0xff;
    }
    out.set(cur,y*stride);
    prev=cur;
  }
  return {width,height,data:out};
}
