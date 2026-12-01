import { demoAssets } from './core/demo.js';
import { meshPairAssets } from './core/mesh-demo.js';
import { atlasSettings, meshSettings } from './core/settings.js';
import { pack } from './core/pack.js';
import { packMesh } from './core/mesh-pack.js';
import { paintPage } from './core/paint.js';
import { readBatch } from './ui/read-batch.js';
import { assetList } from './ui/list.js';
import { pagePicker } from './ui/page-picker.js';
import { showPreview } from './ui/preview.js';
import { metrics } from './ui/metrics.js';
import { exportManifest,exportPage } from './ui/export.js';
const el=id=>document.getElementById(id);
const modes={rect:{ assets:demoAssets, pack:(assets,settings)=>pack(assets,settings) },
  mesh:{ assets:meshPairAssets, pack:(assets,settings)=>packMesh(assets,settings.size) }};
let mode='rect', assets=modes[mode].assets(), result=null, inputVersion=0;
function status(message) { el('status').textContent=message; }
function meshMode() { return mode==='mesh'; }
function setControls() {
  const mesh=meshMode();
  el('bleed').disabled=mesh;
  el('mesh-only').hidden=!mesh;
  el('bleed-note').hidden=mesh;
}
function render() {
  const page=Number(el('page').value);
  showPreview(el('atlas'),result&&paintPage(result,page));
  metrics(el('metrics'),result,page); el('png').disabled=el('json').disabled=!result;
}
function invalidate(message) { result=null; pagePicker(el('page'),0); render(); status(message); }
function build() {
  try {
    const size=Number(el('size').value);
    result=meshMode()?modes.mesh.pack(assets,meshSettings(size))
      :modes.rect.pack(assets,atlasSettings(size,el('bleed').valueAsNumber));
    pagePicker(el('page'),result.pages); render();
    status(meshMode()
      ?`网格装箱完成：${result.entries.reduce((sum,entry)=>sum+entry.quads.length,0)} 个网格矩形，${result.triangles} 个三角形。`
      :'装箱完成。');
  } catch(error) { invalidate(error.message); }
}
function load(next) { el('files').value=''; assets=next; assetList(el('assets'),assets); build(); }
el('mode').onchange=()=>{
  mode=el('mode').value;
  if(meshMode()) el('size').value='128';
  setControls(); load(modes[mode].assets());
};
el('files').onchange=async()=>{
  const version=++inputVersion, files=[...el('files').files];
  if(!files.length) return;
  try { const next=await readBatch(files); if(inputVersion!==version) return; assets=next; assetList(el('assets'),assets); build(); }
  catch(error) { if(inputVersion===version) status(error.message); }
};
el('demo').onclick=()=>{ inputVersion++; load(modes[mode].assets()); };
el('pack').onclick=build;
for(const id of ['size','bleed']) el(id).oninput=()=>invalidate('装箱设置已更新，请重新生成。');
el('page').oninput=render;
el('png').onclick=async()=>{
  if(!result) return;
  try { await exportPage(result,Number(el('page').value)); }
  catch(error) { status(`导出失败：${error.message}`); }
};
el('json').onclick=()=>{ if(result) exportManifest(result); };
setControls(); assetList(el('assets'),assets); build();
