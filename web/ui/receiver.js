// Receiver workbench: read the delivered files locally, verify them against the
// sender's receipt, and preview verified sprites on their original canvas.
// No network, no sender state: only the files the receiver was given.
import { verifyHandover, STATUS, renderSpriteOnSource } from '../core/verify.js';
import { showPreview } from './preview.js';

const STATUS_LABEL = {
  verified: '已核验',
  rejected: '已拒绝',
  review: '待复核',
};

const PAGE_LABEL = {
  ok: '正常',
  missing: '缺失',
  undecodable: '无法解码',
  size: '尺寸不符',
};

export function initReceiver(document) {
  const el = (id) => document.getElementById(id);
  const state = { result: null, selectedKey: null };

  async function collect() {
    const deliveries = [];
    for (const file of el('recv-pages').files) {
      deliveries.push({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    }
    const manifestObj = el('recv-manifest').files[0] ? await readJson(el('recv-manifest').files[0]) : null;
    const receipt = el('recv-receipt').files[0] ? await readJson(el('recv-receipt').files[0]) : null;
    return { deliveries, manifestObj, receipt };
  }

  async function run() {
    setStatus(el, '正在解码并核验…');
    try {
      const input = await collect();
      state.result = await verifyHandover(input);
      state.selectedKey = null;
      render(el, state, (key) => { state.selectedKey = key; renderPreview(el, state); });
      const count = state.result.sprites.length;
      const bad = state.result.sprites.filter((sprite) => sprite.status !== STATUS.VERIFIED).length;
      setStatus(el, state.result.hasReceipt
        ? `核验完成：${count} 个精灵，${bad} 个未通过；${state.result.overall === 'verified' ? '整批通过。' : '存在差异，见下方明细。'}`
        : '未提供收图凭据：已打开交付文件供预览，但无法核验。');
      document.getElementById('receiver').hidden = false;
    } catch (error) {
      setStatus(el, `核验失败：${error.message}`);
    }
  }

  el('recv-run').onclick = run;
  return {
    show() { document.getElementById('receiver').hidden = false; },
    hide() { document.getElementById('receiver').hidden = true; },
  };
}

async function readJson(file) {
  const text = await file.text();
  try { return JSON.parse(text); } catch { throw new Error(`${file.name} 不是有效的 JSON。`); }
}

function render(el, state, onSelect) {
  const result = state.result;
  renderSummary(el, result);
  renderPages(el, result);
  renderSprites(el, result, state, onSelect);
  renderPreview(el, state);
}

function renderSummary(el, result) {
  const box = el('recv-summary');
  const notes = [];
  if (!result.hasReceipt) notes.push(['unverified', '没有收图凭据，仅可打开与预览。']);
  else if (!result.receiptCheck.ok) notes.push(['bad', result.receiptCheck.reason]);
  else if (!result.manifest) notes.push(['warn', '凭据有效，但缺少定位 JSON，无法核对页归属与帧位置。']);
  else if (result.headerIssues.some((issue) => /摘要/.test(issue))) notes.push(['bad', '凭据有效，但定位 JSON 与凭据记录的清单摘要不符。']);
  else notes.push(['good', '凭据有效，定位 JSON 与凭据记录的清单摘要一致。']);
  for (const issue of result.headerIssues ?? []) notes.push(['bad', issue]);
  for (const dup of result.duplicates ?? []) notes.push(['bad', dup.reason]);
  if (result.unexpected?.length) notes.push(['warn', `未在凭据中的多余文件：${result.unexpected.join('、')}。`]);

  box.replaceChildren(...notes.map(([kind, text]) => {
    const line = document.createElement('p');
    line.className = `recv-note recv-${kind}`;
    line.textContent = text;
    return line;
  }));

  const counts = { verified: 0, rejected: 0, review: 0 };
  for (const sprite of result.sprites) counts[sprite.status] = (counts[sprite.status] ?? 0) + 1;
  const tally = document.createElement('p');
  tally.className = 'recv-tally';
  tally.textContent = `已核验 ${counts.verified} · 已拒绝 ${counts.rejected} · 待复核 ${counts.review}`;
  box.append(tally);
}

function renderPages(el, result) {
  const list = el('recv-pages-list');
  list.replaceChildren(...result.pages.map((page) => {
    const item = document.createElement('li');
    item.className = `recv-page recv-${page.status}`;
    const head = document.createElement('strong');
    head.textContent = `${page.file} · ${PAGE_LABEL[page.status] ?? page.status}`;
    item.append(head);
    if (page.actual) {
      const dims = document.createElement('span');
      dims.textContent = ` ${page.actual.width}×${page.actual.height}`;
      item.append(dims);
    }
    if (page.status === 'ok' && page.pageMatches === false) {
      const scope = page.scope === 'border' ? '帧外空白区有差异' : page.scope === 'frames' ? '某个精灵帧内有差异' : '整页有差异';
      const diff = document.createElement('p');
      diff.className = 'recv-diff';
      diff.textContent = `整页样本不符：${scope}。`;
      item.append(diff);
    } else if (page.status === 'ok') {
      const ok = document.createElement('p');
      ok.className = 'recv-ok';
      ok.textContent = '整页样本一致。';
      item.append(ok);
    } else if (page.reason) {
      const why = document.createElement('p');
      why.className = 'recv-diff';
      why.textContent = page.reason;
      item.append(why);
    }
    return item;
  }));
}

function renderSprites(el, result, state, onSelect) {
  const list = el('recv-sprites-list');
  const sorted = [...result.sprites].sort((a, b) => a.page - b.page || String(a.key).localeCompare(String(b.key)));
  list.replaceChildren(...sorted.map((sprite) => {
    const item = document.createElement('li');
    item.className = `recv-sprite recv-${sprite.status}`;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'recv-sprite-button';
    button.textContent = `${sprite.key} · 第 ${sprite.page + 1} 页`;
    button.setAttribute('aria-pressed', String(state.selectedKey === sprite.key));
    button.addEventListener('click', () => onSelect(sprite.key));
    const badge = document.createElement('span');
    badge.className = 'recv-badge';
    badge.textContent = STATUS_LABEL[sprite.status] ?? sprite.status;
    item.append(button, badge);
    const reasons = sprite.reasons ?? [];
    if (reasons.length) {
      const why = document.createElement('p');
      why.className = 'recv-why';
      why.textContent = reasons.join('；');
      item.append(why);
    }
    if (sprite.note) {
      const note = document.createElement('p');
      note.className = 'recv-note-text';
      note.textContent = sprite.note;
      item.append(note);
    }
    return item;
  }));
}

function renderPreview(el, state) {
  const canvas = el('recv-canvas');
  const caption = el('recv-caption');
  const detail = el('recv-detail');
  const result = state.result;
  if (!result || !result.sprites.length) { caption.textContent = '没有可显示的精灵。'; detail.replaceChildren(); return undefined; }
  const sprite = result.sprites.find((entry) => entry.key === state.selectedKey)
    ?? result.sprites.find((entry) => entry.status === STATUS.VERIFIED)
    ?? result.sprites[0];
  state.selectedKey = sprite.key;
  const pageEntry = result.pages.find((entry) => entry.index === sprite.page);
  const image = renderSpriteOnSource(sprite, pageEntry);
  caption.textContent = `${sprite.key} · ${STATUS_LABEL[sprite.status]}${image ? '' : '（无法查看）'}`;
  if (image) showPreview(canvas, image); else showPreview(canvas, null);
  detail.replaceChildren(...[
    ['状态', STATUS_LABEL[sprite.status] ?? sprite.status],
    ['页归属', `第 ${sprite.page + 1} 页`],
    ['帧矩形', sprite.frame ? `(${sprite.frame.x},${sprite.frame.y}) ${sprite.frame.w}×${sprite.frame.h}` : '缺失'],
    ['原画布', sprite.source ? `${sprite.source.w}×${sprite.source.h}` : '未知'],
    ['裁边偏移', sprite.trim ? `(${sprite.trim.x},${sprite.trim.y})` : '未知'],
  ].flatMap(([label, value]) => {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = label; dd.textContent = value; return [dt, dd];
  }));
  return undefined;
}

function setStatus(el, text) {
  el('status').textContent = text;
}
