import test from 'node:test';
import assert from 'node:assert/strict';
import { atlasSettings } from '../web/core/settings.js';
import { pack } from '../web/core/pack.js';
import { paintPage } from '../web/core/paint.js';
import { manifest } from '../web/core/manifest.js';
import { extractSprite } from '../web/core/extract.js';

function asset(name,width,height,rect,allowRotate) {
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<rect.h;y++) for(let x=0;x<rect.w;x++) {
    const index=((rect.y+y)*width+rect.x+x)*4;
    data[index]=(x*7+y*3)%256; data[index+1]=(x*5+y*11)%256; data[index+2]=(x*13+y*17)%256; data[index+3]=255;
  }
  return {name,width,height,data,allowRotate};
}
const kept=()=>asset('kept.png',80,120,{x:3,y:5,w:72,h:112},false);
const strip=()=>asset('strip.png',120,48,{x:4,y:3,w:110,h:40},true);
const pixel=(image,x,y)=>[...image.data.slice((y*image.width+x)*4,(y*image.width+x)*4+4)];

test('许可旋转的长条转入同一页，未许可的保持原方向',()=>{
  const result=pack([kept(),strip()],atlasSettings(128,2,true));
  assert.equal(result.pages,1);
  const [first,second]=result.entries;
  assert.equal(first.key,'kept'); assert.equal(first.rotated,false);
  assert.deepEqual(first.frame,{x:2,y:2,w:72,h:112});
  assert.equal(second.key,'strip'); assert.equal(second.rotated,true);
  assert.deepEqual(second.frame,{x:78,y:2,w:40,h:110});
});

test('定位 JSON 只给旋转精灵标记 rotated，裁切与原图尺寸保持原方向',()=>{
  const table=manifest(pack([kept(),strip()],atlasSettings(128,2,true)));
  const keptSprite=table.sprites.find(sprite=>sprite.key==='kept'), stripSprite=table.sprites.find(sprite=>sprite.key==='strip');
  assert.equal('rotated' in keptSprite,false);
  assert.equal(stripSprite.rotated,true);
  assert.deepEqual(stripSprite.frame,{x:78,y:2,w:40,h:110});
  assert.deepEqual(stripSprite.trim,{x:4,y:3,w:110,h:40});
  assert.deepEqual(stripSprite.source,{w:120,h:48});
});

test('旋转帧在图集上实际转过，四角颜色与外扩对应转后的边',()=>{
  const assets=[kept(),strip()], page=paintPage(pack(assets,atlasSettings(128,2,true)),0);
  const source=assets[1], rect={x:4,y:3,w:110,h:40}, frame={x:78,y:2,w:40,h:110};
  const at=(x,y)=>pixel(page,x,y), src=(x,y)=>pixel(source,x,y);
  assert.deepEqual(at(frame.x,frame.y),src(rect.x,rect.y+rect.h-1));
  assert.deepEqual(at(frame.x+frame.w-1,frame.y),src(rect.x,rect.y));
  assert.deepEqual(at(frame.x+frame.w-1,frame.y+frame.h-1),src(rect.x+rect.w-1,rect.y));
  assert.deepEqual(at(frame.x,frame.y+frame.h-1),src(rect.x+rect.w-1,rect.y+rect.h-1));
  assert.deepEqual(at(frame.x-2,frame.y-2),at(frame.x,frame.y));
  assert.deepEqual(at(frame.x-2,frame.y+20),at(frame.x,frame.y+20));
});

test('取图方按 PNG 与 JSON 还原原图宽高、四角方向与透明边偏移',()=>{
  const assets=[kept(),strip()], result=pack(assets,atlasSettings(128,2,true));
  const page=paintPage(result,0), table=manifest(result);
  for(const [index,key] of ['kept','strip'].entries()) {
    const restored=extractSprite(page,table.sprites.find(sprite=>sprite.key===key));
    assert.equal(restored.width,assets[index].width);
    assert.equal(restored.height,assets[index].height);
    assert.ok(restored.data.every((value,offset)=>value===assets[index].data[offset]));
  }
});

test('未启用旋转的旧作业照常生成，可交给只认普通矩形帧的取图方',()=>{
  const result=pack([kept(),strip()],atlasSettings(128,2,false));
  assert.equal(result.pages,2);
  assert.ok(result.entries.every(entry=>entry.rotated===false));
  const table=manifest(result);
  assert.equal(JSON.stringify(table).includes('rotated'),false);
  for(const sprite of table.sprites) assert.deepEqual(Object.keys(sprite),['key','page','frame','source','trim','empty']);
});

test('未许可的素材即使开启旋转也保持原方向',()=>{
  const result=pack([kept(),asset('strip.png',120,48,{x:4,y:3,w:110,h:40},false)],atlasSettings(128,2,true));
  assert.equal(result.pages,2);
  assert.ok(result.entries.every(entry=>entry.rotated===false));
});

test('判断能否放下时计入实际外扩',()=>{
  const tight=pack([asset('wide.png',90,120,{x:4,y:4,w:82,h:112},false),strip()],atlasSettings(128,2,true));
  assert.equal(tight.pages,2);
  const fits=pack([asset('wide.png',88,120,{x:4,y:4,w:80,h:112},false),strip()],atlasSettings(128,2,true));
  assert.equal(fits.pages,1);
});

test('同样的素材、设置和许可重复生成，布局和方向一致',()=>{
  const settings=atlasSettings(128,2,true);
  const first=pack([kept(),strip()],settings), second=pack([kept(),strip()],settings);
  assert.equal(JSON.stringify(manifest(first)),JSON.stringify(manifest(second)));
  const a=paintPage(first,0), b=paintPage(second,0);
  assert.ok(a.data.every((value,offset)=>value===b.data[offset]));
});
