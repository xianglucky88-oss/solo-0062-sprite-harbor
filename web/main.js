import { demoAssets } from './ui/demo.js';
import { atlasSettings,ATLAS_SIZE } from './core/settings.js';
import { pack } from './core/pack.js';
import { readBatch } from './ui/read-batch.js';
import { decodeImage } from './ui/decode.js';
import { assetList } from './ui/list.js';
import { pagePicker } from './ui/page-picker.js';
import { showPreview } from './ui/preview.js';
import { metrics } from './ui/metrics.js';
import { exportManifest,exportPage,encodePagePng } from './ui/export.js';
import { PageCoordinator } from './ui/coordinator.js';
import { liveBytes,MEMORY_LIMIT } from './core/budget.js';

const el=id=>document.getElementById(id);
let assets=[], result=null, inputVersion=0;
const settings=atlasSettings();
const coordinator=new PageCoordinator({ size:ATLAS_SIZE, decode:decodeImage, encodePng:encodePagePng });

function status(message) { el('status').textContent=message; }
function currentPage() { return Number(el('page').value)||0; }

function renderMetrics() {
  const page=currentPage();
  metrics(el('metrics'),result,page);
  el('memory').textContent=`未压缩像素缓冲 ${(liveBytes()/1048576).toFixed(2)} / ${(MEMORY_LIMIT/1048576).toFixed(0)} MiB`;
  el('png').disabled=el('json').disabled=!result;
}

function showPage() {
  if(!result) { showPreview(el('atlas'),null); renderMetrics(); return; }
  const page=currentPage();
  coordinator.requestView(page,{
    onPaint:image=>{ showPreview(el('atlas'),image); renderMetrics(); },
  }).then(reply=>{
    if(!reply.stale) renderMetrics();
  }).catch(error=>status(error.message));
}

function invalidate(message) {
  result=null;
  coordinator.reset(null);
  pagePicker(el('page'),0);
  showPreview(el('atlas'),null);
  renderMetrics();
  status(message);
}

async function build() {
  try {
    result=pack(assets,settings);
    coordinator.reset(result);
    pagePicker(el('page'),result.pages);
    renderMetrics();
    showPage();
    status('装箱完成。');
  } catch(error) { invalidate(error.message); }
}

el('files').onchange=async()=>{
  const version=++inputVersion, files=[...el('files').files];
  if(!files.length) return;
  status('正在导入并逐张裁边…');
  try {
    const next=await readBatch(files);
    if(inputVersion!==version) return;
    assets=next; assetList(el('assets'),assets); await build();
  } catch(error) { if(inputVersion===version) invalidate(error.message); }
};

el('demo').onclick=async()=>{
  const version=++inputVersion;
  el('files').value='';
  status('正在生成示例…');
  try {
    const next=await demoAssets();
    if(inputVersion!==version) return;
    assets=next; assetList(el('assets'),assets); await build();
  } catch(error) { if(inputVersion===version) invalidate(error.message); }
};

el('pack').onclick=build;
el('page').oninput=()=>{ renderMetrics(); showPage(); };
el('png').onclick=()=>{
  if(!result) return;
  const page=currentPage();
  status(`正在准备第 ${page+1} 页下载…`);
  exportPage(coordinator,page).then(()=>status('下载已交付。')).catch(error=>status(error.message));
};
el('json').onclick=()=>{ if(result) exportManifest(result); };

// 首次进入加载演示批次。
(async()=>{
  assets=await demoAssets();
  assetList(el('assets'),assets);
  await build();
})();
