import { test } from 'node:test';
import assert from 'node:assert/strict';
import { patch } from '../web/core/patch.js';
import { buildIncremental } from '../web/core/incremental.js';
import { solidAsset,customOldPackage,findEntry,decodedManifest } from './helpers.js';

// 零外扩两张 128×128 旧页。
// 第一页：128×122 与 122×6，右下仅余 6×6。
// 第二页：128×120、120×8 与 8×8 红色按钮填满。
const SIZE=128, BLEED=0;
const oldSlots=[
  {key:'top',page:0,x:0,y:0,w:128,h:122,color:[10,10,10]},
  {key:'strip',page:0,x:0,y:122,w:122,h:6,color:[20,20,20]},
  {key:'head',page:1,x:0,y:0,w:128,h:120,color:[30,30,30]},
  {key:'band',page:1,x:0,y:120,w:120,h:8,color:[40,40,40]},
  {key:'button',page:1,x:120,y:120,w:8,h:8,color:[220,40,40]},
];

test('同名按钮改 6×6 迁到第一页空位，新增 8×8 蓝图占第二页旧按钮位',()=>{
  const { old,pages }=customOldPackage(SIZE,BLEED,oldSlots,2);
  const oldButton=findEntry(old.sprites,'button');
  const newAssets=[
    solidAsset('top.png',128,122,[10,10,10]),
    solidAsset('strip.png',122,6,[20,20,20]),
    solidAsset('head.png',128,120,[30,30,30]),
    solidAsset('band.png',120,8,[40,40,40]),
    solidAsset('button.png',6,6,[220,40,40]),  // 同名按钮缩小
    solidAsset('blueprint.png',8,8,[40,90,220]), // 新增蓝图
  ];
  const result=patch(old,pages,newAssets);

  assert.equal(result.pages,2,'两页即可容纳，不追加新页');
  const button=findEntry(result.entries,'button');
  const blueprint=findEntry(result.entries,'blueprint');

  // 按钮去第一页，落在右下角 6×6 空位。
  assert.equal(button.page,0);
  assert.deepEqual(button.slot,{x:122,y:122,w:6,h:6});
  assert.notDeepEqual(button.frame,oldButton.frame,'按钮已离开第二页旧槽');

  // 蓝图占第二页原按钮 8×8 槽位。
  assert.equal(blueprint.page,1);
  assert.deepEqual(blueprint.slot,{x:120,y:120,w:8,h:8});

  const out=decodedManifest(result);
  assert.deepEqual(findEntry(out.sprites,'button').frame,{x:122,y:122,w:6,h:6});
  assert.deepEqual(findEntry(out.sprites,'blueprint').frame,{x:120,y:120,w:8,h:8});

  // 两张页都有变化，增量包包含两张页与新版定位表。
  assert.deepEqual(result.changedPages.sort((a,b)=>a-b),[0,1]);
  assert.deepEqual(result.addedPages,[]);
});

test('迁位增量包内含两页 PNG 与定位表',async()=>{
  const { old,pages }=customOldPackage(SIZE,BLEED,oldSlots,2);
  const result=patch(old,pages,[
    solidAsset('top.png',128,122,[10,10,10]),
    solidAsset('strip.png',122,6,[20,20,20]),
    solidAsset('head.png',128,120,[30,30,30]),
    solidAsset('band.png',120,8,[40,40,40]),
    solidAsset('button.png',6,6,[220,40,40]),
    solidAsset('blueprint.png',8,8,[40,90,220]),
  ]);
  const zip=await buildIncremental(result);
  const { mkdtempSync,writeFileSync,rmSync,readdirSync }=await import('node:fs');
  const { tmpdir }=await import('node:os');
  const { join }=await import('node:path');
  const { execFileSync }=await import('node:child_process');
  const dir=mkdtempSync(join(tmpdir(),'migr-'));
  try {
    writeFileSync(join(dir,'p.zip'),zip);
    execFileSync('unzip',[join(dir,'p.zip'),'-d',dir]);
    assert.deepEqual(readdirSync(dir).filter(n=>n!=='p.zip').sort(),['sprites-01.png','sprites-02.png','sprites.json']);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
