// 最小 PNG 编解码：只处理 8 位真彩色带 Alpha（color type 6），无第三方依赖。
import { deflateSync,inflateSync } from 'node:zlib';
import { Buffer } from 'node:buffer';

const SIGNATURE=Buffer.from([137,80,78,71,13,10,26,10]);

function crcTable() {
  const table=new Int32Array(256);
  for(let n=0;n<256;n++) {
    let c=n;
    for(let k=0;k<8;k++) c=c&1?0xedb88320^(c>>>1):c>>>1;
    table[n]=c;
  }
  return table;
}
const TABLE=crcTable();
function crc32(buffer) {
  let c=0xffffffff;
  for(const byte of buffer) c=TABLE[(c^byte)&0xff]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
function chunk(type,data) {
  const length=Buffer.alloc(4); length.writeUInt32BE(data.length);
  const body=Buffer.concat([Buffer.from(type,'ascii'),data]);
  const crc=Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length,body,crc]);
}
function paeth(a,b,c) {
  const p=a+b-c, pa=Math.abs(p-a), pb=Math.abs(p-b), pc=Math.abs(p-c);
  return pa<=pb&&pa<=pc?a:pb<=pc?b:c;
}

// 确定性编码：固定无过滤器（每行 filter 0）+ 默认 deflate，同样输入得到同样字节。
export function encodePng({width,height,data}) {
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1) throw new Error('PNG 尺寸无效。');
  if(data.length!==width*height*4) throw new Error('PNG 像素数据长度与尺寸不符。');
  const raw=Buffer.alloc((width*4+1)*height);
  let offset=0;
  for(let y=0;y<height;y++) {
    raw[offset++]=0;
    Buffer.from(data.buffer,data.byteOffset+y*width*4,width*4).copy(raw,offset);
    offset+=width*4;
  }
  const ihdr=Buffer.alloc(13);
  ihdr.writeUInt32BE(width,0); ihdr.writeUInt32BE(height,4);
  ihdr[8]=8; ihdr[9]=6; ihdr[10]=0; ihdr[11]=0; ihdr[12]=0;
  return Buffer.concat([SIGNATURE,chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}

function parseChunks(buffer) {
  if(!buffer.subarray(0,8).equals(SIGNATURE)) throw new Error('不是有效的 PNG 文件。');
  const chunks=[];
  let offset=8;
  while(offset<buffer.length) {
    const length=buffer.readUInt32BE(offset);
    const type=buffer.toString('ascii',offset+4,offset+8);
    const data=buffer.subarray(offset+8,offset+8+length);
    if(crc32(Buffer.concat([buffer.subarray(offset+4,offset+8),data]))!==buffer.readUInt32BE(offset+8+length)) throw new Error('PNG 校验失败。');
    chunks.push({type,data}); offset+=12+length;
  }
  return chunks;
}

export function decodePng(buffer) {
  const chunks=parseChunks(buffer);
  const ihdr=chunks.find(c=>c.type==='IHDR');
  if(!ihdr) throw new Error('PNG 缺少 IHDR。');
  const width=ihdr.data.readUInt32BE(0), height=ihdr.data.readUInt32BE(4);
  if(ihdr.data[8]!==8||ihdr.data[9]!==6) throw new Error('仅支持 8 位真彩色带 Alpha 的 PNG。');
  const inflated=inflateSync(Buffer.concat(chunks.filter(c=>c.type==='IDAT').map(c=>c.data)));
  const stride=width*4, data=new Uint8ClampedArray(width*height*4);
  const previous=Buffer.alloc(stride);
  let input=0;
  for(let y=0;y<height;y++) {
    const filter=inflated[input++];
    const line=Buffer.from(inflated.subarray(input,input+stride)); input+=stride;
    for(let x=0;x<stride;x++) {
      const a=x>=4?line[x-4]:0, b=previous[x], c=x>=4?previous[x-4]:0;
      let value=line[x];
      if(filter===1) value+=a;
      else if(filter===2) value+=b;
      else if(filter===3) value+=Math.floor((a+b)/2);
      else if(filter===4) value+=paeth(a,b,c);
      else if(filter!==0) throw new Error('PNG 使用了未知的行过滤器。');
      line[x]=value&255;
    }
    line.copy(previous);
    line.forEach((v,i)=>data[y*stride+i]=v);
  }
  return {width,height,data};
}
