import { colorizeEdges } from '../web/core/edge-color.js';
import { pack } from '../web/core/pack.js';
import { atlasSettings } from '../web/core/settings.js';
import { paintPage } from '../web/core/paint.js';
// 1024×1024 上限尺寸，仅边框一圈不透明（最坏距离场 + 大透明区域）
const size=1024;
const data=new Uint8ClampedArray(size*size*4);
for(let i=0;i<size;i++) {
  for(const [x,y] of [[i,0],[i,size-1],[0,i],[size-1,i]]) data.set([123,222,60,255],(y*size+x)*4);
}
const asset={name:'hollow.png',width:size,height:size,data};
const t0=process.hrtime.bigint();
const out=colorizeEdges(asset,{x:0,y:0,w:size,h:size},2);
const t1=process.hrtime.bigint();
console.log(`1024 空心框 colorizeEdges：${Number(t1-t0)/1e6|0} ms`);
// 中心点的最近源在 512px 外，仍必须被着色且颜色取自同精灵
const center=out.data.subarray(((size/2)*size+size/2)*4,((size/2)*size+size/2)*4+4);
console.log('中心像素',[...center]);
if(center[3]!==0||center[0]===0) throw new Error('远距离透明点未正确着色');
// 整页打包路径（留出 bleed 余量）
const packedSize=1000;
const packed={name:'hollow2.png',width:packedSize,height:packedSize,data:new Uint8ClampedArray(packedSize*packedSize*4)};
for(let i=0;i<packedSize;i++) {
  for(const [x,y] of [[i,0],[i,packedSize-1],[0,i],[packedSize-1,i]]) packed.data.set([123,222,60,255],(y*packedSize+x)*4);
}
const t2=process.hrtime.bigint();
const result=pack([packed],atlasSettings(1024,2,'bleed'));
paintPage(result,0);
const t3=process.hrtime.bigint();
console.log(`pack+paint：${Number(t3-t2)/1e6|0} ms`);
// 普通实心小素材的常见路径
const small={name:'small.png',width:64,height:64,data:new Uint8ClampedArray(64*64*4)};
for(let y=10;y<50;y++)for(let x=10;x<50;x++)small.data.set([200,10,10,255],(y*64+x)*4);
const t4=process.hrtime.bigint();
for(let i=0;i<10;i++) colorizeEdges(small,{x:10,y:10,w:40,h:40},2);
const t5=process.hrtime.bigint();
console.log(`64px 素材 ×10：${Number(t5-t4)/1e6|0} ms`);
console.log('性能用例通过。');
