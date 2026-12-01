import test from 'node:test';
import assert from 'node:assert/strict';
import { meshPairAssets } from '../web/core/mesh-demo.js';
import { packMesh } from '../web/core/mesh-pack.js';
import { pack } from '../web/core/pack.js';
import { manifest } from '../web/core/manifest.js';
import { paintPage } from '../web/core/paint.js';
import { encodePng } from '../web/core/png-encode.js';
import { decodePng } from '../web/core/png-decode.js';
import { demoAssets } from '../web/core/demo.js';

const assets=meshPairAssets(), result=packMesh(assets,128), spec=manifest(result);
const page=paintPage(result,0);
const atlasBytes=await (await encodePng(page)).arrayBuffer();
const atlas=await decodePng(new Uint8Array(atlasBytes));
const byKey=key=>spec.sprites.find(sprite=>sprite.key===key);
const frame=byKey('frame'), block=byKey('block');

function rebuild(sprite) {
  const canvas={width:sprite.source.w,height:sprite.source.h,data:new Uint8ClampedArray(sprite.source.w*sprite.source.h*4)};
  for(const quad of sprite.mesh) for(let y=0;y<quad.source.h;y++) for(let x=0;x<quad.source.w;x++) {
    const from=((quad.atlas.y+y)*atlas.width+quad.atlas.x+x)*4;
    const to=((quad.source.y+y)*canvas.width+quad.source.x+x)*4;
    canvas.data.set(atlas.data.subarray(from,from+4),to);
  }
  return canvas;
}

test('acceptance pair fits one 128 page under 24 triangles',()=>{
  assert.equal(result.pages,1);
  assert.deepEqual(spec.pages,['sprites-01.png']);
  assert.ok(result.triangles<=24,`triangles ${result.triangles}`);
  assert.equal(result.triangles,14);
});

test('frame trims to 104x104 and the block overlaps its hollow',()=>{
  assert.deepEqual(frame.trim,{x:12,y:12,w:104,h:104});
  assert.deepEqual(frame.origin,{x:0,y:0,w:104,h:104});
  assert.ok(block.origin.x>=frame.origin.x&&block.origin.x+block.origin.w<=frame.origin.x+frame.origin.w);
  assert.ok(block.origin.y>=frame.origin.y&&block.origin.y+block.origin.h<=frame.origin.y+frame.origin.h);
});

test('every mesh rect covers only non-zero alpha pixels',()=>{
  const source=assets.find(asset=>asset.name==='frame.png');
  for(const quad of frame.mesh) for(let y=0;y<quad.source.h;y++) for(let x=0;x<quad.source.w;x++) {
    const alpha=source.data[((quad.source.y+y)*128+quad.source.x+x)*4+3];
    assert.ok(alpha>0,`mesh covers transparent ${quad.source.x+x},${quad.source.y+y}`);
  }
});

test('exported page PNG preserves RGBA bit-for-bit',()=>{
  assert.equal(atlas.width,128); assert.equal(atlas.height,128);
  for(let i=0;i<page.data.length;i++) assert.equal(atlas.data[i],page.data[i],`byte ${i}`);
});

test('rebuild from PNG+JSON matches source including thin line and accent',()=>{
  const source=assets.find(asset=>asset.name==='frame.png');
  const rebuilt=rebuild(frame).data;
  for(let y=0;y<128;y++) for(let x=0;x<128;x++) {
    const i=(y*128+x)*4;
    if(source.data[i+3]===0) { assert.equal(rebuilt[i+3],0,`hole ${x},${y}`); continue; }
    for(let c=0;c<4;c++) assert.equal(rebuilt[i+c],source.data[i+c],`pixel ${x},${y} ch${c}`);
  }
});

test('block stays opaque inside the frame hole',()=>{
  const rebuilt=rebuild(block).data;
  for(let i=3;i<rebuilt.length;i+=4) assert.equal(rebuilt[i],255);
});

