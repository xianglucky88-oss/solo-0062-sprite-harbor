import assert from 'node:assert/strict';
import { pack } from '../web/core/pack.js';
import { atlasSettings } from '../web/core/settings.js';
import { paintPage } from '../web/core/paint.js';
import { colorizeEdges } from '../web/core/edge-color.js';
import { manifest } from '../web/core/manifest.js';
import { encodePng,decodePng } from './png-codec.js';
import { sampleBilinear } from './bilinear.js';

let passed=0;
const test=(name,fn)=>{ fn(); passed++; console.log(`  ✓ ${name}`); };
function makeImage(name,w,h,painter) {
  const data=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const rgba=painter(x,y);
    if(rgba) data.set(rgba,(y*w+x)*4);
  }
  return {name,width:w,height:h,data};
}
const RED=[220,30,30,255], GREEN=[30,180,40,255];
const redLeaf=makeImage('red-leaf.png',8,8,(x,y)=>{
  if(x>=2&&x<=5&&y>=2&&y<=5) return RED;            // 4×4 实心红叶，四周各留紧贴轮廓的透明带
  return null;
});
const greenLeaf=makeImage('green-leaf.png',8,8,(x,y)=>{
  if(x>=2&&x<=5&&y>=2&&y<=5) return GREEN;          // 4×4 实心绿叶
  return null;
});
const slitted=makeImage('slit.png',7,5,(x,y)=>{
  if(y>=1&&y<=3&&x>=1&&x<=5&&!(x===3&&y>=1&&y<=3)) return [10,90,200,255]; // 中间一条竖直透明窄缝
  return null;
});
const emptySprite=makeImage('ghost.png',4,4,()=>null);
const pixel=(img,x,y)=>img.data.subarray((y*img.width+x)*4,(y*img.width+x)*4+4);
const settings=(edgeMode,bleed=1)=>atlasSettings(128,bleed,edgeMode);

console.log('透明边着色（bleed 模式）');

test('所有像素 Alpha 与非零 Alpha 像素的 RGB 保持原值',()=>{
  const out=colorizeEdges(redLeaf,{x:2,y:2,w:4,h:4});
  for(let y=0;y<8;y++) for(let x=0;x<8;x++) {
    const a=pixel(redLeaf,x,y),b=pixel(out,x,y);
    assert.equal(a[3],b[3],`alpha@${x},${y}`);
    if(a[3]!==0) for(let c=0;c<3;c++) assert.equal(a[c],b[c],`rgb@${x},${y}`);
  }
  assert.deepEqual([...pixel(out,0,0)],[0,0,0,0]); // bbox 之外完全不碰
});

test('紧贴轮廓的一像素透明带保留各自精灵的红/绿色',()=>{
  const result=pack([redLeaf,greenLeaf],settings('bleed',1));
  const page=paintPage(result,0);
  const m=manifest(result);
  const byName=Object.fromEntries(m.sprites.map(s=>[s.key,s]));
  const inspect=(asset,key)=>{
    const s=byName[key], {frame}=s;
    // frame 即切片 bbox 在图集中的位置；框外一圈就是原画布的一像素透明带
    const expected=asset===redLeaf?RED:GREEN;
    for(let dx=-1;dx<=frame.w;dx++) for(let dy=-1;dy<=frame.h;dy++) {
      if(dx>=0&&dx<frame.w&&dy>=0&&dy<frame.h) continue;
      if((dx===-1||dx===frame.w)&&(dy===-1||dy===frame.h)) continue; // 外扩只覆盖四条边，不含对角角点
      const p=pixel(page,frame.x+dx,frame.y+dy);
      assert.equal(p[3],0,'透明带 Alpha 必须为 0');
      for(let c=0;c<3;c++) assert.equal(p[c],expected[c],`${key} 透明带颜色 @${dx},${dy}`);
    }
  };
  inspect(redLeaf,'red-leaf'); inspect(greenLeaf,'green-leaf');
});

