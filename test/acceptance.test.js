import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodePng,decodePng } from '../tools/lib/png-codec.js';
import { pack } from '../web/core/pack.js';
import { manifest } from '../web/core/manifest.js';
import { paintPage } from '../web/core/paint.js';
import { sampleGlyphRed,samplePageRed,referenceDistance,pageDistance,covers } from '../web/core/sdf/sample.js';
import { renderGlyph,probe } from '../web/core/sdf/workbench.js';

const W=48,H=40,HOLE={x:22,y:18,w:4,h:4};
function glyphReadings(insideHigh) {
  const values=insideHigh?[104,136,160,96]:[118,134,112,144];
  const out=new Uint8Array(W*H);
  for(let y=0;y<H;y++) for(let x=0;x<W;x++) {
    let reading=values[2];
    if(x===0) reading=values[0];
    else if(x===1) reading=values[1];
    if(x>=HOLE.x&&x<HOLE.x+HOLE.w&&y>=HOLE.y&&y<HOLE.y+HOLE.h) reading=values[3];
    out[y*W+x]=reading;
  }
  return out;
}
function makeGlyph(name,insideHigh,ticksPerPixel,alpha) {
  const readings=glyphReadings(insideHigh);
  const data=new Uint8ClampedArray(W*H*4);
  for(let i=0;i<W*H;i++) {
    data[i*4]=readings[i]; data[i*4+1]=7; data[i*4+2]=9; data[i*4+3]=alpha;
  }
  return {name,width:W,height:H,data,kind:'glyph',sdf:{contour:128,insideHigh,ticksPerPixel}};
}
function makeIcon() {
  const data=new Uint8ClampedArray(24*24*4);
  for(let i=0;i<24*24;i++) data.set([128,128,128,255],i*4);
  return {name:'gray-icon.png',width:24,height:24,data};
}
const assets=[makeGlyph('glyph-high.png',true,16,0),makeGlyph('glyph-low.png',false,8,255),makeIcon()];
const result=pack(assets,{size:128,bleed:1});
const page=paintPage(result,0);
const spec=manifest(result);
const sprites=Object.fromEntries(spec.sprites.map(s=>[s.key,s]));
const high=sprites['glyph-high'], low=sprites['glyph-low'], icon=sprites['gray-icon'];

test('三个素材落在同一张 128×128 实际 PNG 上',()=>{
  assert.equal(result.pages,1);
  assert.equal(page.width,128); assert.equal(page.height,128);
  for(const sprite of spec.sprites) assert.equal(sprite.page,0);
  const roundTrip=decodePng(encodePng(page));
  assert.deepEqual(roundTrip.data,page.data);
  assert.deepEqual([high.frame.w,high.frame.h],[48,40]);
  assert.deepEqual([low.frame.w,low.frame.h],[48,40]);
  assert.deepEqual([icon.frame.w,icon.frame.h],[24,24]);
});

test('字形登记信息与源稿规格一致，全透明稿保留整幅原画布',()=>{
  assert.deepEqual(high.sdf,{contour:128,insideHigh:true,ticksPerPixel:16});
  assert.deepEqual(low.sdf,{contour:128,insideHigh:false,ticksPerPixel:8});
  assert.deepEqual(high.trim,{x:0,y:0,w:48,h:40});
  assert.equal(high.empty,false);
  assert.deepEqual(high.source,{w:48,h:40});
  const highAsset=assets[0];
  assert.equal(highAsset.data[3],0);
  assert.equal(high.source.w,W);
  // 普通图标仍按普通作业登记。
  assert.equal(icon.kind,'icon'); assert.equal(icon.sdf,undefined);
});

