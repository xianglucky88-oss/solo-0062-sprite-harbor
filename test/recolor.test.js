import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeIndexedPng } from '../web/recolor/core/indexed-png-encode.js';
import { decodeIndexedPng } from '../web/recolor/core/indexed-png-decode.js';
import { readRecolorAsset, trimIndexed } from '../web/recolor/core/indexed-asset.js';
import { packRecolor } from '../web/recolor/core/recolor-pack.js';
import { paintIndexPage } from '../web/recolor/core/recolor-paint.js';
import { recolorManifest } from '../web/recolor/core/recolor-manifest.js';
import { loadRecolorAtlas } from '../web/recolor/core/recolor-library.js';
import { pngChunk } from '../web/recolor/core/png-chunk.js';
import { deflate } from '../web/recolor/core/stream-codec.js';
function parseIndexText(text) {
  const map=new Map();
  for(const rawLine of text.split(/\r?\n/)) {
    const line=rawLine.trim();
    if(!line||line.startsWith('#')) continue;
    const [name,...rest]=line.split(/[,\s]+/).filter(Boolean);
    const indices=rest.map(value=>Number(value));
    if(!name||indices.some(value=>!Number.isInteger(value)||value<0||value>255)) throw new Error(`配置行无法解析：${rawLine}`);
    map.set(name,indices);
  }
  return map;
}
const TEAL=[40,160,170], CRIMSON=[210,60,90], NEUTRAL=[200,200,200], INK=[20,24,28];
function indexFile(name,width,height,palette,grid) {
  const indices=Uint8Array.from(grid.flat());
  return {name,width,height,indices,palette:palette.map(color=>[...color])};
}
async function asFile(asset) {
  const bytes=await encodeIndexedPng(asset);
  return {name:asset.name,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
}
function makeHero() {
  const palette=Array.from({length:16},()=>[...INK,255]);
  palette[0]=[0,0,0,0];
  palette[4]=[...TEAL,128];
  palette[9]=[...TEAL,128];
  palette[2]=[...NEUTRAL,255];
  const grid=[
    [0,0,0,2,2,2,0,0],
    [0,0,2,4,4,9,2,0],
    [0,2,4,4,9,9,4,2],
    [0,2,2,9,4,9,2,2],
    [0,0,2,4,9,4,2,0],
    [0,0,0,2,2,2,0,0],
  ];
  return indexFile('hero.png',8,6,palette,grid);
}
function makeRival() {
  const palette=Array.from({length:16},()=>[...INK,255]);
  palette[0]=[0,0,0,0];
  palette[4]=[...CRIMSON,255];
  palette[9]=[...NEUTRAL,255];
  palette[7]=[...INK,255];
  const grid=[
    [0,0,7,7,7,7,0,0,0],
    [0,7,4,4,9,9,7,7,0],
    [0,7,4,9,9,4,4,7,0],
    [0,7,7,9,4,9,4,7,0],
    [0,0,7,4,9,4,7,7,0],
    [0,0,7,7,7,7,0,0,0],
    [0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0],
  ];
  return indexFile('rival.png',9,8,palette,grid);
}
function rgbaAt(image,x,y) { return image.data.subarray((y*image.width+x)*4,(y*image.width+x)*4+4); }
test('索引 PNG 往返：八位非隔行 sRGB，索引身份与逐像素透明通道保留',async()=>{
  const hero=makeHero();
  const decoded=await decodeIndexedPng(await encodeIndexedPng(hero));
  assert.deepEqual(decoded.indices,hero.indices);
  assert.deepEqual(decoded.palette[4],[...TEAL,128]);
  assert.deepEqual(decoded.palette[9],[...TEAL,128]);
  const bytes=await encodeIndexedPng(hero);
  const text=String.fromCharCode(...bytes.slice(0,8));
  assert.equal(text,'\x89PNG\r\n\x1a\n');
  assert.ok(String.fromCharCode(...bytes).includes('sRGB'));
});
test('导入拒绝隔行、非索引或非 8 位 PNG',async()=>{
  const hero=makeHero();
  const valid=await asFile(hero);
  const asset=await readRecolorAsset(valid,[4,9]);
  assert.deepEqual(asset.replaceable,[4,9]);
  await assert.rejects(()=>readRecolorAsset({name:'x.png',arrayBuffer:async()=>new ArrayBuffer(8)},[4]),/PNG/);
  const trimmed=trimIndexed(asset);
  assert.deepEqual(trimmed.rect,{x:1,y:0,w:7,h:6});
  for(const [bitDepth,colorType,interlace,message] of [[8,6,0,'索引（调色板）PNG'],[4,3,0,'8 位 PNG'],[8,3,1,'非隔行 PNG']]) {
    const invalid=await buildPng(bitDepth,colorType,interlace);
    await assert.rejects(()=>decodeIndexedPng(invalid),new RegExp(message),`必须拒绝 ${message}`);
  }
});
async function buildPng(bitDepth,colorType,interlace) {
  const ihdr=new Uint8Array(13), view=new DataView(ihdr.buffer);
  view.setUint32(0,2); view.setUint32(4,2);
  ihdr[8]=bitDepth; ihdr[9]=colorType; ihdr[12]=interlace;
  const idat=await deflate(new Uint8Array(9));
  const parts=[new Uint8Array([137,80,78,71,13,10,26,10]),pngChunk('IHDR',ihdr),pngChunk('IDAT',idat),pngChunk('IEND')];
  const total=parts.reduce((sum,part)=>sum+part.length,0), out=new Uint8Array(total);
  let offset=0;
  for(const part of parts) { out.set(part,offset); offset+=part.length; }
  return out;
}
test('验收：同图集两张透明边不同的角色稿，同 RGBA 的索引 4/9 不被合并',async()=>{
  const hero=await readRecolorAsset(await asFile(makeHero()),[4]);
  const rival=await readRecolorAsset(await asFile(makeRival()),[9]);
  const result=packRecolor([hero,rival],{size:256,bleed:2});
  const heroEntry=result.entries.find(entry=>entry.key==='hero');
  const rivalEntry=result.entries.find(entry=>entry.key==='rival');
  const heroSlot4=heroEntry.map.get(4), heroSlot9=heroEntry.map.get(9);
  assert.notEqual(heroSlot4,heroSlot9,'索引 4 和 9 即使默认 RGBA 完全相同也必须占据不同槽位');
  assert.deepEqual(result.palette[heroSlot4],[...TEAL,128]);
  assert.deepEqual(result.palette[heroSlot9],[...TEAL,128]);
  assert.notEqual(heroEntry.map.get(4),rivalEntry.map.get(4),'可替换索引在每个素材内独占槽位，不跨素材共享');
  assert.equal(heroEntry.map.get(0),rivalEntry.map.get(0),'同 RGBA 的非替换透明索引可跨素材共享槽位');
  const manifest=recolorManifest(result);
  assert.equal(manifest.kind,'indexed-recolor');
  assert.deepEqual(manifest.sprites.find(sprite=>sprite.key==='hero').colors,[{index:heroSlot4,default:[...TEAL,128]}]);
  assert.deepEqual(manifest.sprites.find(sprite=>sprite.key==='rival').colors,[{index:rivalEntry.map.get(9),default:[...NEUTRAL,255]}]);
  const pngs=[];
  for(let page=0;page<result.pages;page++) {
    const image=paintIndexPage(result,page);
    pngs.push(await encodeIndexedPng({width:result.size,height:result.size,indices:image.indices,palette:result.palette}));
  }
  const library=await loadRecolorAtlas(manifest,pngs);
  const defaultHero=library.restore('hero'), defaultRival=library.restore('rival');
  const expectedHero=composeExpected(hero,trimIndexed(hero).rect,hero.palette);
  const expectedRival=composeExpected(rival,trimIndexed(rival).rect,rival.palette);
  assert.deepEqual([...defaultHero.data],[...expectedHero.data],'默认恢复须与原画布逐像素一致（含透明度）');
  assert.deepEqual([...defaultRival.data],[...expectedRival.data]);
  const teamA=[255,0,0], teamB=[0,128,255];
  library.recolor('hero',teamA);
  const heroA=library.recolor('hero',teamA);
  assert.deepEqual([...rgbaAt(heroA,3,1)],[...teamA,128],'替换后 RGB 变化而 alpha 128 保留');
  assert.deepEqual([...rgbaAt(heroA,5,1)],[...TEAL,128],'同 RGBA 的索引 9 像素必须留在原色');
  const rivalUntouched=library.restore('rival');
  assert.deepEqual([...rgbaAt(rivalUntouched,4,1)],[...NEUTRAL,255],'第二张稿的索引 9 未被第一张换色波及');
  library.recolor('rival',teamB);
  const rivalB=library.recolor('rival',teamB);
  assert.deepEqual([...rgbaAt(rivalB,4,1)],[...teamB,255]);
  assert.deepEqual([...rgbaAt(rivalB,2,1)],[...CRIMSON,255],'第二张稿索引 4 是固定色，不参与换色');
  const heroStillA=library.recolor('hero',teamA);
  assert.deepEqual([...rgbaAt(heroStillA,3,1)],[...teamA,128]);
  library.restoreAll();
  const restoredHero=library.restore('hero'), restoredRival=library.restore('rival');
  assert.deepEqual([...restoredHero.data],[...expectedHero.data],'来回切换后恢复默认，透明度与可见 RGB 逐像素一致');
  assert.deepEqual([...restoredRival.data],[...expectedRival.data]);
});
test('裁边偏移恢复：透明边不同的两稿各自回到原画布坐标',async()=>{
  const hero=await readRecolorAsset(await asFile(makeHero()),[4]);
  const rival=await readRecolorAsset(await asFile(makeRival()),[9]);
  const result=packRecolor([hero,rival],{size:256,bleed:1});
  const manifest=recolorManifest(result);
  const pngs=[];
  for(let page=0;page<result.pages;page++) {
    const image=paintIndexPage(result,page);
    pngs.push(await encodeIndexedPng({width:result.size,height:result.size,indices:image.indices,palette:result.palette}));
  }
  const library=await loadRecolorAtlas(manifest,pngs);
  const heroSprite=manifest.sprites.find(sprite=>sprite.key==='hero');
  const rivalSprite=manifest.sprites.find(sprite=>sprite.key==='rival');
  assert.equal(heroSprite.trim.x,1);
  assert.equal(rivalSprite.trim.x,1);
  assert.equal(rivalSprite.trim.h,6,'rival 底部两行全透明被裁掉');
  const heroImage=library.restore('hero');
  assert.equal(heroImage.width,8); assert.equal(heroImage.height,6);
  assert.deepEqual([...rgbaAt(heroImage,0,0)],[0,0,0,0],'源画布内完全透明的像素仍为透明');
  const rivalImage=library.restore('rival');
  assert.equal(rivalImage.width,9); assert.equal(rivalImage.height,8);
  assert.deepEqual([...rgbaAt(rivalImage,0,7)],[0,0,0,0]);
});
function composeExpected(asset,rect,palette) {
  const data=new Uint8ClampedArray(asset.width*asset.height*4);
  for(let y=0;y<rect.h;y++) for(let x=0;x<rect.w;x++) {
    const index=asset.indices[(rect.y+y)*asset.width+rect.x+x];
    data.set(palette[index],((rect.y+y)*asset.width+rect.x+x)*4);
  }
  return {width:asset.width,height:asset.height,data};
}
test('两个可替换索引可分别反复换色，已读页对象在切换间复用',async()=>{
  const hero=await readRecolorAsset(await asFile(makeHero()),[4,9]);
  const rival=await readRecolorAsset(await asFile(makeRival()),[9]);
  const result=packRecolor([hero,rival],{size:256,bleed:2});
  const manifest=recolorManifest(result);
  const pngs=[];
  for(let page=0;page<result.pages;page++) {
    const image=paintIndexPage(result,page);
    pngs.push(await encodeIndexedPng({width:result.size,height:result.size,indices:image.indices,palette:result.palette}));
  }
  const library=await loadRecolorAtlas(manifest,pngs);
  const pageRef=library.pages[0];
  const before=library.restore('hero');
  const team=[12,34,56];
  library.recolor('hero',team);
  const after=library.recolor('hero',[99,88,77]);
  assert.equal(library.pages[0],pageRef,'换色不重新解码或打包，已读页直接复用');
  assert.equal(after.width,before.width);
  const heroEntry=result.entries.find(entry=>entry.key==='hero');
  const slot4=heroEntry.map.get(4), slot9=heroEntry.map.get(9);
  assert.deepEqual(library.pages[0].working[slot4],[99,88,77,128]);
  assert.deepEqual(library.pages[0].working[slot9],[99,88,77,128],'两个可替换索引同时换色且保留各自 alpha');
  library.restoreAll();
  assert.deepEqual(library.pages[0].working[slot4],[...TEAL,128]);
  assert.deepEqual(library.pages[0].working[slot9],[...TEAL,128]);
  void rival;
});
test('换色索引配置解析支持空格与逗号、注释和无扩展名素材名',()=>{
  const map=parseIndexText('# 注释行\nhero.png 4 9\nrival.png, 4\nknight 2 3\n');
  assert.deepEqual(map.get('hero.png'),[4,9]);
  assert.deepEqual(map.get('rival.png'),[4]);
  assert.deepEqual(map.get('knight'),[2,3]);
  assert.throws(()=>parseIndexText('hero.png 256'),/无法解析/);
  assert.throws(()=>parseIndexText('hero.png x'),/无法解析/);
});
test('合并调色板超过 256 槽位时显式报错',()=>{
  const assets=[];
  for(let n=0;n<32;n++) {
    const palette=Array.from({length:10},(_,index)=>[n*9+index,255-(n*5+index)%256,(n*3+index*7)%256,255]);
    const indices=new Uint8Array([1,2,3,4,5,6,7,8,9]);
    assets.push({name:`sprite-${n}.png`,key:`sprite-${n}`,width:9,height:1,indices,palette,replaceable:[1,2]});
  }
  assert.throws(()=>packRecolor(assets,{size:256,bleed:0}),/256/);
});
