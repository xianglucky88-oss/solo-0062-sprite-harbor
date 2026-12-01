import test from 'node:test';
import assert from 'node:assert/strict';
import { mipSettings, atlasSettings } from '../web/core/settings.js';
import { packMip } from '../web/core/mip-pack.js';
import { paintMipPage } from '../web/core/mip-paint.js';
import { mipManifest } from '../web/core/mip-manifest.js';
import { mipPageName, mipManifestName } from '../web/core/page-name.js';
import { pack } from '../web/core/pack.js';
import { paintPage } from '../web/core/paint.js';

function asset(name,width,height,pixels) {
  const data=new Uint8ClampedArray(width*height*4);
  for(const [x,y,r,g,b,a] of pixels) data.set([r,g,b,a],(y*width+x)*4);
  return {name,width,height,data};
}
const red=asset('red.png',5,3,[[0,0,255,0,0,128],[2,0,255,0,0,1],[2,2,255,0,0,8],[4,2,255,0,0,1]]);
const green=asset('green.png',2,2,[[0,0,0,255,0,128],[1,1,0,255,0,255]]);
const blank=asset('blank.png',4,4,[]);
const batch=[red,green,blank];

function pixel(image,x,y) { const at=(y*image.width+x)*4; return [...image.data.slice(at,at+4)]; }
function block(image,frame) {
  return Array.from({length:frame.h},(_,dy)=>Array.from({length:frame.w},(_,dx)=>pixel(image,frame.x+dx,frame.y+dy)));
}
function alphas(grid) { return grid.map(row=>row.map(cell=>cell[3])); }
const byKey=(result,key)=>result.entries.find(entry=>entry.key===key);

test('最小级 2×2：七级、整批同页、空帧每级一格',()=>{
  const result=packMip(batch,mipSettings(128,2));
  assert.deepEqual(result.levels.map(({size})=>size),[128,64,32,16,8,4,2]);
  assert.equal(result.pages,1);
  assert.ok(result.entries.every(entry=>entry.page===0));
  assert.deepEqual(byKey(result,'blank').frames.map(({w,h})=>[w,h]),Array(7).fill([1,1]));
});

test('各级采样格尺寸：裁框每级减半、末格裁边',()=>{
  const result=packMip(batch,mipSettings(128,2));
  assert.deepEqual(byKey(result,'red').frames.map(({w,h})=>[w,h]),[[5,3],[3,2],[2,1],[1,1],[1,1],[1,1],[1,1]]);
  assert.deepEqual(byKey(result,'green').frames.map(({w,h})=>[w,h]),[[2,2],[1,1],[1,1],[1,1],[1,1],[1,1],[1,1]]);
});

test('红图第一级 3×2：Alpha 两行 32、1、0 与 0、4、1，有覆盖处纯红',()=>{
  const result=packMip(batch,mipSettings(128,2));
  const grid=block(paintMipPage(result,1,0),byKey(result,'red').frames[1]);
  assert.deepEqual(alphas(grid),[[32,1,0],[0,4,1]]);
  for(const row of grid) for(const cell of row)
    assert.deepEqual(cell.slice(0,3),cell[3]?[255,0,0]:[0,0,0]);
});

test('红图第二级 2×1：Alpha 为 11、1',()=>{
  const result=packMip(batch,mipSettings(128,2));
  assert.deepEqual(alphas(block(paintMipPage(result,2,0),byKey(result,'red').frames[2])),[[11,1]]);
});

test('绿图第一级：Alpha 96 的纯绿单格',()=>{
  const result=packMip(batch,mipSettings(128,2));
  assert.deepEqual(block(paintMipPage(result,1,0),byKey(result,'green').frames[1]),[[[0,255,0,96]]]);
});

test('最小级 2×2：三件同页各占一格，红 9、绿 96、空帧透明黑',()=>{
  const result=packMip(batch,mipSettings(128,2));
  const page=paintMipPage(result,6,0);
  const cells=Object.fromEntries(result.entries.map(entry=>[entry.key,block(page,entry.frames[6])[0][0]]));
  assert.deepEqual(cells.red,[255,0,0,9]);
  assert.deepEqual(cells.green,[0,255,0,96]);
  assert.deepEqual(cells.blank,[0,0,0,0]);
  const spots=new Set(result.entries.map(entry=>{const {x,y}=entry.frames[6]; return `${x},${y}`;}));
  assert.equal(spots.size,3);
});

test('基础页按原尺寸交付裁框像素',()=>{
  const result=packMip(batch,mipSettings(128,2));
  const page=paintMipPage(result,0,0);
  const reds=block(page,byKey(result,'red').frames[0]);
  assert.deepEqual(reds[0][0],[255,0,0,128]);
  assert.deepEqual(reds[0][2],[255,0,0,1]);
  assert.deepEqual(reds[2][2],[255,0,0,8]);
  assert.deepEqual(reds[2][4],[255,0,0,1]);
  assert.deepEqual(reds[0][1],[0,0,0,0]);
  assert.deepEqual(block(page,byKey(result,'green').frames[0])[1][1],[0,255,0,255]);
});

