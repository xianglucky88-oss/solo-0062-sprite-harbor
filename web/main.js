import { demoAssets } from './core/demo.js';
import { atlasSettings } from './core/settings.js';
import { pack } from './core/pack.js';
import { paintPage } from './core/paint.js';
import { readBatch } from './ui/read-batch.js';
import { assetList } from './ui/list.js';
import { pagePicker } from './ui/page-picker.js';
import { showPreview } from './ui/preview.js';
import { metrics } from './ui/metrics.js';
import { exportManifest,exportPage } from './ui/export.js';
const el=id=>document.getElementById(id);
let assets=demoAssets(),result=null,inputVersion=0;
function status(message) { el('status').textContent=message; }
function render() {
  const page=Number(el('page').value);
  showPreview(el('atlas'),result&&paintPage(result,page));
  metrics(el('metrics'),result,page); el('png').disabled=el('json').disabled=!result;
}
function invalidate(message) { result=null; pagePicker(el('page'),0); render(); status(message); }
function build() {
  try {
    result=pack(assets,atlasSettings(Number(el('size').value),el('bleed').valueAsNumber),el('threshold').valueAsNumber);
    pagePicker(el('page'),result.pages); render(); status('装箱完成，定位 JSON 已含碰撞区。');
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
for(const id of ['size','bleed','threshold']) el(id).oninput=()=>invalidate('装箱设置已更新，请重新生成。');
el('page').oninput=render;
el('png').onclick=()=>{ if(result) exportPage(el('atlas'),Number(el('page').value)); };
el('json').onclick=()=>{ if(result) exportManifest(result); };
assetList(el('assets'),assets); build();
