import { test,beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { PageCoordinator } from '../web/ui/coordinator.js';
import { pack } from '../web/core/pack.js';
import { atlasSettings } from '../web/core/settings.js';
import { trim } from '../web/core/trim.js';
import { surface,clearSurface } from '../web/core/surface.js';
import { paintPageStreaming } from '../web/core/paint.js';
import { makeImage,makeFakeEncode,makeSaveRecorder,byteEqual } from './helpers.js';
import * as budget from '../web/core/budget.js';

beforeEach(()=>budget._resetForTesting());

function multiPageBatch() {
  // 200×200 图：每页可放 25 张，32 张 => 2 页，确保页内多 entry、跨页切换真实有效。
  const batch=[];
  for(let i=0;i<32;i++) {
    const image=makeImage(`p-${String(i).padStart(2,'0')}.png`,200,200,500+i,
      { fullyTransparent:i===13 });
    batch.push({ image, source:{name:image.name,token:i}, width:200, height:200 });
  }
  return batch;
}

function assetsFrom(batch) {
  return batch.map(({image,source,width,height})=>({name:image.name,source,width,height,...trim(image)}));
}

// 带闸门的解码器：decode 进入即挂起，由测试逐个放行，精确卡住 await 边界。
function gatedDecode(batch) {
  const byToken=new Map(batch.map(item=>[item.source.token,item]));
  let active=0,maxActive=0,started=0;
  const pending=[];
  function decode(source) {
    started++;
    const item=byToken.get(source.token);
    return new Promise(resolve=>{
      pending.push(()=>{
        const bytes=budget.acquire(item.image.data.byteLength);
        active++; maxActive=Math.max(maxActive,active);
        resolve({ name:source.name,width:200,height:200,data:item.image.data,
          dispose(){ if(this.data){ budget.release(bytes); this.data=null; active--; } } });
      });
    });
  }
  decode.pending=pending;
  decode.stats=()=>({active,maxActive,started});
  return decode;
}

// 持续放行直到所有被任务实际发起的解码都落地。
const microtask=()=>Promise.resolve();
async function pump(times=6) { for(let i=0;i<times;i++) await microtask(); }
// 用状态包装替代 Promise.race 探针：完成与否直接读标志，无微任务竞争。
function watch(promise) {
  const w={ settled:false, rejected:false, value:undefined };
  promise.then(v=>{ w.settled=true; w.value=v; }, e=>{ w.settled=true; w.rejected=true; w.value=e; });
  return w;
}
async function settle(decode,promises) {
  const watches=promises.map(watch);
  for(let guard=0;guard<5000;guard++) {
    await pump();
    if(watches.every(w=>w.settled)) return;
    if(decode.pending.length) decode.pending.shift()();
  }
  throw new Error('settle 超时');
}

function makeCoordinator(batch,decode) {
  const { encodePng }=makeFakeEncode();
  const c=new PageCoordinator({ size:1024, decode, encodePng });
  c.reset(pack(assetsFrom(batch),atlasSettings()));
  return c;
}

// 直接（无闸门）流式绘制某页，作为像素对照。
async function directPage(batch,result,page) {
  const byToken=new Map(batch.map(item=>[item.source.token,item]));
  const decode=async source=>{
    const item=byToken.get(source.token);
    const bytes=budget.acquire(item.image.data.byteLength);
    return { name:source.name,width:200,height:200,data:item.image.data,
      dispose(){ if(this.data){ budget.release(bytes); this.data=null; } } };
  };
  const target=surface(1024); clearSurface(target);
  await paintPageStreaming(result,page,{decode,target,onYield:()=>true});
  return target;
}

test('快速从第一页切到末页再回中间页：晚到画面不盖过最终选页', async()=>{
  const batch=multiPageBatch();
  const decode=gatedDecode(batch);
  const c=makeCoordinator(batch,decode);
  const paints=[];
  const first=c.requestView(0,{onPaint:()=>paints.push(0)});
  const last=c.requestView(1,{onPaint:()=>paints.push(1)});
  const middle=c.requestView(0,{onPaint:()=>paints.push('final-0')});
  await settle(decode,[first,last,middle]);
  const [rFirst,rLast,rMiddle]=await Promise.all([first,last,middle]);
  assert.deepEqual(rFirst,{stale:true});
  assert.deepEqual(rLast,{stale:true});
  assert.equal(rMiddle.stale,false);
  assert.equal(rMiddle.page,0);
  assert.deepEqual(paints,['final-0']); // 只有最终选页上屏一次
  // 前两个过期任务在队列阶段即被跳过、零解码；只有最终页实际解码（第 0 页 25 个非空精灵）。
  assert.equal(decode.stats().started,25);
  c.dispose();
  assert.equal(budget.liveBytes(),0);
});

test('绘制进行中被新选页取代：旧任务在 await 边界中止且从不上屏', async()=>{
  const batch=multiPageBatch();
  const decode=gatedDecode(batch);
  const c=makeCoordinator(batch,decode);
  const paints=[];
  const oldView=c.requestView(0,{onPaint:()=>paints.push('old')});
  // 先泵微任务让旧任务跑到第一个解码挂起点，再放行，使其进入逐张绘制循环。
  await pump();
  assert.equal(decode.pending.length,1);
  decode.pending.shift()(); await pump();
  assert.equal(decode.pending.length>=1,true); // 旧任务已请求下一张解码
  const newView=c.requestView(1,{onPaint:()=>paints.push('new')});
  await settle(decode,[oldView,newView]);
  const [rOld,rNew]=await Promise.all([oldView,newView]);
  assert.equal(rOld.stale,true);
  assert.equal(rNew.stale,false);
  assert.equal(rNew.page,1);
  assert.deepEqual(paints,['new']);
  c.dispose();
  assert.equal(budget.liveBytes(),0);
});

test('从当前页发起的下载交付发起时那页，之后切页不变（像素级）', async()=>{
  const batch=multiPageBatch();
  const decode=gatedDecode(batch);
  const c=makeCoordinator(batch,decode);
  const recorder=makeSaveRecorder();
  // 在第 0 页发起下载（页码立即快照），随后切到末页并完成视图。
  const download=c.requestDownload(0,{saveBlob:recorder.saveBlob,pageName:p=>`page-${p}.png`});
  const view=c.requestView(1,{onPaint:()=>{}});
  await settle(decode,[download,view]);
  assert.equal(recorder.saved.length,1);
  assert.equal(recorder.saved[0].name,'page-0.png');
  const expected=await directPage(batch,c.result,0);
  assert.ok(byteEqual(recorder.saved[0].blob.data,expected.data));
  expected.dispose(); c.dispose();
  assert.equal(budget.liveBytes(),0);
});

test('视图与下载串行：任一时刻最多一个解码源，峰值不超过 12 MiB', async()=>{
  const batch=multiPageBatch();
  const decode=gatedDecode(batch);
  const c=makeCoordinator(batch,decode);
  const recorder=makeSaveRecorder();
  budget.resetPeak();
  const download=c.requestDownload(1,{saveBlob:recorder.saveBlob,pageName:p=>`d-${p}.png`});
  const v0=c.requestView(0,{onPaint:()=>{}});
  const v1=c.requestView(1,{onPaint:()=>{}});
  await settle(decode,[download,v0,v1]);
  assert.equal(decode.stats().maxActive,1);
  // 下载快照 4 MiB + 单个 200² 源；视图工作页另算一块 4 MiB，合计严格小于 12 MiB。
  assert.ok(budget.peakBytes()<=12*1024*1024,`峰值 ${budget.peakBytes()} 超预期`);
  assert.ok(budget.peakBytes()>=4*1024*1024);
  assert.equal(recorder.saved[0].name,'d-1.png');
  c.dispose();
  assert.equal(budget.liveBytes(),0);
});

test('reset 作废在途视图任务且不触发上屏', async()=>{
  const batch=multiPageBatch();
  const decode=gatedDecode(batch);
  const c=makeCoordinator(batch,decode);
  const view=c.requestView(0,{onPaint:()=>{ throw new Error('过期任务不应上屏'); }});
  c.reset(c.result);
  await settle(decode,[view]);
  assert.deepEqual(await view,{stale:true});
  c.dispose();
  assert.equal(budget.liveBytes(),0);
});

test('下载任务失败被队列隔离，不阻塞后续视图任务', async()=>{
  const batch=multiPageBatch();
  // 第一个协调器：解码器始终失败，下载必然拒绝。
  const failing=async()=>{ throw new Error('解码失败'); };
  const c1=new PageCoordinator({size:1024,decode:failing,encodePng:makeFakeEncode().encodePng});
  c1.reset(pack(assetsFrom(batch),atlasSettings()));
  const recorder=makeSaveRecorder();
  const download=c1.requestDownload(0,{saveBlob:recorder.saveBlob,pageName:p=>`x-${p}.png`});
  const downloadWatch=watch(download);
  await pump(10);
  assert.equal(downloadWatch.settled,true);
  assert.equal(downloadWatch.rejected,true);
  assert.match(String(downloadWatch.value.message),/解码失败/);
  assert.equal(recorder.saved.length,0);

  // 同一协调器在失败后仍可接受并完成新任务（队列未被毒化）。
  const good=gatedDecode(batch);
  c1.decode=good;
  const paints=[];
  const view=c1.requestView(0,{onPaint:()=>paints.push('ok')});
  await settle(good,[view]);
  assert.deepEqual(paints,['ok']);
  c1.dispose();
  assert.equal(budget.liveBytes(),0);
});
