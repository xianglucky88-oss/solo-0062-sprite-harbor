import { maskDemoAssets } from './core/mask-demo.js';
import { maskSettings } from './core/mask-settings.js';
import { packMasks } from './core/mask-pack.js';
import { paintMaskPage } from './core/mask-paint.js';
import { readBatch } from './ui/read-batch.js';
import { maskList } from './ui/mask-list.js';
import { pagePicker } from './ui/page-picker.js';
import { showMaskPreview } from './ui/mask-preview.js';
import { maskMetrics } from './ui/mask-metrics.js';
import { exportMaskManifest,exportMaskPage } from './ui/mask-export.js';
const el=id=>document.getElementById(id);
let assets=maskDemoAssets(),result=null,inputVersion=0;
function status(message) { el('status').textContent=message; }
function render() {
  const page=Number(el('page').value);
  showMaskPreview(el('atlas'),result&&paintMaskPage(result,page),el('view').value);
  maskMetrics(el('metrics'),result,page); el('png').disabled=el('json').disabled=!result;
}
function invalidate(message) { result=null; pagePicker(el('page'),0); render(); status(message); }
function build() {
  try {
    result=packMasks(assets,maskSettings(Number(el('size').value),el('bleed').valueAsNumber,el('maxPages').valueAsNumber));
    pagePicker(el('page'),result.pages); render(); status(`合包完成，共 ${result.pages} 页。`);
  } catch(error) { invalidate(error.message); }
}
el('files').onchange=async()=>{
  const version=++inputVersion, files=[...el('files').files];
  if(!files.length) return;
  try {
    const next=await readBatch(files); if(inputVersion!==version) return;
    assets=next.map(asset=>({...asset,mode:'gray'})); maskList(el('assets'),assets,onMode); build();
  } catch(error) { if(inputVersion===version) status(error.message); }
};
function onMode(asset,mode) { asset.mode=mode; invalidate('强度来源已更新，请重新生成。'); }
el('demo').onclick=()=>{ inputVersion++; el('files').value=''; assets=maskDemoAssets(); maskList(el('assets'),assets,onMode); build(); };
el('pack').onclick=build;
for(const id of ['size','bleed','maxPages']) el(id).oninput=()=>invalidate('合包设置已更新，请重新生成。');
el('page').oninput=render;
el('view').oninput=render;
el('png').onclick=()=>{ if(result) exportMaskPage(result,Number(el('page').value)); };
el('json').onclick=()=>{ if(result) exportMaskManifest(result); };
maskList(el('assets'),assets,onMode); build();