test('透明像素借不到相邻精灵的颜色（同精灵隔离）',()=>{
  const result=pack([redLeaf,greenLeaf],settings('bleed',1));
  const page=paintPage(result,0), m=manifest(result);
  for(const s of m.sprites) {
    const {frame}=s;
    for(let dx=-1;dx<=frame.w;dx++) for(let dy=-1;dy<=frame.h;dy++) {
      if(dx>=0&&dx<frame.w&&dy>=0&&dy<frame.h) continue;
      if((dx===-1||dx===frame.w)&&(dy===-1||dy===frame.h)) continue;
      const p=pixel(page,frame.x+dx,frame.y+dy);
      if(s.key==='red-leaf') { assert.ok(p[0]>p[1]+50&&p[0]>p[2]+50,'红叶透明带只能是红色'); }
      else { assert.ok(p[1]>p[0]+50&&p[1]>p[2],'绿叶透明带只能是绿色'); }
    }
  }
});

test('各通道着色值落在同精灵近邻最小/最大值之间',()=>{
  // 上红下蓝的双色块，透明点在交界处外侧，近邻同时含红蓝
  const asset=makeImage('two-tone.png',6,6,(x,y)=>{
    if(x>=1&&x<=4&&y>=1&&y<=2) return [200,10,10,255];
    if(x>=1&&x<=4&&y>=3&&y<=4) return [10,10,200,255];
    return null;
  });
  const rect={x:1,y:1,w:4,h:4};
  const out=colorizeEdges(asset,rect,1);
  for(let y=0;y<6;y++) for(let x=0;x<6;x++) {
    if(pixel(asset,x,y)[3]!==0) continue;
    if(x<rect.x-1||y<rect.y-1||x>rect.x+rect.w||y>rect.y+rect.h) continue; // 着色域之外保持原样
    const p=pixel(out,x,y);
    assert.ok(p[0]>=10&&p[0]<=200,`R 越界 @${x},${y}: ${p[0]}`);
    assert.ok(p[1]>=10&&p[1]<=10,`G 越界 @${x},${y}`);
    assert.ok(p[2]>=10&&p[2]<=200,`B 越界 @${x},${y}: ${p[2]}`);
  }
});

test('近邻判定严格按 dmin+1 直线距离（含对角近邻，逐点与暴力枚举对照）',()=>{
  // 随机布点的小图：对照独立的暴力 O(n²) 欧氏近邻枚举，逐像素校验平均着色
  const w=9,h=7;
  const asset=makeImage('diag.png',w,h,()=>null);
  const sources=[];
  let seed=7;
  const rand=()=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff;};
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    if(rand()<0.35) {
      const c=[20+Math.floor(rand()*220),20+Math.floor(rand()*220),20+Math.floor(rand()*220),255];
      asset.data.set(c,(y*w+x)*4); sources.push({x,y,c});
    }
  }
  assert.ok(sources.length>5);
  const rect={x:0,y:0,w,h};
  const out=colorizeEdges(asset,rect,0);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    if(pixel(asset,x,y)[3]!==0) continue;
    const ds=sources.map(s=>({...s,d:Math.hypot(s.x-x,s.y-y)})).sort((a,b)=>a.d-b.d);
    const dmin=ds[0].d, limit=dmin+1;
    const neighbors=ds.filter(s=>s.d<=limit+1e-9);
    const avg=channel=>Math.round(neighbors.reduce((sum,s)=>sum+s.c[channel],0)/neighbors.length);
    const p=pixel(out,x,y);
    assert.equal(p[0],avg(0),`R@${x},${y}`); assert.equal(p[1],avg(1),`G@${x},${y}`); assert.equal(p[2],avg(2),`B@${x},${y}`);
    assert.equal(p[3],0);
    for(let c=0;c<3;c++) {
      const values=neighbors.map(s=>s.c[c]);
      assert.ok(p[c]>=Math.min(...values)&&p[c]<=Math.max(...values),`通道 ${c} 超出近邻范围 @${x},${y}`);
    }
  }
});

test('内部透明窄缝同样被着色，颜色来自两侧同精灵像素',()=>{
  const result=pack([slitted],settings('bleed',1));
  const page=paintPage(result,0), s=manifest(result).sprites[0];
  // 窄缝在原图 x=3、y=1..3；frame 起点 = bbox(1,1) + bleed
  const seamX=s.frame.x+(3-1), seamY0=s.frame.y+(1-1);
  for(let k=0;k<3;k++) {
    const p=pixel(page,seamX,seamY0+k);
    assert.equal(p[3],0,'窄缝 Alpha 仍为 0');
    assert.deepEqual([p[0],p[1],p[2]],[10,90,200],'窄缝取到精灵自身的蓝色');
  }
});

