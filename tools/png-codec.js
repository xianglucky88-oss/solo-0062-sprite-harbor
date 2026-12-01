import zlib from 'node:zlib';
// 仅支持本项目需要的 8-bit RGBA、无隔行 PNG，用于“下载的 PNG”实物往返校验。
function crcTable() {
  const table=new Uint32Array(256);
  for(let n=0;n<256;n++) {
    let c=n;
    for(let k=0;k<8;k++) c=c&1?0xedb88320^(c>>>1):c>>>1;
    table[n]=c>>>0;
  }
  return table;
}
const CRC_TABLE=crcTable();
function crc32(buf) {
  let crc=0xffffffff;
  for(const byte of buf) crc=CRC_TABLE[(crc^byte)&0xff]^(crc>>>8);
  return (crc^0xffffffff)>>>0;
}
function chunk(type,data) {
  const typeBytes=Buffer.from(type,'ascii');
  const length=Buffer.alloc(4); length.writeUInt32BE(data.length);
  const body=Buffer.concat([typeBytes,data]);
  const crc=Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length,body,crc]);
}
export function encodePng({width,height,data}) {
  if(data.length!==width*height*4) throw new Error('RGBA 数据长度与尺寸不符。');
  const signature=Buffer.from([137,80,78,71,13,10,26,10]);
  const ihdr=Buffer.alloc(13);
  ihdr.writeUInt32BE(width,0); ihdr.writeUInt32BE(height,4);
  ihdr[8]=8; ihdr[9]=6; ihdr[10]=0; ihdr[11]=0; ihdr[12]=0;
  const raw=Buffer.alloc(height*(width*4+1));
  for(let y=0;y<height;y++) {
    raw[y*(width*4+1)]=0;
    Buffer.from(data.buffer,data.byteOffset+y*width*4,width*4).copy(raw,y*(width*4+1)+1);
  }
  const idat=zlib.deflateSync(raw);
  return Buffer.concat([signature,chunk('IHDR',ihdr),chunk('IDAT',idat),chunk('IEND',Buffer.alloc(0))]);
}
export function decodePng(buffer) {
  let offset=8,width=0,height=0,bitDepth=0,colorType=0;
  const idat=[];
  while(offset<buffer.length) {
    const length=buffer.readUInt32BE(offset);
    const type=buffer.toString('ascii',offset+4,offset+8);
    const data=buffer.subarray(offset+8,offset+8+length);
    if(type==='IHDR') {
      width=data.readUInt32BE(0); height=data.readUInt32BE(4);
      bitDepth=data[8]; colorType=data[9];
      if(data[12]!==0) throw new Error('暂不支持隔行 PNG。');
    } else if(type==='IDAT') idat.push(Buffer.from(data));
    offset+=12+length;
  }
  if(bitDepth!==8||colorType!==6) throw new Error('仅支持 8-bit RGBA PNG。');
  const inflated=zlib.inflateSync(Buffer.concat(idat));
  const channels=4, stride=width*channels+1;
  const out=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) {
    if(inflated[y*stride]!==0) throw new Error('仅支持无滤波 PNG。');
    out.set(inflated.subarray(y*stride+1,y*stride+1+width*4),y*width*4);
  }
  return {width,height,data:out};
}
