import { demoAssets } from './core/demo.js';
import { atlasSettings } from './core/settings.js';
import { pack } from './core/pack.js';
import { paintPage } from './core/paint.js';
import { validateOldManifest } from './core/old-manifest.js';
import { patch } from './core/patch.js';
import { readBatch } from './ui/read-batch.js';
import { readOldPages } from './ui/read-old-package.js';
import { assetList } from './ui/list.js';
import { pagePicker } from './ui/page-picker.js';
import { showPreview } from './ui/preview.js';
import { metrics } from './ui/metrics.js';
import { exportManifest,exportFullPage,exportIncremental } from './ui/export.js';
const el=id=>document.getElementById(id);
let assets=demoAssets(),result=null,inputVersion=0;
function status(message) { el('status').textContent=message; }
function render() {
  const page=Number(el('page').value);
  showPreview(el('atlas'),result&&paintPage(result,page));
  metrics(el('metrics'),result,page); el('png').disabled=el('json').disabled=el('incremental').disabled=!result;
}
function invalidate(message) { result=null; pagePicker(el('page'),0); render(); status(message); }
function present(next,message) {
  result=next; pagePicker(el('page'),result.pages); render(); status(message);
}
function build() {
  try {
    present(pack(assets,atlasSettings(Number(el('size').value),el('bleed').valueAsNumber)),'装箱完成。');
  } catch(error) { invalidate(error.message); }
}
async function buildPatch() {
  // 先在局部变量里完成全部校验与计算，失败时不触碰现有 result。
  try {
    const manifestFile=el('oldJson').files[0];
    if(!manifestFile) throw new Error('请选择上一版定位 JSON，已拒绝本次更新。');
    if(!el('oldPages').files.length) throw new Error('请选择上一版全部页 PNG，已拒绝本次更新。');
    const old=validateOldManifest(await manifestFile.text());
    const oldPages=await readOldPages(old.pages,[...el('oldPages').files]);
    const next=patch(old,oldPages,assets);
    present(next,`补版完成：${next.pages} 页，其中 ${next.changedPages.length} 张旧页有变化、${next.addedPages.length} 张新增页纳入增量包。`);
  } catch(error) { status(error.message); }
}
el('files').onchange=async()=>{
  const version=++inputVersion, files=[...el('files').files];
  if(!files.length) return;
  try { const next=await readBatch(files); if(inputVersion!==version) return; assets=next; assetList(el('assets'),assets); build(); }
  catch(error) { if(inputVersion===version) status(error.message); }
};
el('demo').onclick=()=>{ inputVersion++; el('files').value=''; assets=demoAssets(); assetList(el('assets'),assets); build(); };
el('pack').onclick=build;
el('patch').onclick=buildPatch;
for(const id of ['size','bleed']) el(id).oninput=()=>invalidate('装箱设置已更新，请重新生成。');
el('page').oninput=render;
el('png').onclick=()=>{ if(result) exportFullPage(result,Number(el('page').value)); };
el('json').onclick=()=>{ if(result) exportManifest(result); };
el('incremental').onclick=()=>{ if(result) exportIncremental(result); };
assetList(el('assets'),assets); build();