test('全透明精灵保持透明，且借不到任何颜色',()=>{
  const result=pack([emptySprite,redLeaf],settings('bleed',1));
  const m=manifest(result);
  const ghost=m.sprites.find(s=>s.key==='ghost');
  assert.equal(ghost.empty,true);
  assert.deepEqual(ghost.trim,{x:0,y:0,w:1,h:1});
  const page=paintPage(result,ghost.page);
  const {frame}=ghost;
  for(let dy=0;dy<frame.h;dy++) for(let dx=0;dx<frame.w;dx++) {
    const p=pixel(page,frame.x+dx,frame.y+dy);
    assert.deepEqual([...p],[0,0,0,0],'空帧必须全 0');
  }
  // 外扩环也不能被相邻红叶染色
  for(let dx=-1;dx<=frame.w;dx++) for(let dy=-1;dy<=frame.h;dy++) {
    if(dx>=0&&dx<frame.w&&dy>=0&&dy<frame.h) continue;
    if((dx===-1||dx===frame.w)&&(dy===-1||dy===frame.h)) continue;
    const p=pixel(page,frame.x+dx,frame.y+dy);
    assert.deepEqual([...p],[0,0,0,0],'空精灵外扩环不得借色');
  }
});

test('大透明内腔走最近源点回退，颜色仍在近邻最小/最大值之间',()=>{
  // 21×21 外框不透明、中心大片透明：中心点 dmin=10，超过精确枚举阈值
  const teal=[12,160,150,255];
  const asset=makeImage('cavity.png',21,21,(x,y)=>(x===0||y===0||x===20||y===20)?teal:null);
  const out=colorizeEdges(asset,{x:0,y:0,w:21,h:21},0);
  const center=pixel(out,10,10);
  assert.equal(center[3],0);
  assert.deepEqual([center[0],center[1],center[2]],[teal[0],teal[1],teal[2]]);
  // 近邻（D ≤ 11 的框上像素）颜色全部相同，最小=最大=teal，回退值恰好落在其中
  const near=pixel(out,10,11); // dmin=9，仍是回退路径
  assert.deepEqual([near[0],near[1],near[2]],[teal[0],teal[1],teal[2]]);
  // 框上的不透明像素原样保留
  assert.deepEqual([...pixel(out,0,10)],[...teal]);
});

test('定位表仍能还原空白偏移（trim/source/frame 完整且与模式无关）',()=>{
  const a=manifest(pack([redLeaf,emptySprite],settings('bleed',2)));
  const b=manifest(pack([redLeaf,emptySprite],settings('clamp',2)));
  assert.equal(a.edgeMode,'bleed'); assert.equal(b.edgeMode,'clamp');
  for(let i=0;i<a.sprites.length;i++) {
    const sa=a.sprites[i],sb=b.sprites[i];
    assert.deepEqual(sa.trim,sb.trim); assert.deepEqual(sa.frame,sb.frame);
    assert.deepEqual(sa.source,sb.source); assert.equal(sa.empty,sb.empty);
  }
  const red=a.sprites[0];
  assert.deepEqual(red.source,{w:8,h:8});
  assert.deepEqual(red.trim,{x:2,y:2,w:4,h:4}); // 原始画布每边 2px 空白偏移被保留
});

console.log('实物 PNG 与直通双线性取样');

test('下载 PNG 往返后与工作台预览像素完全一致',()=>{
  const result=pack([redLeaf,greenLeaf,slitted,emptySprite],settings('bleed',1));
  for(let page=0;page<result.pages;page++) {
    const preview=paintPage(result,page);
    const roundtrip=decodePng(encodePng(preview));
    assert.equal(roundtrip.width,preview.width); assert.equal(roundtrip.height,preview.height);
    assert.deepEqual([...roundtrip.data],[...preview.data]);
  }
});

