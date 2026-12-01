import { test } from 'node:test';
import assert from 'node:assert/strict';
import { patch } from '../web/core/patch.js';
import { solidAsset,customOldPackage,survivorAssets,findEntry,decodedManifest } from './helpers.js';

// 128×128 单页，删 G、H 后只剩两个对角分离的独立空位：8×8（左下）与 6×6（右下）。
// 其余空间由非重叠保留块铺满，自由矩形减法恰好得到这两个孔。
const SIZE=128, BLEED=0;
const slots=[
  {key:'top',page:0,x:0,y:0,w:128,h:100,color:[11,11,11]},
  {key:'G',page:0,x:0,y:100,w:8,h:8,color:[22,22,22]},        // 删后留 8×8
  {key:'row1',page:0,x:8,y:100,w:120,h:8,color:[33,33,33]},
  {key:'row2',page:0,x:0,y:108,w:128,h:14,color:[44,44,44]},
  {key:'row3',page:0,x:0,y:122,w:122,h:6,color:[50,50,50]},
  {key:'H',page:0,x:122,y:122,w:6,h:6,color:[80,80,80]},      // 删后留 6×6
  {key:'P2',page:1,x:0,y:0,w:128,h:128,color:[66,66,66]},
];
const DELETE=['G','H'];

function oldPack() { return customOldPackage(SIZE,BLEED,slots,2); }

// 删除 D、E 后回收出的空位是 8×8（x24..32,y24..32 中 E 占 2 宽）与 6×6（D 槽）。
function assertTwoHolesFree(result) {
  // 两孔被新图占满：8×8 区域 64 个、6×6 区域 36 个不透明像素。
  const surface=result.surfaces[0];
  let opaque=0;
  for(let y=100;y<108;y++) for(let x=0;x<8;x++) if(surface.data[(y*SIZE+x)*4+3]===255) opaque++;
  for(let y=122;y<128;y++) for(let x=122;x<128;x++) if(surface.data[(y*SIZE+x)*4+3]===255) opaque++;
  return opaque;
}

test('先交含外扩 6×6 的新图、再交 8×8，两张都留在旧页',()=>{
  const { old,pages }=oldPack();
  const next=patch(old,pages,[
    ...survivorAssets(slots,DELETE),
    solidAsset('six.png',6,6,[200,30,30]),
    solidAsset('eight.png',8,8,[30,30,200]),
  ]);
  assert.equal(next.pages,2,'不追加新页');
  const six=findEntry(next.entries,'six'), eight=findEntry(next.entries,'eight');
  assert.ok(six.page<2&&eight.page<2,'两张新图都在旧页');
  assert.deepEqual([six.slot.w,six.slot.h],[6,6]);
  assert.deepEqual([eight.slot.w,eight.slot.h],[8,8]);
  assert.deepEqual(next.addedPages,[]);
  // 8×8 区域被 eight 占满（64），6×6 被 six 占满（36），共 100 个不透明像素。
  assert.equal(assertTwoHolesFree(next),64+36);
});

test('调换提交顺序：先 8×8 再 6×6，仍都留在旧页且落位一致',()=>{
  const { old,pages }=oldPack();
  const next=patch(old,pages,[
    solidAsset('eight.png',8,8,[30,30,200]),
    ...survivorAssets(slots,DELETE),
    solidAsset('six.png',6,6,[200,30,30]),
  ]);
  assert.equal(next.pages,2);
  const six=findEntry(next.entries,'six'), eight=findEntry(next.entries,'eight');
  assert.ok(six.page<2&&eight.page<2);
  const out=decodedManifest(next);
  assert.deepEqual([findEntry(out.sprites,'six').frame.w,findEntry(out.sprites,'six').frame.h],[6,6]);
  assert.deepEqual([findEntry(out.sprites,'eight').frame.w,findEntry(out.sprites,'eight').frame.h],[8,8]);
  assert.equal(assertTwoHolesFree(next),64+36);
});

test('空位放不下时才在旧页末尾追加新页',()=>{
  const { old,pages }=oldPack();
  const next=patch(old,pages,[
    ...survivorAssets(slots,DELETE),
    solidAsset('big.png',10,10,[90,90,90]), // 两个空位都放不下
  ]);
  assert.equal(next.pages,3,'追加一页');
  assert.deepEqual(next.pageNames,['sprites-01.png','sprites-02.png','sprites-03.png'],'旧页名顺序保留，新页接续命名');
  assert.deepEqual(next.addedPages,[2]);
  const big=findEntry(next.entries,'big');
  assert.equal(big.page,2);
});
