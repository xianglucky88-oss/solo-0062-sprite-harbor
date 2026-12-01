import { demoAssets } from './core/demo.js';
import { atlasSettings } from './core/settings.js';
import { pack } from './core/pack.js';
import { paintPage } from './core/paint.js';
import { readBatch } from './ui/read-batch.js';
import { assetList } from './ui/list.js';
import { pagePicker } from './ui/page-picker.js';
import { showPreview } from './ui/preview.js';
import { metrics } from './ui/metrics.js';
import { exportManifest, exportPage, exportReceipt, exportDelivery } from './ui/export.js';
import { initReceiver } from './ui/receiver.js';
const el=id=>document.getElementById(id);
let assets=demoAssets(),result=null,inputVersion=0;
let mode='send';
function status(message) { el('status').textContent=message; }
function render() {
  if(mode!=='send') return;
  const page=Number(el('page').value);
  showPreview(el('atlas'),result&&paintPage(result,page));
  metrics(el('metrics'),result,page); el('png').disabled=el('json').disabled=el('receipt').disabled=el('deliver').disabled=!result;
}
function invalidate(message) { result=null; pagePicker(el('page'),0); render(); status(message); }
function build() {
  try {
    result=pack(assets,atlasSettings(Number(el('size').value),el('bleed').valueAsNumber));
    pagePicker(el('page'),result.pages); render(); status('装箱完成。');
  } catch(error) { invalidate(error.message); }
}
function setMode(next) {
  mode=next;
  const receiving=next==='receive';
  el('tab-send').setAttribute('aria-selected',String(!receiving));
  el('tab-receive').setAttribute('aria-selected',String(receiving));
  receiver[receiving?'show':'hide']();
  el('status').textContent=receiving?'在收图核验里选择收到的页、定位 JSON 和收图凭据。':'装箱工作台已就绪。';
  if(!receiving) render();
}
const receiver=initReceiver(document);
el('files').onchange=async()=>{
  const version=++inputVersion, files=[...el('files').files];
  if(!files.length) return;
  try { const next=await readBatch(files); if(inputVersion!==version) return; assets=next; assetList(el('assets'),assets); build(); }
  catch(error) { if(inputVersion===version) status(error.message); }
};
el('demo').onclick=()=>{ inputVersion++; el('files').value=''; assets=demoAssets(); assetList(el('assets'),assets); build(); };
el('pack').onclick=build;
for(const id of ['size','bleed']) el(id).oninput=()=>invalidate('装箱设置已更新，请重新生成。');
el('page').oninput=render;
el('png').onclick=()=>{ if(result) exportPage(result,Number(el('page').value)); };
el('json').onclick=()=>{ if(result) exportManifest(result); };
el('receipt').onclick=async()=>{ if(!result) return; try { await exportReceipt(result); status('收图凭据已下载。'); } catch(error) { status(`生成凭据失败：${error.message}`); } };
el('deliver').onclick=async()=>{ if(!result) return; try { await exportDelivery(result); status('交付文件（页、定位 JSON、收图凭据）已下载。'); } catch(error) { status(`打包交付失败：${error.message}`); } };
el('tab-send').onclick=()=>setMode('send');
el('tab-receive').onclick=()=>setMode('receive');
assetList(el('assets'),assets); build();