test('红通道读数分布与验收规定逐像素一致',()=>{
  for(const [asset,col0,col1,rest,holeValue] of [[assets[0],104,136,160,96],[assets[1],118,134,112,144]]) {
    for(let y=0;y<H;y++) for(let x=0;x<W;x++) {
      const inHole=x>=22&&x<26&&y>=18&&y<22;
      const expected=inHole?holeValue:x===0?col0:x===1?col1:rest;
      assert.equal(asset.data[(y*W+x)*4],expected,`${asset.name}@${x},${y}`);
    }
  }
});

test('规定探针点的距离与覆盖结果',()=>{
  const points=[[-0.25,-0.25],[0.25,0.25],[0.75,5.5],[23.5,19.5],[21.5,20],[25.5,20],[23,17.5],[23,21.5]];
  const expected={
    // 完整二维双线性权重：(.25,.25) 的四邻域权重为 9/16、3/16、3/16、1/16。
    // 高读数字形：刻度 16。(-.25,-.25) 全夹到末端 104；孔边点读数 128。
    'glyph-high':new Map([
      ['-0.25,-0.25',-1.5],['0.25,0.25',-1],['0.75,5.5',0],['23.5,19.5',-2],
      ['21.5,20',0],['25.5,20',0],['23,17.5',0],['23,21.5',0]]),
    // 低读数字形：刻度 8。(-.25,-.25)=118；(.25,.25) 读数 122；(.75,5.5)=130；孔中 144。
    'glyph-low':new Map([
      ['-0.25,-0.25',1.25],['0.25,0.25',0.75],['0.75,5.5',-0.25],['23.5,19.5',-2],
      ['21.5,20',0],['25.5,20',0],['23,17.5',0],['23,21.5',0]]),
  };
  for(const [key,sprite] of [['glyph-high',high],['glyph-low',low]]) {
    const image=assets.find(a=>a.name===`${key}.png`);
    for(const [x,y] of points) {
      const d=pageDistance(page,sprite.frame,sprite.sdf,x,y);
      assert.ok(Math.abs(d-expected[key].get(`${x},${y}`))<1e-12,`${key}@${x},${y} = ${d}`);
      const p=probe(page,sprite,image,x,y);
      assert.equal(p.inside,covers(d));
      assert.ok(Math.abs(p.referenceDistance-d)<1e-12);
    }
  }
  // 轮廓穿越位置（y 取在列读数恒定的行上，退化为一维）：第一张 x=0.75，第二张 x=0.625。
  assert.equal(pageDistance(page,high.frame,high.sdf,0.75,5),0);
  assert.equal(pageDistance(page,low.frame,low.sdf,0.625,5),0);
});

test('轮廓内外两像素范围内误差不超过八分之一原像素',()=>{
  for(const sprite of [high,low]) {
    const image=assets.find(a=>a.name===`${sprite.key}.png`);
    let checked=0;
    for(let ix=-2;ix<=W+1;ix++) for(let iy=-2;iy<=H+1;iy++) {
      for(const fx of [0,0.25,0.5,0.75]) for(const fy of [0,0.25,0.5,0.75]) {
        const x=ix+fx, y=iy+fy;
        if(x<-0.5||x>W-0.5||y<-0.5||y>H-0.5) continue;
        const reference=referenceDistance(image,sprite.sdf,x,y);
        if(Math.abs(reference)>2) continue;
        const actual=pageDistance(page,sprite.frame,sprite.sdf,x,y);
        assert.ok(Math.abs(actual-reference)<=1/8+1e-12,`${sprite.key}@${x},${y}: ${actual} vs ${reference}`);
        checked++;
      }
    }
    assert.ok(checked>500);
  }
});

