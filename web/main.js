import { demoAssets } from './core/demo.js';
import { demoTwinSigns } from './core/demo-signage.js';
import { atlasSettings } from './core/settings.js';
import { pack } from './core/pack.js';
import { paintPage } from './core/paint.js';
import { readBatch } from './ui/read-batch.js';
import { assetList } from './ui/list.js';
import { pagePicker } from './ui/page-picker.js';
import { showPreview } from './ui/preview.js';
import { metrics } from './ui/metrics.js';
import { exportManifest, exportPage } from './ui/export.js';
import { readSignageBatch } from './ui/read-signage.js';
import { buildSignage, renderSignage, normalPagePng, OrderBudgetError } from './core/signage.js';
import { exportColorPage, exportNormalPage, exportSignageManifest } from './ui/export-signage.js';
import { lightGizmo, showRender } from './ui/light-preview.js';

const el = id => document.getElementById(id);
let mode = 'sprite';
let assets = demoAssets(), result = null;
let signs = demoTwinSigns(), signage = null;
let inputVersion = 0;

function status(message) { el('status').textContent = message; }

function currentLight() {
  return { x: Number(el('light-x').value), y: Number(el('light-y').value), z: Number(el('light-z').value) };
}

function signList(target, list) {
  target.replaceChildren(...list.map(({ name, color }) => {
    const item = document.createElement('li');
    item.textContent = `${name} · ${color.width} × ${color.height}`;
    return item;
  }));
}

function setMode(next) {
  mode = next;
  el('mode-sprite').setAttribute('aria-pressed', String(mode === 'sprite'));
  el('mode-signage').setAttribute('aria-pressed', String(mode === 'signage'));
  el('sprites-panel').hidden = mode !== 'sprite';
  el('signage-panel').hidden = mode !== 'signage';
  el('light-panel').hidden = mode !== 'signage';
  el('normal-page').hidden = mode !== 'signage';
  if (mode === 'sprite') result = null; else signage = null;
  pagePicker(el('page'), 0);
  build();
}

function render() {
  if (mode === 'sprite') return renderSprite();
  return renderSignagePreview();
}

function renderSprite() {
  const page = Number(el('page').value);
  showPreview(el('atlas'), result && paintPage(result, page));
  metrics(el('metrics'), result, page);
  el('png').disabled = el('json').disabled = !result;
}

let previewKey = null;

function renderSignagePreview() {
  el('png').disabled = el('json').disabled = !signage;
  el('normal-page').disabled = !signage;
  el('page').disabled = !signage || signage.signs.length < 2;
  if (!signage) { showPreview(el('atlas'), null); metrics(el('metrics'), null, 0); return; }
  const key = previewKey ?? signage.signs[0].key;
  previewKey = key;
  const sign = signage.signs.find(item => item.key === key);
  const mirror = el('mirror').checked;
  let image = null;
  try {
    image = renderSignage(signage, key, { mirror, light: currentLight() });
    lightGizmo(el('light-gizmo'), currentLight());
  } catch (error) { status(error.message); }
  showRender(el('atlas'), image);
  const normalSize = signage.normal.width;
  const rows = [
    ['招牌', key],
    ['原画布', `${sign.source.w} × ${sign.source.h}`],
    ['法线页', `${normalSize} × ${normalSize}（单页）`],
    ['颜色页', String(signage.color.pages.length)],
    ['定位条数', String(sign.normals.length)],
    ['镜像', mirror ? '开' : '关'],
  ];
  el('metrics').replaceChildren(...rows.flatMap(([label, value]) => {
    const a = document.createElement('dt'), b = document.createElement('dd');
    a.textContent = label; b.textContent = value; return [a, b];
  }));
}

function invalidate(message) {
  if (mode === 'sprite') { result = null; pagePicker(el('page'), 0); } else signage = null;
  render();
  status(message);
}

function build() {
  try {
    const settings = atlasSettings(Number(el('size').value), el('bleed').valueAsNumber);
    if (mode === 'sprite') {
      result = pack(assets, settings);
      pagePicker(el('page'), result.pages);
      render();
      status('装箱完成。');
    } else {
      signage = buildSignage(signs, { normalSize: 128, atlas: settings });
      previewKey = signage.signs[0]?.key ?? null;
      pagePicker(el('page'), signage.signs.length, index => signage.signs[index].key);
      render();
      status('招牌成品已生成，法线页单页 128×128。');
    }
  } catch (error) {
    if (error instanceof OrderBudgetError || /单页法线预算/.test(error.message)) {
      signage = null; render();
      status(`单页法线预算内无法交付：${error.message.replace(/^单页法线预算内无法交付：/, '')}`);
    } else invalidate(error.message);
  }
}

el('mode-sprite').onclick = () => setMode('sprite');
el('mode-signage').onclick = () => setMode('signage');

el('files').onchange = async () => {
  const version = ++inputVersion, files = [...el('files').files];
  if (!files.length) return;
  try {
    const next = await readBatch(files);
    if (inputVersion !== version) return;
    assets = next; assetList(el('assets'), assets); build();
  } catch (error) { if (inputVersion === version) status(error.message); }
};
el('demo').onclick = () => { inputVersion++; el('files').value = ''; assets = demoAssets(); assetList(el('assets'), assets); build(); };

async function importSignage() {
  const version = ++inputVersion;
  try {
    const next = await readSignageBatch({
      colors: el('sign-colors').files,
      normals: el('sign-normals').files,
      green: el('sign-green').value,
      overrides: el('sign-overrides').value,
    });
    if (inputVersion !== version) return;
    signs = next; signList(el('signs'), signs); build();
  } catch (error) { if (inputVersion === version) { status(error.message); } }
}
el('sign-colors').onchange = importSignage;
el('sign-normals').onchange = importSignage;
el('sign-green').onchange = () => { if (signs.length) build(); };
el('sign-overrides').onchange = () => { if (signs.length) build(); };
el('sign-demo').onclick = () => { inputVersion++; signs = demoTwinSigns(); signList(el('signs'), signs); build(); };

el('pack').onclick = build;
for (const id of ['size', 'bleed']) el(id).oninput = () => invalidate('装箱设置已更新，请重新生成。');
for (const id of ['light-x', 'light-y', 'light-z', 'mirror']) el(id).oninput = () => { if (mode === 'signage' && signage) render(); };
el('page').oninput = () => { if (mode === 'sprite' && result) renderSprite(); else if (mode === 'signage' && signage) { previewKey = signage.signs[Number(el('page').value)]?.key; render(); } };

el('png').onclick = () => {
  if (mode === 'sprite' && result) exportPage(el('atlas'), Number(el('page').value));
  else if (mode === 'signage' && signage) exportColorPage(signage, Number(el('page').value));
};
el('json').onclick = () => {
  if (mode === 'sprite' && result) exportManifest(result);
  else if (mode === 'signage' && signage) exportSignageManifest(signage);
};
el('normal-page').onclick = () => {
  if (mode === 'signage' && signage) exportNormalPage(signage);
};

assetList(el('assets'), assets);
signList(el('signs'), signs);
setMode('sprite');
