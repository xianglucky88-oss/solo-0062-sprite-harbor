import { demoAssets } from './core/demo.js';
import { atlasSettings } from './core/settings.js';
import { pack } from './core/pack.js';
import { packCompressed } from './core/pack-compressed.js';
import { paintPage } from './core/paint.js';
import { readBatch } from './ui/read-batch.js';
import { assetList } from './ui/list.js';
import { pagePicker } from './ui/page-picker.js';
import { showPreview } from './ui/preview.js';
import { metrics } from './ui/metrics.js';
import { exportManifest, exportPage } from './ui/export.js';
import { ddsPicker } from './ui/dds-picker.js';
import { ddsMetrics } from './ui/dds-metrics.js';
import { showCompressedPreview } from './ui/preview-dds.js';
import { exportDdsManifest, exportDdsPage } from './ui/export-dds.js';
const el = id => document.getElementById(id);
let assets = demoAssets(), result = null, compressed = null, inputVersion = 0;
function status(message) { el('status').textContent = message; }
function render() {
  const page = Number(el('page').value);
  showPreview(el('atlas'), result && paintPage(result, page));
  metrics(el('metrics'), result, page); el('png').disabled = el('json').disabled = !result;

  const ddsPage = Number(el('dds-page').value);
  showCompressedPreview(el('dds-atlas'), compressed && compressed.pages[ddsPage]);
  ddsMetrics(el('dds-metrics'), compressed, ddsPage);
  el('dds').disabled = el('dds-json').disabled = !compressed;
}
function invalidate(message) {
  result = compressed = null;
  pagePicker(el('page'), 0); ddsPicker(el('dds-page'), 0);
  render(); status(message);
}
function build() {
  let settings;
  try { settings = atlasSettings(Number(el('size').value), el('bleed').valueAsNumber); }
  catch (error) { invalidate(error.message); return; }
  try {
    result = pack(assets, settings);
    pagePicker(el('page'), result.pages); render();
  } catch (error) {
    result = compressed = null;
    pagePicker(el('page'), 0); ddsPicker(el('dds-page'), 0);
    render(); status(error.message); return;
  }
  try {
    compressed = packCompressed(assets, settings);
    ddsPicker(el('dds-page'), compressed.pages.length); render();
    status(`装箱完成，已生成 ${compressed.pages.length} 页 DXT1。`);
  } catch (error) {
    compressed = null; ddsPicker(el('dds-page'), 0); render();
    status(`PNG 图集已生成；DXT1 未交付：${error.message}`);
  }
}
el('files').onchange = async () => {
  const version = ++inputVersion, files = [...el('files').files];
  if (!files.length) return;
  try { const next = await readBatch(files); if (inputVersion !== version) return; assets = next; assetList(el('assets'), assets); build(); }
  catch (error) { if (inputVersion === version) status(error.message); }
};
el('demo').onclick = () => { inputVersion++; el('files').value = ''; assets = demoAssets(); assetList(el('assets'), assets); build(); };
el('pack').onclick = build;
for (const id of ['size', 'bleed']) el(id).oninput = () => invalidate('装箱设置已更新，请重新生成。');
el('page').oninput = render;
el('dds-page').oninput = render;
el('png').onclick = () => { if (result) exportPage(el('atlas'), Number(el('page').value)); };
el('json').onclick = () => { if (result) exportManifest(result); };
el('dds').onclick = () => { if (compressed) exportDdsPage(compressed, Number(el('dds-page').value)); };
el('dds-json').onclick = () => { if (compressed) exportDdsManifest(compressed); };
assetList(el('assets'), assets); build();