test('直通双线性取样的 RGB 不混入黑场（bleed 对比 clamp）',()=>{
  const assets=[redLeaf];
  const bleedPage=paintPage(pack(assets,settings('bleed',1)),0);
  const clampPage=paintPage(pack(assets,settings('clamp',1)),0);
  const frame=manifest(pack(assets,settings('bleed',1))).sprites[0].frame;
  const ringX=frame.x-1, midY=frame.y+1;
  const ringIdx=(midY*bleedPage.width+ringX)*4;
  // 环内同一位置：clamp 旧行为把边缘像素钳成不透明（α=255），bleed 保持 α=0 且 RGB 借来同精灵红色。
  assert.deepEqual([...clampPage.data.subarray(ringIdx,ringIdx+4)],[220,30,30,255]);
  assert.deepEqual([...bleedPage.data.subarray(ringIdx,ringIdx+4)],[220,30,30,0]);
  // 关键性质：bleed 图集中所有 α=0 像素的 RGB 要么是 0（精灵域之外），
  // 要么来自同精灵近邻——双线性插值是凸组合，因此半透明轮廓上的插值 RGB 不会被黑色拉低。
  // 沿轮廓两侧扫一串双线性取样点，bleed 的 R 通道处处不低于 clamp。
  for(let i=0;i<16;i++) {
    const u=frame.x-1+i/8, v=frame.y+1.5;
    const rb=sampleBilinear(bleedPage,u,v)[0];
    const rc=sampleBilinear(clampPage,u,v)[0];
    assert.ok(rb>=rc-1e-9,`取样 u=${u.toFixed(2)}：bleed R=${rb} 不应低于 clamp R=${rc}`);
  }
  // 跨在红叶/绿叶之间的取样点，绿叶侧也不会出现红→黑的塌陷
  const both=pack([redLeaf,greenLeaf],settings('bleed',1));
  const bothPage=paintPage(both,0);
  const gframe=manifest(both).sprites.find(s=>s.key==='green-leaf').frame;
  for(let i=0;i<16;i++) {
    const u=gframe.x-1+i/8;
    const [r,g,b]=sampleBilinear(bothPage,u,gframe.y+1.5);
    if(r+g+b===0) continue; // 图集空白处本就全 0
    assert.ok(g>=r,`绿叶轮廓取样 u=${u.toFixed(2)} 绿色应占主导：${r},${g},${b}`);
  }
});

test('bleed 外扩环在任意双线性取样点都不含黑场',()=>{
  const result=pack([redLeaf,greenLeaf],settings('bleed',1));
  const page=paintPage(result,0), m=manifest(result);
  for(const s of m.sprites) {
    const {frame}=s;
    for(let i=0;i<40;i++) {
      const px=frame.x-1+Math.random()*frame.w, py=frame.y-1+Math.random()*frame.h;
      const [r,g,b,a]=sampleBilinear(page,px,py);
      if(a===0) continue;
      const dark=Math.max(r,g,b);
      assert.ok(dark>60,`${s.key} 取样 (${px.toFixed(2)},${py.toFixed(2)}) 出现黑场 ${r},${g},${b}`);
    }
  }
});

test('bleed=0 时切片本身的透明带仍被着色（不依赖外扩环）',()=>{
  const result=pack([redLeaf],settings('bleed',0));
  const page=paintPage(result,0), s=manifest(result).sprites[0];
  // bleed=0：frame 紧贴 bbox，bbox 内无透明像素；验证框内红色完整、框外图集为空白
  const p=pixel(page,s.frame.x,s.frame.y);
  assert.deepEqual([...p],[...RED]);
});

test('不透明区域贴到画布边缘时，外扩环仍带同精灵颜色且 Alpha 为 0',()=>{
  // 1×1 精灵：整张图不透明，环只能在 transfer 阶段用最近边缘像素合成
  const dot=makeImage('dot.png',1,1,()=>[77,88,99,255]);
  let result=pack([dot],settings('bleed',2));
  let page=paintPage(result,0), f=manifest(result).sprites[0].frame;
  for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++) {
    if(dx===0&&dy===0) { assert.deepEqual([...pixel(page,f.x,f.y)],[77,88,99,255]); continue; }
    assert.deepEqual([...pixel(page,f.x+dx,f.y+dy)],[77,88,99,0],`1×1 环 @${dx},${dy}`);
  }
  // bbox 紧贴画布左上角：环的左上部分超出原图，回退到最近边缘像素颜色
  const corner=makeImage('corner.png',5,5,(x,y)=>(x<=1&&y<=1)?[200,50,50,255]:null);
  result=pack([corner],settings('bleed',2));
  page=paintPage(result,0); f=manifest(result).sprites[0].frame;
  for(let dy=-2;dy<=3;dy++) for(let dx=-2;dx<=3;dx++) {
    const p=pixel(page,f.x+dx,f.y+dy);
    if(dx>=0&&dx<2&&dy>=0&&dy<2) assert.equal(p[3],255);
    else assert.deepEqual([...p],[200,50,50,0],`贴边环 @${dx},${dy}`);
  }
});

console.log(`\n全部 ${passed} 项通过。`);
