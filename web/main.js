import { demoAssets } from './core/demo.js';
import { atlasSettings, mipSettings } from './core/settings.js';
import { pack } from './core/pack.js';
import { packMip } from './core/mip-pack.js';
import { paintPage } from './core/paint.js';
import { paintMipPage } from './core/mip-paint.js';
import { readBatch } from './ui/read-batch.js';
import { assetList } from './ui/list.js';
import { pagePicker } from './ui/page-picker.js';
import { minLevelPicker, levelPicker } from './ui/mip-picker.js';
import { showPreview } from './ui/preview.js';
import { metrics } from './ui/metrics.js';
import { exportManifest, exportMipManifest, exportPage, exportMipPage } from './ui/export.js';
const el=id=>document.getElementById(id);
let assets=demoAssets(),result=null,inputVersion=0;
const mipOn=()=>el('mip').checked;
const currentLevel=()=>mipOn()?Number(el('level').value)||0:0;
const currentPage=()=>Number(el('page').value)||0;
function status(message) { el('status').textContent=message; }
function render() {
  const page=currentPage(),level=currentLevel();
  const image=result&&(result.mode==='mip'?paintMipPage(result,level,page):paintPage(result,page));
  showPreview(el('atlas'),image);
  metrics(el('metrics'),result,page,level); el('png').disabled=el('json').disabled=!result;
  el('json').textContent=result&&result.mode==='mip'?'下载本级本页 JSON':'下载全部定位 JSON';
}
function invalidate(message) { result=null; pagePicker(el('page'),0); render(); status(message); }
function build() {
  try {
    result=mipOn()
      ?packMip(assets,mipSettings(Number(el('size').value),Number(el('min-level').value)))
      :pack(assets,atlasSettings(Number(el('size').value),el('bleed').valueAsNumber));
    if(result.mode==='mip') levelPicker(el('level'),result.levels);
    pagePicker(el('page'),result.pages); render(); status('装箱完成。');
  } catch(error) { invalidate(error.message); }
}
el('files').onchange=async()=>{
  const version=++inputVersion, files=[...el('files').files];
  if(!files.length) return;
  try { const next=await readBatch(files); if(inputVersion!==version) return; assets=next; assetList(el('assets'),assets); build(); }
  catch(error) { if(inputVersion===version) status(error.message); }
};
el('demo').onclick=()=>{ inputVersion++; el('files').value=''; assets=demoAssets(); assetList(el('assets'),assets); build(); };
el('pack').onclick=build;
el('mip').onchange=()=>{
  document.body.classList.toggle('mip',mipOn()); el('bleed').disabled=mipOn();
  invalidate(mipOn()?'已开启多级缩小：零外扩，按最小级交付各级页。':'装箱设置已更新，请重新生成。');
};
el('size').oninput=()=>{ minLevelPicker(el('min-level'),Number(el('size').value)); invalidate('装箱设置已更新，请重新生成。'); };
for(const id of ['bleed','min-level']) el(id).oninput=()=>invalidate('装箱设置已更新，请重新生成。');
el('page').oninput=render;
el('level').oninput=render;
el('png').onclick=()=>{ if(!result) return; if(result.mode==='mip') exportMipPage(el('atlas'),currentLevel(),currentPage()); else exportPage(el('atlas'),currentPage()); };
el('json').onclick=()=>{ if(!result) return; if(result.mode==='mip') exportMipManifest(result,currentLevel(),currentPage()); else exportManifest(result); };
minLevelPicker(el('min-level'),Number(el('size').value));
assetList(el('assets'),assets); build();
