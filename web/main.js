import { demoAssets } from './core/demo.js';
import { atlasSettings } from './core/settings.js';
import { pack } from './core/pack.js';
import { paintPage } from './core/paint.js';
import { readAssets } from './ui/read-assets.js';
import { assetList } from './ui/list.js';
import { pagePicker } from './ui/page-picker.js';
import { showPreview } from './ui/preview.js';
import { metrics } from './ui/metrics.js';
import { exportManifest,exportPage } from './ui/export.js';
import { mountWorkbench } from './ui/workbench-ui.js';
import { sdfDemoAssets } from './core/sdf/sdf-demo.js';
const el=id=>document.getElementById(id);
let assets=demoAssets(),result=null,inputVersion=0,selectedFiles=[];
function status(message) { el('status').textContent=message; }
function glyphForm() {
  return { contour:el('contour').valueAsNumber,insideHigh:el('insideHigh').value,ticksPerPixel:el('ticksPerPixel').valueAsNumber };
}
function glyphNameList(target,files) {
  target.replaceChildren(...files.map(file=>{
    const item=document.createElement('li');
    const label=document.createElement('label'); label.style.display='flex'; label.style.alignItems='center'; label.style.gap='.4rem';
    const box=document.createElement('input'); box.type='checkbox'; box.value=file.name;
    label.append(box,document.createTextNode(file.name)); item.append(label); return item;
  }));
}
function markedGlyphNames() {
  return [...el('glyphNames').querySelectorAll('input:checked')].map(box=>box.value);
}
function render() {
  const page=Number(el('page').value);
  showPreview(el('atlas'),result&&paintPage(result,page));
  metrics(el('metrics'),result,page); el('png').disabled=el('json').disabled=!result;
}
function invalidate(message) { result=null; pagePicker(el('page'),0); render(); status(message); }
async function build() {
  try {
    if(selectedFiles.length) assets=await readAssets(selectedFiles,markedGlyphNames(),glyphForm());
    result=pack(assets,atlasSettings(Number(el('size').value),el('bleed').valueAsNumber));
    pagePicker(el('page'),result.pages); render(); status('装箱完成。');
  } catch(error) { invalidate(error.message); }
}
el('files').onchange=async()=>{
  const version=++inputVersion; selectedFiles=[...el('files').files];
  if(!selectedFiles.length) return;
  glyphNameList(el('glyphNames'),selectedFiles);
  try { const next=await readAssets(selectedFiles,markedGlyphNames(),glyphForm()); if(inputVersion!==version) return; assets=next; assetList(el('assets'),assets); build(); }
  catch(error) { if(inputVersion===version) status(error.message); }
};
el('demo').onclick=()=>{ inputVersion++; selectedFiles=[]; el('files').value=''; el('glyphNames').replaceChildren(); assets=demoAssets(); assetList(el('assets'),assets); build(); };
el('sdfDemo').onclick=()=>{ inputVersion++; selectedFiles=[]; el('files').value=''; el('glyphNames').replaceChildren(); assets=sdfDemoAssets(); assetList(el('assets'),assets); el('size').value='128'; el('bleed').value='1'; build(); };
el('pack').onclick=build;
for(const id of ['size','bleed']) el(id).oninput=()=>invalidate('装箱设置已更新，请重新生成。');
el('page').oninput=render;
el('png').onclick=()=>{ if(result) exportPage(el('atlas'),Number(el('page').value)); };
el('json').onclick=()=>{ if(result) exportManifest(result); };
el('wbRun').onclick=()=>mountWorkbench(el('workbench'),{
  atlasFile:el('wbPng').files[0],jsonFile:el('wbJson').files[0],onStatus:status,
});
assetList(el('assets'),assets); build();
