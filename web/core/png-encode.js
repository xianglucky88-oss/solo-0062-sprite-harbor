function crc32(table,bytes) {
  let crc=0xffffffff;
  for(let i=0;i<bytes.length;i++) crc=table[(crc^bytes[i])&0xff]^(crc>>>8);
  return (crc^0xffffffff)>>>0;
}

function crcTable() {
  const table=new Uint32Array(256);
  for(let n=0;n<256;n++) {
    let c=n;
    for(let k=0;k<8;k++) c=c&1?0xedb88320^(c>>>1):c>>>1;
    table[n]=c;
  }
  return table;
}

async function deflate(bytes) {
  const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function chunk(type,data) {
  const typeBytes=new TextEncoder().encode(type), out=new Uint8Array(12+data.length);
  const view=new DataView(out.buffer);
  view.setUint32(0,data.length);
  out.set(typeBytes,4); out.set(data,8);
  const table=crcTable();
  view.setUint32(8+data.length,crc32(table,out.subarray(4,8+data.length)));
  return out;
}

function header(width,height) {
  const out=new Uint8Array(13), view=new DataView(out.buffer);
  view.setUint32(0,width); view.setUint32(4,height);
  out.set([8,6,0,0,0],8);
  return out;
}

/**
 * 把 RGBA 像素编码为 PNG。每个像素的 RGBA 原样写入，不做预乘或色彩空间转换，
 * 因此半透明像素的可见颜色与源图逐字节一致。
 */
export async function encodePng({width,height,data}) {
  const stride=width*4, scan=new Uint8Array((stride+1)*height);
  for(let y=0;y<height;y++) scan.set(data.subarray(y*stride,(y+1)*stride),y*(stride+1)+1);
  const packed=await deflate(scan);
  const parts=[new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',header(width,height)),chunk('IDAT',packed),chunk('IEND',new Uint8Array(0))];
  return new Blob(parts,{type:'image/png'});
}
