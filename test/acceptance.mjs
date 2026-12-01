import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { maskSettings } from '../web/core/mask-settings.js';
import { packMasks } from '../web/core/mask-pack.js';
import { paintMaskPage } from '../web/core/mask-paint.js';
import { maskManifest } from '../web/core/mask-manifest.js';
import { maskEntry, restoreMask } from '../web/core/mask-restore.js';
import { encodePng, decodePng } from './png-codec.mjs';

const outDir=join(dirname(fileURLToPath(import.meta.url)),'out');
mkdirSync(outDir,{recursive:true});

let failures=0;
function check(condition,label) {
  if(condition) console.log(`  通过 - ${label}`);
  else { failures++; console.error(`  失败 - ${label}`); }
}

// ---- 验收素材：有效宽高按素材编号为 80×80、88×72、72×92、38×38，四周留白强度为零。
// 灰度稿 R=G=B、Alpha 恒 255；透明度稿 Alpha 存强度、灰度放干扰值——同一稿两种读数在关键位置故意不同。
// 四张边缘强度基数分别为 40、90、140、190，互不相同。
const BASE=[0,40,90,140,190];
function makeAsset(number,mode,effectiveW,effectiveH,margin) {
  const {left,top,right,bottom}=margin;
  const width=effectiveW+left+right, height=effectiveH+top+bottom;
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const ex=x-left, ey=y-top, inside=ex>=0&&ey>=0&&ex<effectiveW&&ey<effectiveH;
    const value=inside?(BASE[number]+2*ex+3*ey)%256:0, index=(y*width+x)*4;
    if(mode==='gray') data.set([value,value,value,255],index);
    else { const decoy=inside?255-value:255; data.set([decoy,decoy,decoy,value],index); }
  }
  return {name:`asset-${number}.png`,width,height,data,mode};
}
const asset1=makeAsset(1,'gray',80,80,{left:5,top:7,right:3,bottom:4});
const asset2=makeAsset(2,'alpha',88,72,{left:6,top:4,right:5,bottom:8});
const asset3=makeAsset(3,'gray',72,92,{left:4,top:6,right:5,bottom:3});
const asset4=makeAsset(4,'alpha',38,38,{left:3,top:5,right:4,bottom:6});

// ---- 以下两个函数按需求规则独立重算期望值，不经过被测实现。
function expectedIntensity(asset) {
  const offset=asset.mode==='gray'?0:3, out=new Uint8Array(asset.width*asset.height);
  for(let index=0;index<out.length;index++) out[index]=asset.data[index*4+offset];
  return out;
}
function expectedBounds(asset) {
  const intensity=expectedIntensity(asset);
  let left=asset.width,top=asset.height,right=-1,bottom=-1;
  for(let y=0;y<asset.height;y++) for(let x=0;x<asset.width;x++) {
    if(intensity[y*asset.width+x]===0) continue;
    left=Math.min(x,left); right=Math.max(x,right); top=Math.min(y,top); bottom=Math.max(y,bottom);
  }
  return {x:left,y:top,w:right-left+1,h:bottom-top+1};
}
function slotOf(mask,bleed) {
  return {x:mask.frame.x-bleed,y:mask.frame.y-bleed,w:mask.frame.w+2*bleed,h:mask.frame.h+2*bleed};
}
function expectedPage(manifest,assetsByKey) {
  const {size,bleed}=manifest, data=new Uint8ClampedArray(size*size*4);
  for(let index=3;index<data.length;index+=4) data[index]=255;
  for(const mask of manifest.masks) {
    if(mask.empty) continue;
    const asset=assetsByKey.get(mask.key), intensity=expectedIntensity(asset);
    const at={r:0,g:1,b:2}[mask.channel], slot=slotOf(mask,bleed);
    for(let y=slot.y;y<slot.y+slot.h;y++) for(let x=slot.x;x<slot.x+slot.w;x++) {
      const cx=Math.max(0,Math.min(mask.frame.w-1,x-mask.frame.x));
      const cy=Math.max(0,Math.min(mask.frame.h-1,y-mask.frame.y));
      data[(y*size+x)*4+at]=intensity[(mask.trim.y+cy)*asset.width+mask.trim.x+cx];
    }
  }
  return data;
}
function equalBytes(a,b) {
  if(a.length!==b.length) return false;
  for(let index=0;index<a.length;index++) if(a[index]!==b[index]) return false;
  return true;
}
function overlap(a,b) {
  return a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
}

console.log('场景一：128×128 页、每边外扩 2 像素、至多 1 页，按第三、第四、第一、第二张顺序导入');
const settings=maskSettings(128,2,1);
const assets=[asset3,asset4,asset1,asset2];
const byKey=new Map(assets.map(asset=>[asset.name.replace(/\.png$/,''),asset]));
const result=packMasks(assets,settings);
check(result.pages===1,'四张遮罩装入 1 页');
check(result.entries.length===4,'四张素材全部入包，无缺图');

const page=paintMaskPage(result,0);
writeFileSync(join(outDir,'masks-01.png'),encodePng(page));
writeFileSync(join(outDir,'masks.json'),JSON.stringify(maskManifest(result),null,2));

// 运行时：只凭交付的 PNG 与定位 JSON 读回。
const manifest=JSON.parse(readFileSync(join(outDir,'masks.json'),'utf8'));
const decoded=decodePng(readFileSync(join(outDir,'masks-01.png')));

