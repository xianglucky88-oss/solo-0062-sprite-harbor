import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readBatch } from '../web/ui/read-batch.js';
import { atlasSettings } from '../web/core/settings.js';
import { pack } from '../web/core/pack.js';
import { trim } from '../web/core/trim.js';
import { makeImage } from './helpers.js';

function fakeFile(name,size=1000) { return { name, size }; }

test('保留素材数量限制：最多 32 张', async()=>{
  const files=Array.from({length:33},(_,i)=>fakeFile(`s${i}.png`));
  await assert.rejects(()=>readBatch(files),/32/);
});

test('保留文件大小限制：单张 10 MB 上限，超限在解码前拒绝', async()=>{
  const files=[fakeFile('big.png',10_000_001)];
  await assert.rejects(()=>readBatch(files),/10 MB/);
});

test('空选择被拒绝', async()=>{
  await assert.rejects(()=>readBatch([]),/至少一张/);
});

test('设置固定为 1024 页、零外扩', ()=>{
  assert.deepEqual(atlasSettings(),{size:1024,bleed:0});
});

test('pack 拒绝空批与超过 32 张的资产', ()=>{
  const settings=atlasSettings();
  assert.throws(()=>pack([],settings),/1 到 32/);
  const many=Array.from({length:33},(_,i)=>({
    name:`s${i}.png`,source:{},width:10,height:10,empty:false,rect:{x:0,y:0,w:10,h:10}}));
  assert.throws(()=>pack(many,settings),/1 到 32/);
});

test('重复素材名仍被拒绝', ()=>{
  const settings=atlasSettings();
  const mk=i=>({name:'same.png',source:{token:i},width:10,height:10,empty:false,rect:{x:0,y:0,w:10,h:10}});
  assert.throws(()=>pack([mk(0),mk(1)],settings),/重复/);
});

test('边长与像素缓冲校验保留', ()=>{
  assert.throws(()=>trim(makeImage('x.png',1025,8,1)),/1024/);
  assert.throws(()=>trim({width:0,height:8,data:new Uint8ClampedArray(0)}),/1024/);
  const good=makeImage('g.png',1024,1024,3);
  assert.doesNotThrow(()=>trim(good));
});
