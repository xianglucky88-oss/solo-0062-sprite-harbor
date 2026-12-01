import { test } from 'node:test';
import assert from 'node:assert/strict';
import { patch } from '../web/core/patch.js';
import { validateOldManifest,checkOldPageFiles } from '../web/core/old-manifest.js';
import { solidAsset,customOldPackage,runPack,toOldPackage,findEntry,decodedManifest,pngBytes } from './helpers.js';
import { removeRect,bestFit,initialFree } from '../web/core/geometry.js';
import { encodePng } from '../web/core/png-encode.js';
import { patch as doPatch } from '../web/core/patch.js';

function reject(raw) { assert.throws(()=>validateOldManifest(raw),/已拒绝本次更新/); }

test('定位表无效、版本或设定不合时显式拒绝',()=>{
  reject('not-json');
  reject(JSON.stringify({version:2,size:256,bleed:2,pages:['sprites-01.png'],sprites:[]}));
  reject(JSON.stringify({version:1,size:333,bleed:2,pages:['sprites-01.png'],sprites:[]}));
  reject(JSON.stringify({version:1,size:256,bleed:9,pages:['sprites-01.png'],sprites:[]}));
  reject(JSON.stringify({version:1,size:256,bleed:2,pages:[],sprites:[]}));
  reject(JSON.stringify({version:1,size:256,bleed:2,pages:['wrong.png'],sprites:[]}));
});

test('槽位越界或重叠的旧定位表被拒绝',()=>{
  const size=128,bleed=2;
  reject(JSON.stringify({version:1,size,bleed,pages:['sprites-01.png'],sprites:[
    {key:'x',page:0,frame:{x:0,y:0,w:size,h:size},source:{w:size,h:size},trim:{x:0,y:0,w:size,h:size},empty:false}]}));
  reject(JSON.stringify({version:1,size,bleed,pages:['sprites-01.png'],sprites:[
    {key:'a',page:0,frame:{x:2,y:2,w:10,h:10},source:{w:10,h:10},trim:{x:0,y:0,w:10,h:10},empty:false},
    {key:'b',page:0,frame:{x:5,y:5,w:10,h:10},source:{w:10,h:10},trim:{x:0,y:0,w:10,h:10},empty:false}]}));
});

test('旧包缺页或有额外页文件时拒绝',()=>{
  const { old }=customOldPackage(128,0,[{key:'A',page:0,x:0,y:0,w:8,h:8,color:[1,1,1]}],1);
  assert.throws(()=>checkOldPageFiles(old.pages,[]),/缺页/);
  const extra=[{name:old.pages[0]},{name:'sprites-99.png'}];
  assert.throws(()=>checkOldPageFiles(old.pages,extra),/定位表之外/);
});

test('旧页尺寸与定位表边长不一致时拒绝补版',()=>{
  const { old,pages }=customOldPackage(128,0,[{key:'A',page:0,x:0,y:0,w:8,h:8,color:[1,1,1]}],1);
  const bad=pages.map(p=>({...p,width:64,height:64,data:new Uint8ClampedArray(64*64*4)}));
  assert.throws(()=>patch(old,bad,[solidAsset('A.png',8,8,[1,1,1])]),/已拒绝本次更新/);
});

test('几何回收：自由矩形扣槽后互不重叠且可支撑精确填空',()=>{
  let free=initialFree(32);
  free=removeRect(free,{x:0,y:0,w:24,h:24});
  free=removeRect(free,{x:24,y:0,w:8,h:24});
  free=removeRect(free,{x:0,y:24,w:24,h:8});
  // 剩余应为 L 形底部区域，被切成不重叠矩形，总面积 32²-(24²+8·24+24·8)=64。
  const area=free.reduce((s,r)=>s+r.w*r.h,0);
  assert.equal(area,64);
  assert.ok(bestFit(free,8,8));
  assert.equal(bestFit(free,9,9),null,'不存在 9×9 空位');
});

test('PNG 编码往返保留 RGBA 与透明像素',async()=>{
  const surface={width:4,height:2,data:new Uint8ClampedArray(4*2*4)};
  surface.data.set([255,0,0,255],0);            // 左上红色不透明
  surface.data.set([0,255,0,128],(1*4+3)*4);    // 某位置半透明绿
  const bytes=await encodePng(surface);
  assert.deepEqual(Array.from(bytes.slice(0,8)),[137,80,78,71,13,10,26,10]);
  // 用 Node zlib + PNG 结构解码 IDAT 还原。
  const { inflateRawSync }=await import('node:zlib');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let offset=8, idat=[];
  while(offset<bytes.length) {
    const len=view.getUint32(offset); const type=String.fromCharCode(...bytes.slice(offset+4,offset+8));
    if(type==='IDAT') idat.push(bytes.slice(offset+8,offset+8+len));
    offset+=12+len;
  }
  const raw=inflateRawSync(Buffer.concat(idat.map(u=>Buffer.from(u))));
  assert.equal(raw[0],0,'每行 filter 为 0');
  assert.deepEqual(Array.from(raw.slice(1,5)),[255,0,0,255]);
});