check(decoded.width===128&&decoded.height===128,'实际 PNG 为 128×128');
check(manifest.pages.length===1&&manifest.pages[0]==='masks-01.png','定位 JSON 只列一页 masks-01.png');
check(manifest.size===128&&manifest.bleed===2,'定位 JSON 记录页边长 128、外扩 2');
check(manifest.masks.every(mask=>mask.page===0),'四张素材都在同一张实际 PNG 上');
check(new Set(manifest.masks.map(mask=>mask.key)).size===4&&manifest.masks.every(mask=>byKey.has(mask.key)),'可按素材名找到全部四张的页、框和通道');
check(manifest.masks.every(mask=>['r','g','b'].includes(mask.channel)),'每张都落在红、绿、蓝之一');
let opaque=true;
for(let index=3;index<decoded.data.length;index+=4) if(decoded.data[index]!==255) opaque=false;
check(opaque,'成品 PNG 不透明（Alpha 全为 255）');

for(const mask of manifest.masks) {
  const asset=byKey.get(mask.key), bounds=expectedBounds(asset);
  check(mask.frame.w===bounds.w&&mask.frame.h===bounds.h&&mask.trim.x===bounds.x&&mask.trim.y===bounds.y,
    `${mask.key} 框住有效区域 ${bounds.w}×${bounds.h}，裁切点 (${bounds.x}, ${bounds.y})`);
  check(mask.source.w===asset.width&&mask.source.h===asset.height,`${mask.key} 记录原画布 ${asset.width}×${asset.height}`);
}

const slots=manifest.masks.map(mask=>({mask,slot:slotOf(mask,manifest.bleed)}));
let clash=false;
for(let a=0;a<slots.length;a++) for(let b=a+1;b<slots.length;b++)
  if(slots[a].mask.channel===slots[b].mask.channel&&overlap(slots[a].slot,slots[b].slot)) clash=true;
check(!clash,'同一通道内含外扩的区域互不重叠');
check(slots.every(({slot})=>slot.x>=0&&slot.y>=0&&slot.x+slot.w<=128&&slot.y+slot.h<=128),'含外扩的区域都在页内');
const cross=slots.filter(({mask})=>mask.key==='asset-1'||mask.key==='asset-3');
check(cross[0].mask.channel!==cross[1].mask.channel&&overlap(cross[0].slot,cross[1].slot),
  '第一、第三张在不同通道共用同一片页内空间');

check(equalBytes(decoded.data,expectedPage(manifest,byKey)),
  '整页逐像素符合预期：外扩各取自己的边、相邻位置互不串扰、未分配通道为零');

for(const asset of assets) {
  const key=asset.name.replace(/\.png$/,'');
  const restored=restoreMask(decoded,maskEntry(manifest,key));
  check(equalBytes(restored,expectedIntensity(asset)),`${key} 从 PNG 独立读回，强度与原稿一致`);
  const intensity=expectedIntensity(asset), bounds=expectedBounds(asset);
  let marginZero=true;
  for(let y=0;y<asset.height;y++) for(let x=0;x<asset.width;x++) {
    const inside=x>=bounds.x&&x<bounds.x+bounds.w&&y>=bounds.y&&y<bounds.y+bounds.h;
    if(!inside&&restored[y*asset.width+x]!==0) marginZero=false;
    if(!inside&&intensity[y*asset.width+x]!==0) marginZero=false;
  }
  check(marginZero,`${key} 放回原画布后裁去的边仍为零`);
}

const third=slots.find(({mask})=>mask.key==='asset-3'), fourth=slots.find(({mask})=>mask.key==='asset-4');
check(third.mask.channel===fourth.mask.channel&&third.slot.x+third.slot.w===fourth.slot.x,
  '第三、第四张在同一通道左右相邻');
const at={r:0,g:1,b:2}[third.mask.channel];
let adjacentDiffer=true;
for(let y=Math.max(third.slot.y,fourth.slot.y);y<Math.min(third.slot.y+third.slot.h,fourth.slot.y+fourth.slot.h);y++) {
  const leftValue=decoded.data[(y*128+third.slot.x+third.slot.w-1)*4+at];
  const rightValue=decoded.data[(y*128+fourth.slot.x)*4+at];
  if(leftValue===rightValue) adjacentDiffer=false;
}
check(adjacentDiffer,'相邻处第三张右缘与第四张左缘强度处处不同，各取各的边');

console.log('场景二：只把第四张有效区域扩大到 50×50，页限与外扩照旧');
const asset4b=makeAsset(4,'alpha',50,50,{left:3,top:5,right:4,bottom:6});
let error=null;
try { packMasks([asset3,asset4b,asset1,asset2],settings); }
catch(caught) { error=caught; }
check(!!error&&/页数不足/.test(error.message),'报页数不足，不交超限或缺图的包');
check(!!error&&/需要 2 页/.test(error.message)&&/上限 1 页/.test(error.message),'指出需要 2 页而上限为 1 页');
const relaxed=packMasks([asset3,asset4b,asset1,asset2],maskSettings(128,2,2));
check(relaxed.pages===2&&relaxed.entries.length===4,'上限放宽到 2 页后整批交付');

if(failures) { console.error(`\n${failures} 项未通过。`); process.exit(1); }
console.log(`\n全部验收通过。交付物已写入 ${outDir}（masks-01.png 与 masks.json）。`);
