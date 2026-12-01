import { test,beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { acquire,release,liveBytes,peakBytes,MEMORY_LIMIT,MemoryLimitError,resetPeak,_resetForTesting } from '../web/core/budget.js';
import { surface } from '../web/core/surface.js';

beforeEach(()=>{
  assert.equal(liveBytes(),0,'存在未释放的跨测试像素缓冲');
  _resetForTesting();
});

test('预算上限为 16 MiB 且超额抛出 MemoryLimitError', () => {
  assert.equal(MEMORY_LIMIT,16*1024*1024);
  const start=liveBytes();
  const block=acquire(MEMORY_LIMIT-start);
  assert.equal(liveBytes(),MEMORY_LIMIT);
  assert.throws(()=>acquire(1),MemoryLimitError);
  release(block);
  assert.equal(liveBytes(),0);
});

test('峰值记账与 resetPeak 行为', () => {
  const a=acquire(4096), b=acquire(8192);
  assert.equal(peakBytes(),12288);
  release(b);
  const peak=resetPeak();
  assert.equal(peak,12288);
  assert.equal(peakBytes(),4096);
  release(a);
  assert.equal(liveBytes(),0);
});

test('surface 计入预算并可 dispose 归还', () => {
  const before=liveBytes();
  const s=surface(1024);
  assert.equal(s.data.length,1024*1024*4);
  assert.equal(liveBytes(),before+4*1024*1024);
  s.dispose();
  assert.equal(liveBytes(),before);
  assert.equal(s.data,null);
  // 重复 dispose 安全且不重复释放。
  s.dispose();
  assert.equal(liveBytes(),before);
});

test('单块 1024 页缓冲 4 MiB：三块 12 MiB 仍可，第四块恰好 16 MiB 合法，第五块超限被拒', () => {
  const a=surface(1024), b=surface(1024), c=surface(1024);
  assert.equal(liveBytes(),12*1024*1024);
  const d=surface(1024); // 恰好 16 MiB，等于上限，允许
  assert.equal(liveBytes(),MEMORY_LIMIT);
  assert.throws(()=>surface(1024),MemoryLimitError);
  assert.throws(()=>acquire(1),MemoryLimitError);
  a.dispose(); b.dispose(); c.dispose(); d.dispose();
  assert.equal(liveBytes(),0);
});