test('同一组页在各级包含同一批精灵且采样框互不重叠',()=>{
  const result=packMip(batch,mipSettings(128,2));
  for(let level=0;level<result.levels.length;level++) {
    const {size}=result.levels[level];
    const frames=result.entries.filter(entry=>entry.page===0).map(entry=>entry.frames[level]);
    for(const {x,y,w,h} of frames) assert.ok(x>=0&&y>=0&&x+w<=size&&y+h<=size);
    for(let a=0;a<frames.length;a++) for(let b=a+1;b<frames.length;b++) {
      const A=frames[a],B=frames[b];
      assert.ok(A.x+A.w<=B.x||B.x+B.w<=A.x||A.y+A.h<=B.y||B.y+B.h<=A.y,`第 ${level} 级框位重叠`);
    }
  }
});

test('最小级 1×1：三件分成三组页，每组各级跟随同一精灵',()=>{
  const result=packMip(batch,mipSettings(128,1));
  assert.deepEqual(result.levels.map(({size})=>size),[128,64,32,16,8,4,2,1]);
  assert.equal(result.pages,3);
  assert.deepEqual(result.entries.map(entry=>entry.page).sort(),[0,1,2]);
  for(let page=0;page<3;page++) {
    const group=result.entries.filter(entry=>entry.page===page);
    assert.equal(group.length,1);
    for(let level=0;level<result.levels.length;level++) {
      const {size}=result.levels[level],frame=group[0].frames[level];
      assert.ok(frame.x+frame.w<=size&&frame.y+frame.h<=size);
    }
  }
});

test('定位 JSON 与预览同级同页',()=>{
  const result=packMip(batch,mipSettings(128,2));
  const manifest=mipManifest(result,6,0);
  assert.equal(manifest.mode,'mip');
  assert.equal(manifest.level,6);
  assert.equal(manifest.size,2);
  assert.equal(manifest.baseSize,128);
  assert.equal(manifest.minSize,2);
  assert.equal(manifest.levels,7);
  assert.equal(manifest.bleed,0);
  assert.equal(manifest.page,'sprites-l6-01.png');
  assert.equal(manifest.pages,1);
  assert.equal(manifest.sprites.length,3);
  for(const sprite of manifest.sprites) {
    assert.equal(sprite.page,0);
    assert.deepEqual([sprite.frame.w,sprite.frame.h],[1,1]);
  }
  const redSprite=manifest.sprites.find(sprite=>sprite.key==='red');
  assert.deepEqual(redSprite.trim,{x:0,y:0,w:5,h:3});
  assert.deepEqual(redSprite.source,{w:5,h:3});
  assert.equal(manifest.sprites.find(sprite=>sprite.key==='blank').empty,true);
  const level1=mipManifest(result,1,0);
  assert.equal(level1.size,64);
  assert.deepEqual(level1.sprites.find(sprite=>sprite.key==='red').frame,byKey(result,'red').frames[1]);
  assert.equal(mipPageName(1,0),'sprites-l1-01.png');
  assert.equal(mipManifestName(1,0),'sprites-l1-01.json');
});

test('Alpha 半值向上、RGB 按源 Alpha 加权',()=>{
  const half=asset('half.png',3,1,[[0,0,255,0,0,3],[2,0,255,0,0,3]]);
  const result=packMip([half],mipSettings(128,2));
  assert.deepEqual(alphas(block(paintMipPage(result,1,0),result.entries[0].frames[1])),[[2,3]]);
  const mix=asset('mix.png',2,1,[[0,0,255,0,0,1],[1,0,0,0,255,3]]);
  const mixed=packMip([mix],mipSettings(128,2));
  assert.deepEqual(block(paintMipPage(mixed,1,0),mixed.entries[0].frames[1]),[[[64,0,191,2]]]);
});

test('最小级设置校验',()=>{
  assert.throws(()=>mipSettings(128,3),/最小级/);
  assert.throws(()=>mipSettings(128,128),/最小级/);
  assert.throws(()=>mipSettings(128,0),/最小级/);
  assert.throws(()=>mipSettings(100,2),/图集边长/);
});

test('关闭模式：普通单级图集照常交付',()=>{
  const result=pack(batch,atlasSettings(128,2));
  assert.notEqual(result.mode,'mip');
  assert.equal(result.pages,1);
  const page=paintPage(result,0);
  const entry=byKey(result,'red');
  assert.equal(entry.frame.w,5);
  assert.equal(entry.frame.h,3);
  assert.deepEqual(pixel(page,entry.frame.x,entry.frame.y),[255,0,0,128]);
});
