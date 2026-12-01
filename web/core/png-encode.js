// 纯 JS 生成 8 位 RGBA PNG，浏览器与 Node 均可运行，无第三方依赖。
const crcTable=(()=>{
  const table=new Int32Array(256);
  for(let n=0;n<256;n++) {
    let c=n;
    for(let k=0;k<8;k++) c=c&1?0xedb88320^(c>>>1):c>>>1;
    table[n]=c;
  }
  return table;
})();

export function crc32(bytes) {
  let crc=0xffffffff;
  for(let index=0;index<bytes.length;index++) crc=crcTable[(crc^bytes[index])&0xff]^(crc>>>8);
  return (crc^0xffffffff)>>>0;
}

function chunk(type,data) {
  const typeBytes=new TextEncoder().encode(type);
  const body=new Uint8Array(typeBytes.length+data.length);
  body.set(typeBytes,0); body.set(data,typeBytes.length);
  const out=new Uint8Array(12+data.length);
  const view=new DataView(out.buffer,out.byteOffset,out.length);
  view.setUint32(0,data.length);
  out.set(body,4);
  view.setUint32(8+data.length,crc32(body));
  return out;
}

async function deflate(bytes) {
  // PNG IDAT 需要原始 DEFLATE（无 zlib 头）。Node 下用内置 zlib；
  // 浏览器 CompressionStream 的 'deflate' 带 zlib 包装，需去掉 2 字节头与 4 字节 Adler-32。
  if(typeof process==='object'&&process&&process.versions&&process.versions.node) {
    const { deflateRawSync }=await import('node:zlib');
    return new Uint8Array(deflateRawSync(Buffer.from(bytes)));
  }
  const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  const wrapped=new Uint8Array(await new Response(stream).arrayBuffer());
  return wrapped.subarray(2,wrapped.length-4);
}

export async function encodePng(surface) {
  const {width,height,data}=surface;
  const signature=new Uint8Array([137,80,78,71,13,10,26,10]);
  const ihdr=new Uint8Array(13);
  const ihdrView=new DataView(ihdr.buffer);
  ihdrView.setUint32(0,width); ihdrView.setUint32(4,height);
  ihdr[8]=8; ihdr[9]=6; ihdr[10]=0; ihdr[11]=0; ihdr[12]=0;
  const stride=width*4;
  const raw=new Uint8Array((stride+1)*height);
  for(let y=0;y<height;y++) {
    raw[y*(stride+1)]=0;
    raw.set(data.subarray(y*stride,(y+1)*stride),y*(stride+1)+1);
  }
  const idat=await deflate(raw);
  const parts=[signature,chunk('IHDR',ihdr),chunk('IDAT',idat),chunk('IEND',new Uint8Array(0))];
  const total=parts.reduce((sum,part)=>sum+part.length,0);
  const png=new Uint8Array(total);
  let offset=0;
  for(const part of parts) { png.set(part,offset); offset+=part.length; }
  return png;
}
