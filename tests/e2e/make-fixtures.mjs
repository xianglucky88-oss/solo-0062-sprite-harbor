// 生成 32 张真实 1024×1024 PNG 夹具（零第三方依赖，仅用 zlib）。
// 其中 4 张全透明，其余带半透明边；输出到独立目录，与脚本分离。
import { deflateSync } from 'node:zlib';
import { writeFileSync,mkdirSync,rmSync } from 'node:fs';
import { join } from 'node:path';

const OUT=process.argv[2]||'/tmp/sprite-e2e-assets';
rmSync(OUT,{recursive:true,force:true});
mkdirSync(OUT,{recursive:true});

const CRC_TABLE=(()=>{const t=new Int32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c;}return t;})();
function crc32(buf){let c=~0;for(const b of buf)c=CRC_TABLE[(c^b)&0xff]^(c>>>8);return (~c)>>>0;}
function chunk(type,data){const len=Buffer.alloc(4);len.writeUInt32BE(data.length);const body=Buffer.concat([Buffer.from(type,'ascii'),data]);const crc=Buffer.alloc(4);crc.writeUInt32BE(crc32(body));return Buffer.concat([len,body,crc]);}

function mulberry32(seed){let a=seed>>>0;return()=>{a|=0;a=(a+0x6D2B79F5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}

function encodePng(width,height,rgba){
  const ihdr=Buffer.alloc(13);
  ihdr.writeUInt32BE(width,0); ihdr.writeUInt32BE(height,4);
  ihdr[8]=8; ihdr[9]=6; ihdr[10]=0; ihdr[11]=0; ihdr[12]=0; // 8-bit RGBA
  const stride=width*4;
  const raw=Buffer.alloc((stride+1)*height);
  for(let y=0;y<height;y++){ raw[y*(stride+1)]=0; rgba.copy(raw,y*(stride+1)+1,y*stride,(y+1)*stride); }
  return Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),
    chunk('IHDR',ihdr), chunk('IDAT',deflateSync(raw,{level:6})), chunk('IEND',Buffer.alloc(0)),
  ]);
}

const transparent=new Set([6,13,20,27]);
const manifest=[];
for(let i=0;i<32;i++){
  const size=1024, random=mulberry32(4242+i);
  const rgba=Buffer.alloc(size*size*4);
  const isTransparent=transparent.has(i);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    const p=(y*size+x)*4;
    rgba[p]=Math.floor(random()*256); rgba[p+1]=Math.floor(random()*256); rgba[p+2]=Math.floor(random()*256);
    if(isTransparent){ rgba[p+3]=0; continue; }
    const edge=x===0||y===0||x===size-1||y===size-1;
    rgba[p+3]=edge?1+Math.floor(random()*128):128+Math.floor(random()*128);
  }
  const name=`sprite-${String(i).padStart(2,'0')}.png`;
  const png=encodePng(size,size,rgba);
  writeFileSync(join(OUT,name),png);
  manifest.push({name,transparent:isTransparent,bytes:png.length});
}
writeFileSync(join(OUT,'fixtures.json'),JSON.stringify(manifest,null,2));
console.log(`wrote 32 PNGs to ${OUT}`);
console.log('size range bytes:',Math.min(...manifest.map(m=>m.bytes)),'-',Math.max(...manifest.map(m=>m.bytes)));