test('像素完全一致的同名图按 A 留槽，页面不进增量；像素变化按 B 留槽',()=>{
  const oldResult=runPack([solidAsset('same.png',10,10,[7,7,7]),solidAsset('recolor.png',10,10,[8,8,8])],128,1);
  const { old,pages }=toOldPackage(oldResult);
  const unchanged=patch(old,pages,[solidAsset('same.png',10,10,[7,7,7]),solidAsset('recolor.png',10,10,[9,9,9])]);
  const same=findEntry(unchanged.entries,'same'), recolor=findEntry(unchanged.entries,'recolor');
  assert.equal(same.stay,'A','像素一致原样留槽');
  assert.equal(recolor.stay,'B','像素变化但几何一致仍留原槽');
  assert.deepEqual(unchanged.changedPages,[0]);
  assert.equal(findEntry(decodedManifest(unchanged).sprites,'recolor').trim.w,10,'新像素与原画布信息按新版交付');
});

test('删除素材的名字从新版定位表移除，旧槽变透明',()=>{
  const { old,pages }=customOldPackage(128,0,[
    {key:'keep',page:0,x:0,y:0,w:8,h:8,color:[1,1,1]},
    {key:'gone',page:0,x:20,y:20,w:8,h:8,color:[2,2,2]},
  ],1);
  const result=patch(old,pages,[solidAsset('keep.png',8,8,[1,1,1])]);
  assert.equal(decodedManifest(result).sprites.some(s=>s.key==='gone'),false);
  let transparent=true;
  for(let y=20;y<28;y++) for(let x=20;x<28;x++) if(result.surfaces[0].data[(y*128+x)*4+3]!==0) transparent=false;
  assert.ok(transparent,'删除槽完全透明');
});

test('外扩环像素变化即使 frame 一致也按 B 留槽并纳入增量',()=>{
  const { old,pages }=customOldPackage(128,2,[{key:'k',page:0,x:10,y:10,w:14,h:14,color:[9,9,9]}],1);
  // 篡改旧成品槽角上的外扩像素（frame 之外）。
  pages[0].data[(10*128+10)*4]=123;
  const result=patch(old,pages,[solidAsset('k.png',10,10,[9,9,9])]);
  const entry=findEntry(result.entries,'k');
  assert.equal(entry.stay,'B','外扩像素不同，不能判原样留槽');
  assert.deepEqual(result.changedPages,[0]);
});

test('全部素材原样时增量包仅含定位表，无 PNG',async()=>{
  const { buildIncremental }=await import('../web/core/incremental.js');
  const oldResult=runPack([solidAsset('a.png',8,8,[1,2,3])],128,0);
  const { old,pages }=toOldPackage(oldResult);
  const result=patch(old,pages,[solidAsset('a.png',8,8,[1,2,3])]);
  assert.deepEqual(result.changedPages,[]);
  const zip=await buildIncremental(result);
  assert.ok(zip.length>0);
  const { mkdtempSync,writeFileSync,rmSync,readdirSync }=await import('node:fs');
  const { tmpdir }=await import('node:os'); const { join }=await import('node:path');
  const { execFileSync }=await import('node:child_process');
  const dir=mkdtempSync(join(tmpdir(),'noop-'));
  try { writeFileSync(join(dir,'p.zip'),zip); execFileSync('unzip',[join(dir,'p.zip'),'-d',dir]);
    assert.deepEqual(readdirSync(dir).filter(n=>n!=='p.zip'),['sprites.json']);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test('外扩随槽整体回收与重建',async()=>{
  // bleed=2 时 8×8 帧素材占 12×12 槽；删除后整块（含外扩）透明。
  // 另放一张远在他处的保留素材，避免新图落入被检查的回收槽。
  const { old,pages }=customOldPackage(128,2,[
    {key:'g',page:0,x:4,y:4,w:12,h:12,color:[5,5,5]},
    {key:'anchor',page:0,x:60,y:60,w:20,h:20,color:[8,8,8]},
  ],1);
  const result=doPatch(old,pages,[solidAsset('anchor.png',16,16,[8,8,8])]);
  void await pngBytes(result.surfaces[0]);
  let transparent=true;
  for(let y=4;y<16;y++) for(let x=4;x<16;x++) if(result.surfaces[0].data[(y*128+x)*4+3]!==0) transparent=false;
  assert.ok(transparent,'含外扩的整槽回收为透明');
});