test('no atlas pixel is owned by two sprites',()=>{
  const owners=new Map();
  for(const sprite of spec.sprites) for(const quad of sprite.mesh) {
    for(let y=0;y<quad.atlas.h;y++) for(let x=0;x<quad.atlas.w;x++) {
      const key=`${quad.atlas.x+x},${quad.atlas.y+y}`;
      assert.equal(owners.has(key),false,`${key} owned twice`);
      owners.set(key,sprite.key);
    }
  }
});

test('rect mode still exports the classic manifest and page',()=>{
  const rect=pack(demoAssets(),{size:256,bleed:2});
  const rectSpec=manifest(rect);
  assert.equal(rectSpec.version,1);
  assert.equal(rectSpec.bleed,2);
  assert.ok(rectSpec.sprites.every(sprite=>sprite.frame&&!sprite.mesh));
  const rectPage=paintPage(rect,0);
  assert.equal(rectPage.width,256);
});

function drawAt(sprite,atlas,dx,dy) {
  const width=sprite.source.w+dx, height=sprite.source.h+dy;
  const out={width,height,data:new Uint8ClampedArray(width*height*4)};
  for(const quad of sprite.mesh) {
    const ax=Math.round(quad.uv.x*atlas.width), ay=Math.round(quad.uv.y*atlas.height);
    const aw=Math.round(quad.uv.w*atlas.width), ah=Math.round(quad.uv.h*atlas.height);
    for(let y=0;y<ah;y++) for(let x=0;x<aw;x++) {
      const from=((ay+y)*atlas.width+ax+x)*4;
      const tx=dx+quad.source.x+x, ty=dy+quad.source.y+y;
      if(tx<0||ty<0||tx>=width||ty>=height) continue;
      const to=(ty*width+tx)*4;
      for(let c=0;c<4;c++) out.data[to+c]=atlas.data[from+c];
    }
  }
  return out;
}

test('runtime can translate each sprite freely using only PNG+JSON',()=>{
  for(const sprite of spec.sprites) {
    const source=assets.find(asset=>asset.name===`${sprite.key}.png`);
    for(const [dx,dy] of [[0,0],[5,7],[13,3]]) {
      const drawn=drawAt(sprite,atlas,dx,dy);
      for(let y=0;y<sprite.source.h;y++) for(let x=0;x<sprite.source.w;x++) {
        const from=(y*sprite.source.w+x)*4, to=((dy+y)*drawn.width+dx+x)*4;
        assert.equal(drawn.data[to+3]===0,source.data[from+3]===0,`${sprite.key} alpha ${x},${y} @${dx},${dy}`);
        if(source.data[from+3]===0) continue;
        for(let c=0;c<4;c++) assert.equal(drawn.data[to+c],source.data[from+c],`${sprite.key} ${x},${y} c${c}`);
      }
    }
  }
});

test('accent and hairline sit in the left 16 hole columns and stay semi-transparent',()=>{
  const source=assets.find(asset=>asset.name==='frame.png');
  const pixel=(x,y)=>[...source.data.slice((y*128+x)*4,(y*128+x)*4+4)];
  const accent=[], line=[];
  for(let y=24;y<116;y++) for(let x=24;x<116;x++) {
    const rgba=pixel(x,y);
    if(!rgba[3]) continue;
    if(rgba[0]===250&&rgba[1]===164) accent.push([x-24,y-24]);
    if(rgba[0]===255&&rgba[1]===240) line.push([x-24,y-24]);
  }
  assert.equal(accent.length,16);
  assert.deepEqual([Math.min(...accent.map(p=>p[0])),Math.max(...accent.map(p=>p[0]))],[4,7]);
  assert.equal(line.length,16);
  assert.deepEqual([Math.min(...line.map(p=>p[0])),Math.max(...line.map(p=>p[0]))],[0,15]);
  assert.ok(pixel(28,28)[3]<255,'accent is semi-transparent');
  assert.ok(pixel(24,52)[3]<255,'line is semi-transparent');
});
