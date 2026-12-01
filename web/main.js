import { demoAssets } from './core/demo.js';
import { atlasSettings } from './core/settings.js';
import { pack } from './core/pack.js';
import { packColor } from './core/color-atlas.js';
import { paintPage } from './core/paint.js';
import { COLOR_LABELS } from './core/color.js';
import { readBatch } from './ui/read-batch.js';
import { readColorImage } from './ui/read-color-image.js';
import { sniffDeclaration } from './ui/png-declaration.js';
import { assetList } from './ui/list.js';
import { pagePicker } from './ui/page-picker.js';
import { showPreview } from './ui/preview.js';
import { metrics } from './ui/metrics.js';
import { exportManifest,exportPage,exportColorPage,exportColorManifest } from './ui/export.js';
const el=id=>document.getElementById(id);
let assets=demoAssets(),result=null,inputVersion=0,sourceFiles=[],demoMode=true;
const colorMode=()=>el('colorMode').checked;
function status(message) { el('status').textContent=message; }
function render() {
  const page=Number(el('page').value);
  const colorSheet=colorMode()?result?.pages[page]:null;
  const image=result?(colorMode()?colorSheet?.image??null:paintPage(result,page)):null;
  showPreview(el('atlas'),image,colorSheet?colorSheet.colorSpace:'srgb');
  metrics(el('metrics'),result,page,colorMode());
  el('png').disabled=el('json').disabled=!result;
  el('legend').textContent=colorSheet?`图集页预览 · ${COLOR_LABELS[colorSheet.colorSpace]}`:'图集页预览';
}
function invalidate(message) { result=null; pagePicker(el('page'),0); render(); status(message); }
function readSettings() {
  const {size,bleed}=atlasSettings(Number(el('size').value),el('bleed').valueAsNumber);
  return {size,bleed};
}
function build() {
  try {
    const settings=readSettings();
    result=colorMode()
      ? packColor(assets,{...settings,pages:Number(el('pageLimit').value),maxP3:Number(el('p3Limit').value)})
      : pack(assets,settings);
    pagePicker(el('page'),colorMode()?result.pages.length:result.pages,
      colorMode()?result.pages.map(sheet=>COLOR_LABELS[sheet.colorSpace]):[]); render();
    status(colorMode()?'色彩保全装箱完成。':'装箱完成。');
  } catch(error) { invalidate(error.message); }
}
async function loadFiles(files,autoSwitch=true) {
  const version=++inputVersion;
  sourceFiles=files; demoMode=false;
  try {
    // A batch that declares Display P3 cannot be delivered through the
    // ordinary canvas atlas without destroying its colours, so picking such a
    // batch opts into colour-preserving mode.  An explicit later toggle is
    // honoured, but ordinary mode then warns about the colour change.
    const declarations=await Promise.all(files.map(sniffDeclaration));
    if(autoSwitch&&declarations.some(entry=>entry.colorSpace==='p3')&&!colorMode()) {
      el('colorMode').checked=true;
      status('检测到 Display P3 素材，已切换到色彩保全模式。');
    }
    const next=colorMode()?await Promise.all(files.map(readColorImage)):await readBatch(files);
    if(inputVersion!==version) return;
    assets=next; assetList(el('assets'),assets); build();
    if(colorMode()||!declarations.some(entry=>entry.colorSpace==='p3')) return;
    if(!/无法/.test(el('status').textContent)) status('警告：普通模式会把 Display P3 素材的颜色转换为 sRGB，无法原色交付。');
  } catch(error) { if(inputVersion===version) status(error.message); }
}
el('files').onchange=()=>{
  const files=[...el('files').files];
  if(files.length) loadFiles(files);
};
el('demo').onclick=()=>{ inputVersion++; el('files').value=''; sourceFiles=[]; demoMode=true; assets=demoAssets(); assetList(el('assets'),assets); build(); };
el('pack').onclick=build;
for(const id of ['size','bleed','pageLimit','p3Limit']) el(id).oninput=build;
el('colorMode').onchange=()=>{ if(demoMode) build(); else if(sourceFiles.length) loadFiles(sourceFiles,false); else invalidate('请选择 PNG。'); };
el('page').oninput=render;
el('png').onclick=()=>{
  if(!result) return;
  const page=Number(el('page').value);
  if(colorMode()) exportColorPage(result.pages[page],page); else exportPage(el('atlas'),page);
};
el('json').onclick=()=>{
  if(!result) return;
  if(colorMode()) exportColorManifest(result); else exportManifest(result);
};
assetList(el('assets'),assets); build();
