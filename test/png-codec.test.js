import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { encodePng,decodePng } from '../tools/lib/png-codec.js';

test('PNG 编码后解码逐像素往返，输出确定',()=>{
  const width=7,height=5;
  const data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<data.length;i++) data[i]=(i*37+11)&255;
  const png=encodePng({width,height,data});
  assert.ok(png.equals(encodePng({width,height,data})));
  const back=decodePng(png);
  assert.equal(back.width,width); assert.equal(back.height,height);
  assert.deepEqual(back.data,data);
});

function encodeWithFilters(width,height,data,filters) {
  const stride=width*4;
  const raw=Buffer.alloc((stride+1)*height);
  const reconstructed=Buffer.alloc(height*stride);
  let offset=0;
  for(let y=0;y<height;y++) {
    raw[offset++]=filters[y];
    for(let x=0;x<stride;x++) {
      const value=data[y*stride+x];
      const a=x>=4?reconstructed[y*stride+x-4]:0;
      const b=y>0?reconstructed[(y-1)*stride+x]:0;
      const c=x>=4&&y>0?reconstructed[(y-1)*stride+x-4]:0;
      const paeth=a+b-c, pp=Math.abs(paeth-a),pq=Math.abs(paeth-b),pr=Math.abs(paeth-c);
      const p=pp<=pq&&pp<=pr?a:pq<=pr?b:c;
      const filtered=filters[y]===1?value-a:filters[y]===2?value-b:filters[y]===3?value-Math.floor((a+b)/2):filters[y]===4?value-p:value;
      raw[offset++]=filtered&255;
      reconstructed[y*stride+x]=value;
    }
  }
  const ihdr=Buffer.alloc(13);
  ihdr.writeUInt32BE(width,0); ihdr.writeUInt32BE(height,4); ihdr[8]=8; ihdr[9]=6;
  const crcTable=(()=>{const t=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c;}return t;})();
  const crc32=buffer=>{let c=0xffffffff;for(const b of buffer)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
  const chunk=(type,body)=>{
    const length=Buffer.alloc(4); length.writeUInt32BE(body.length);
    const head=Buffer.from(type,'ascii');
    const crc=Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([head,body])));
    return Buffer.concat([length,head,body,crc]);
  };
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}

test('解码器支持 0-4 全部行过滤器',()=>{
  const width=4,height=5,data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<data.length;i++) data[i]=(i*53+7)&255;
  for(const filters of [[0,1,2,3,4],[4,3,2,1,0],[1,1,1,1,1]]) {
    const png=encodeWithFilters(width,height,data,filters);
    assert.deepEqual(decodePng(png).data,data,`filters ${filters.join(',')}`);
  }
});

test('损坏输入被拒绝',()=>{
  assert.throws(()=>decodePng(Buffer.from('not a png')));
  assert.throws(()=>encodePng({width:2,height:2,data:new Uint8ClampedArray(3)}));
});
