import { test } from 'node:test';
import assert from 'node:assert/strict';
import { patch } from '../web/core/patch.js';
import { buildIncremental } from '../web/core/incremental.js';
import { solidAsset,paddedAsset,runPack,toOldPackage,findEntry,surfacesEqual,decodedManifest,customOldPackage } from './helpers.js';

const SIZE=128, BLEED=2;
// 第一页（含外扩槽位）：keep 90×90、button 40×40、badge 30×30；其余自由空间均为
// 不足 12 宽/高的窄缝，使徽章槽成为唯一能容纳含外扩 12×12 新图的旧空位。
// 第二页放一块独立内容，用于验证无变化旧页被增量包省略。
const oldSlots=[
  {key:'keep',page:0,x:0,y:0,w:90,h:90,color:[10,200,10]},
  {key:'button',page:0,x:0,y:90,w:40,h:38,color:[220,60,60]},
  {key:'badge',page:0,x:40,y:90,w:30,h:30,color:[200,200,40]},
  {key:'second',page:1,x:0,y:0,w:70,h:70,color:[60,90,220]},
];

function buildNew() {
  // 新素材尺寸按 frame（槽内去掉外扩）给定；button 同名换色，badge 删除，新增 8×8 tiny。
  const frame=(key)=>{ const s=oldSlots.find(o=>o.key===key); return {w:s.w-2*BLEED,h:s.h-2*BLEED}; };
  const b=frame('button'), k=frame('keep'), sec=frame('second');
  return [
    solidAsset('keep.png',k.w,k.h,[10,200,10]),
    solidAsset('button.png',b.w,b.h,[60,120,240]),
    solidAsset('tiny.png',8,8,[240,240,240]),
    solidAsset('second.png',sec.w,sec.h,[60,90,220]),
  ];
}

// 场景一：两张旧页。第一页同槽换按钮、删徽章，并把一张含外扩仍小于徽章槽的新图
// 放进唯一够大的旧空位；槽内余量透明，第二页无变化且不进增量包。
test('换按钮、删徽章、小图填空，无变化旧页省略于增量包',()=>{
  const { old,pages }=customOldPackage(SIZE,BLEED,oldSlots,2);
  const oldButton=findEntry(old.sprites,'button');
  const oldBadge=findEntry(old.sprites,'badge');

  const result=patch(old,pages,buildNew());

  assert.equal(result.pages,2,'不追加新页');
  assert.deepEqual(result.pageNames,old.pages,'保留旧页页名与顺序');

  const next=decodedManifest(result);
  assert.equal(next.sprites.some(s=>s.key==='badge'),false,'删除素材不再出现在新定位表');
  const button=findEntry(next.sprites,'button');
  assert.deepEqual(button.frame,oldButton.frame,'按钮同槽同框，沿用原画布偏移');
  assert.equal(button.page,0);
  const tiny=findEntry(next.sprites,'tiny');
  // tiny 含外扩 12×12，必须落在徽章回收槽（唯一够大的旧空位）。
  assert.equal(tiny.page,0);
  const badgeSlot=oldBadge.slot;
  assert.ok(tiny.frame.x>=badgeSlot.x+BLEED&&tiny.frame.y>=badgeSlot.y+BLEED
    &&tiny.frame.x+tiny.frame.w<=badgeSlot.x+badgeSlot.w-BLEED
    &&tiny.frame.y+tiny.frame.h<=badgeSlot.y+badgeSlot.h-BLEED,'新图放进徽章旧槽内');

  // 徽章槽内除 tiny 槽外的全部余量像素必须完全透明（覆盖任意贴角摆放与外扩回收）。
  const tinySlot=findEntry(result.entries,'tiny').slot;
  let residualPixels=0;
  for(let y=badgeSlot.y;y<badgeSlot.y+badgeSlot.h;y++) for(let x=badgeSlot.x;x<badgeSlot.x+badgeSlot.w;x++) {
    const inside=tinySlot.x<=x&&x<tinySlot.x+tinySlot.w&&tinySlot.y<=y&&y<tinySlot.y+tinySlot.h;
    if(inside) continue;
    residualPixels++;
    assert.equal(result.surfaces[0].data[(y*SIZE+x)*4+3],0,`徽章槽余量 (${x},${y}) 应透明`);
  }
  assert.ok(residualPixels>0,'徽章槽应存在未被 tiny 占用的余量');

  // 第二页解码后逐像素无变化，且省略于增量包。
  assert.ok(surfacesEqual(result.surfaces[1],pages[1]),'第二页像素无变化');
  assert.deepEqual(result.changedPages,[0]);
  assert.deepEqual(result.addedPages,[]);
});

test('增量包只含定位表与第一页 PNG',async()=>{
  const { old,pages }=customOldPackage(SIZE,BLEED,oldSlots,2);
  const result=patch(old,pages,buildNew());
  const zip=await buildIncremental(result);
  const { mkdtempSync,writeFileSync,rmSync,readdirSync }=await import('node:fs');
  const { tmpdir }=await import('node:os');
  const { join }=await import('node:path');
  const { execFileSync }=await import('node:child_process');
  const dir=mkdtempSync(join(tmpdir(),'incr-'));
  try {
    writeFileSync(join(dir,'p.zip'),zip);
    execFileSync('unzip',[join(dir,'p.zip'),'-d',dir]);
    assert.deepEqual(readdirSync(dir).filter(n=>n!=='p.zip').sort(),['sprites-01.png','sprites.json']);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test('裁后宽高相同但原画布偏移变化也回收整槽并迁位',()=>{
  const size=128, bleed=0;
  // 旧图：20×20 画布内 10×10 内容位于 (0,0)。
  const oldResult=runPack([paddedAsset('m.png',20,20,10,10,0,0,[100,100,100]),solidAsset('z.png',8,8,[1,2,3])],size,bleed);
  const { old,pages }=toOldPackage(oldResult);
  const oldEntry=findEntry(old.sprites,'m');
  // 新图：裁后仍是 10×10，但在画布里的偏移变成 (10,10)。
  const moved=patch(old,pages,[paddedAsset('m.png',20,20,10,10,10,10,[100,100,100]),solidAsset('z.png',8,8,[1,2,3])]);
  const next=findEntry(decodedManifest(moved).sprites,'m');
  assert.notDeepEqual(next.frame,oldEntry.frame,'偏移变化后离开原槽');
  assert.ok(moved.changedPages.includes(0));
});