test('边缘、角上和半像素处只得到本字形样本',()=>{
  for(const sprite of [high,low]) {
    const edgePoints=[[-0.5,-0.5],[47.5,-0.5],[-0.5,39.5],[47.5,39.5],[-0.5,20],[47.5,20],[24,-0.5],[24,39.5]];
    for(const [x,y] of edgePoints) {
      assert.equal(samplePageRed(page,sprite.frame,x,y),sampleGlyphRed(assets.find(a=>a.name===`${sprite.key}.png`),x,y));
    }
  }
  // 两字形帧之间留有间隙，且图标占据独立区域：跨帧位置不会被借样。
  const frames=[high.frame,low.frame,icon.frame];
  for(let i=0;i<frames.length;i++) for(let j=i+1;j<frames.length;j++) {
    const a=frames[i],b=frames[j];
    const overlapX=a.x<b.x+b.w&&b.x<a.x+a.w, overlapY=a.y<b.y+b.h&&b.y<a.y+a.h;
    assert.ok(!(overlapX&&overlapY),`帧 ${i} 与 ${j} 重叠`);
  }
  // 在图标所在像素上，字形的越界读取仍等于自身末端读数而不是图标灰色。
  assert.notEqual(samplePageRed(page,high.frame,-0.5,-0.5),128);
});

test('工作台成品：距离非负为字内，内缩一原像素后孔与外边同时收缩',()=>{
  for(const [key,sprite] of [['glyph-high',high],['glyph-low',low]]) {
    const full=renderGlyph(page,sprite,{inset:0,scale:1});
    const eroded=renderGlyph(page,sprite,{inset:1,scale:1});
    const alphaAt=(img,x,y)=>img.data[(y*img.width+x)*4+3];
    // 孔中心在两张成品图里始终透明。
    assert.equal(alphaAt(full,24,20),0);
    assert.equal(alphaAt(eroded,24,20),0);
    // 高读数字形左上角是字外；低读数字形以孔中心代表字外。
    if(sprite.sdf.insideHigh) {
      assert.equal(alphaAt(full,0,0),0);
      assert.equal(alphaAt(eroded,0,0),0);
    }
    // 内缩图是成品图的严格子集。
    for(let i=0;i<full.width*full.height;i++) {
      if(eroded.data[i*4+3]>0) assert.ok(full.data[i*4+3]>0);
    }
    // 亚像素网格：内缩覆盖集是原覆盖集的严格子集，且外边、孔边都有点被吃掉。
    let fullCount=0,erodedCount=0,outerRemoved=false,holeRemoved=false;
    for(let gy=0;gy<H*4;gy++) for(let gx=0;gx<W*4;gx++) {
      const x=gx/4,y=gy/4;
      const d=pageDistance(page,sprite.frame,sprite.sdf,x,y);
      const c0=covers(d,0), c1=covers(d,1);
      if(c0) fullCount++;
      if(c1) erodedCount++;
      assert.ok(!c1||c0);
      const nearOuter=x<2||y<2;
      // 孔外两像素带状区：内缩前覆盖、内缩后被吃掉的点应出现在孔边。
      const nearHole=x>=19&&x<=28&&y>=15&&y<=24;
      if(c0&&!c1&&nearOuter) outerRemoved=true;
      if(c0&&!c1&&nearHole) holeRemoved=true;
    }
    assert.ok(erodedCount<fullCount);
    assert.ok(outerRemoved,`${key} 外边应被内缩吃掉一圈`);
    assert.ok(holeRemoved,`${key} 孔边应被内缩扩大一圈`);
  }
});

test('Alpha 与色彩描述不影响读数',()=>{
  const clone=structuredClone(assets[0]);
  for(let i=0;i<clone.data.length;i+=4) { clone.data[i+3]=255; clone.data[i+1]=200; clone.data[i+2]=10; }
  const repacked=pack([clone,assets[1],assets[2]],{size:128,bleed:1});
  const rePage=paintPage(repacked,0);
  const reSprite=manifest(repacked).sprites.find(s=>s.key==='glyph-high');
  for(const [x,y] of [[0,0],[1,5],[10,10],[24,20],[47,39]]) {
    assert.equal(samplePageRed(rePage,reSprite.frame,x,y),samplePageRed(page,high.frame,x,y));
  }
});
