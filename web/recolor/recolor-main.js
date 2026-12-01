import { atlasSettings } from '../core/settings.js';
import { packRecolor } from './core/recolor-pack.js';
import { paintIndexPage } from './core/recolor-paint.js';
import { encodeIndexedPng } from './core/indexed-png-encode.js';
import { loadRecolorAtlas } from './core/recolor-library.js';
import { recolorManifest } from './core/recolor-manifest.js';
import { readRecolorBatch } from './ui/read-recolor-batch.js';
import { renderIndexPage } from './ui/render-index-page.js';
import { renderSprite } from './ui/render-sprite.js';
import { pagePicker } from '../ui/page-picker.js';
import { exportRecolorManifest,exportRecolorPage } from './ui/recolor-export.js';
import { utilization } from '../core/utilization.js';
const el=id=>document.getElementById(id);
let assets=[],result=null,library=null,inputVersion=0;
function status(message) { el('status').textContent=message; }
function metricRows(page) {
  const usage=result&&utilization(result,page);
  return usage?[['当前页素材',usage.items],['含外扩装箱面积',`${(usage.ratio*100).toFixed(1)}%`],['总页数',result.pages],['调色板条目',result.palette.length]]:[];
}
function showMetrics(page) {
  el('metrics').replaceChildren(...metricRows(page).flatMap(([label,value])=>{
    const a=document.createElement('dt'),b=document.createElement('dd'); a.textContent=label;b.textContent=value;return [a,b];
  }));
}
function listAssets() {
  el('assets').replaceChildren(...assets.map(({name,width,height,palette,replaceable})=>{
    const item=document.createElement('li');
    item.textContent=`${name} · ${width} × ${height} · 调色板 ${palette.length} 色 · 可替换索引 ${replaceable.join('、')}`;
    return item;
  }));
}
async function buildLibrary() {
  const manifest=recolorManifest(result);
  const pngs=[];
  for(let page=0;page<result.pages;page++) {
    const image=paintIndexPage(result,page);
    pngs.push(await encodeIndexedPng({width:result.size,height:result.size,indices:image.indices,palette:result.palette}));
  }
  return loadRecolorAtlas(manifest,pngs);
}
function spriteOptions() {
  el('sprite').replaceChildren(...library.keys().map(key=>{
    const option=document.createElement('option'); option.value=key; option.textContent=key; return option;
  }));
}
function render() {
  const page=Number(el('page').value)||0;
  if(!result) {
    el('atlas').getContext('2d').clearRect(0,0,el('atlas').width,el('atlas').height);
    showMetrics(page); return;
  }
  renderIndexPage(el('atlas'),paintIndexPage(result,page),result.palette);
  showMetrics(page);
  el('png').disabled=el('json').disabled=false;
}
function invalidate(message) {
  result=null; library=null; pagePicker(el('page'),0); spriteOptionsClear();
  el('png').disabled=el('json').disabled=el('apply').disabled=el('reset').disabled=true;
  render(); status(message);
}
function spriteOptionsClear() { el('sprite').replaceChildren(); }
async function build() {
  try {
    const settings=atlasSettings(Number(el('size').value),el('bleed').valueAsNumber);
    result=packRecolor(assets,settings);
    pagePicker(el('page'),result.pages);
    library=await buildLibrary();
    spriteOptions();
    el('apply').disabled=el('reset').disabled=false;
    render();
    status(`换装图集生成完成，离线库已用导出字节自检通过：${result.palette.length} 个调色板条目。`);
  } catch(error) { invalidate(error.message); }
}
el('files').onchange=async()=>{
  const version=++inputVersion, files=[...el('files').files];
  if(!files.length) return;
  try {
    const next=await readRecolorBatch(files,el('rules').value);
    if(inputVersion!==version) return;
    assets=next; listAssets(); build();
  } catch(error) { if(inputVersion===version) status(error.message); }
};
el('pack').onclick=build;
for(const id of ['size','bleed']) el(id).oninput=()=>invalidate('装箱设置已更新，请重新生成。');
el('page').oninput=render;
el('png').onclick=()=>{ if(result) exportRecolorPage(result,Number(el('page').value)||0); };
el('json').onclick=()=>{ if(result) exportRecolorManifest(result); };
el('apply').onclick=()=>{
  if(!library) return;
  const value=el('rgb').value, rgb=[1,3,5].map(start=>parseInt(value.slice(start,start+2),16));
  renderSprite(el('probe'),library.recolor(el('sprite').value,rgb));
  status(`已在离线库中替换 ${el('sprite').value} 的可替换索引 RGB，透明通道保持不变，已读页继续复用。`);
};
el('reset').onclick=()=>{
  if(!library) return;
  renderSprite(el('probe'),library.restore(el('sprite').value));
  status(`${el('sprite').value} 已恢复默认 RGB。`);
};
listAssets();
