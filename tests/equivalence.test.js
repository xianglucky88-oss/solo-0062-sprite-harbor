import { test,beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as budget from '../web/core/budget.js';
import { pack as packNew } from '../web/core/pack.js';
import { atlasSettings } from '../web/core/settings.js';
import { surface as surfaceNew, clearSurface } from '../web/core/surface.js';
import { paintPageStreaming } from '../web/core/paint.js';
import { trim as trimNew } from '../web/core/trim.js';
import { manifest as manifestNew } from '../web/core/manifest.js';
// 冻结的改造前实现。
import { pack as packOld } from './reference-core/pack.js';
import { paintPage as paintPageOld } from './reference-core/paint.js';
import { trim as trimOld } from './reference-core/trim.js';
import { atlasSettings as settingsOld } from './reference-core/settings.js';
import { manifest as manifestOld } from './reference-core/manifest.js';
import { makeBatch,makeImage,buildAssets,makeFakeDecode,byteEqual } from './helpers.js';

beforeEach(()=>budget._resetForTesting());

const settings=atlasSettings();

async function newResultFromBatch(batch) {
  const assets=await buildAssets(batch,{trim:trimNew});
  return { result:packNew(assets,settings), assets };
}

function oldResultFromBatch(batch) {
  // 旧实现直接吃带 data 的像素资产。
  const oldAssets=batch.map(({image})=>({...image}));
  return packOld(oldAssets,settingsOld(1024,0));
}

test('裁边偏移与空帧判定新旧一致（含全透明图与半透明边）', ()=>{
  const batch=makeBatch(32);
  for(const {image} of batch) {
    const a=trimNew(image), b=trimOld(image);
    assert.equal(a.empty,b.empty);
    assert.deepEqual(a.rect,b.rect);
  }
});

test('32 张 1024 方图：页归属、slot、frame、trim、empty 与旧实现逐项一致', async()=>{
  const batch=makeBatch(32);
  const { result:newR }=await newResultFromBatch(batch);
  const oldR=oldResultFromBatch(batch);
  assert.equal(newR.pages,oldR.pages);
  // 32 张满版 1024 方图：28 张不透明各占一页，4 张全透明 1×1 空帧共享第 29 页。
  assert.equal(newR.pages,29);
  // 旧实现排序键相同，entries 顺序应一致；按 key 再对齐做稳健比对。
  const oldByKey=new Map(oldR.entries.map(e=>[e.key,e]));
  assert.equal(newR.entries.length,oldR.entries.length);
  for(const ne of newR.entries) {
    const oe=oldByKey.get(ne.key);
    assert.ok(oe,`旧结果缺少 ${ne.key}`);
    assert.equal(ne.page,oe.page,'page');
    assert.deepEqual(ne.slot,oe.slot,'slot');
    assert.deepEqual(ne.frame,oe.frame,'frame');
    assert.deepEqual(ne.rect,oe.rect,'trim rect');
    assert.equal(ne.empty,oe.empty,'empty');
    assert.equal(ne.width,oe.image.width,'source w');
    assert.equal(ne.height,oe.image.height,'source h');
  }
});

test('混合尺寸批次：与旧实现排序、页归属、帧坐标一致', async()=>{
  const sizes=[[400,300],[512,512],[256,700],[128,128],[600,200],[1024,16],[16,1024],[333,333],[77,990],[1000,500],[64,64],[64,64]];
  const batch=sizes.map(([w,h],i)=>{
    const image=makeImage(`mix-${String(i).padStart(2,'0')}.png`,w,h,77+i,
      { fullyTransparent:i===5 });
    return { image, source:{name:image.name,token:i}, width:w, height:h };
  });
  const { result:newR }=await newResultFromBatch(batch);
  const oldR=oldResultFromBatch(batch);
  assert.equal(newR.pages,oldR.pages);
  const oldByKey=new Map(oldR.entries.map(e=>[e.key,e]));
  for(const ne of newR.entries) {
    const oe=oldByKey.get(ne.key);
    assert.equal(ne.page,oe.page);
    assert.deepEqual(ne.slot,oe.slot);
    assert.deepEqual(ne.frame,oe.frame);
  }
});

test('每页像素与旧实现逐字节一致（全透明空帧留空、半透明边保留）', async()=>{
  const batch=makeBatch(32);
  const { result:newR, assets }=await newResultFromBatch(batch);
  const oldR=oldResultFromBatch(batch);
  const decode=makeFakeDecode(batch,budget);
  for(let page=0;page<newR.pages;page++) {
    const target=surfaceNew(1024); clearSurface(target);
    const finished=await paintPageStreaming(newR,page,{decode,target,onYield:()=>true});
    assert.equal(finished,true);
    const oldPage=paintPageOld(oldR,page);
    assert.ok(byteEqual(target.data,oldPage.data),`第 ${page+1} 页像素不一致`);
    target.dispose();
  }
  assert.equal(budget.liveBytes(),0,'测试结束后所有缓冲应已归还');
  // 任意时刻最多一个解码源。
  assert.equal(decode.stats().maxActive,1);
});

test('全透明图产生 1×1 空帧且不写入任何页像素', async()=>{
  const image=makeImage('ghost.png',256,256,9,{fullyTransparent:true});
  const batch=[{image,source:{name:image.name,token:0},width:256,height:256}];
  const { result }=await newResultFromBatch(batch);
  const entry=result.entries[0];
  assert.equal(entry.empty,true);
  assert.deepEqual(entry.rect,{x:0,y:0,w:1,h:1});
  assert.deepEqual(entry.frame,{x:0,y:0,w:1,h:1}); // bleed=0
  const target=surfaceNew(1024); clearSurface(target);
  const decode=makeFakeDecode(batch,budget);
  await paintPageStreaming(result,0,{decode,target,onYield:()=>true});
  assert.ok(target.data.every(v=>v===0));
  target.dispose();
});

test('坐标表清单与旧实现等价', async()=>{
  const batch=makeBatch(32);
  const { result:newR }=await newResultFromBatch(batch);
  const oldR=oldResultFromBatch(batch);
  assert.deepEqual(manifestNew(newR),manifestOld(oldR));
});

test('同输入重复装箱完全确定', async()=>{
  const batch=makeBatch(32);
  const { result:a }=await newResultFromBatch(batch);
  const { result:b }=await newResultFromBatch(batch);
  assert.deepEqual(
    a.entries.map(e=>[e.key,e.page,e.slot,e.frame,e.rect,e.empty]),
    b.entries.map(e=>[e.key,e.page,e.slot,e.frame,e.rect,e.empty]));
});
