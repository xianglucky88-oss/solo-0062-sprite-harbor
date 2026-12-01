import { ddsPageName } from '../core/dds-name.js';

export function ddsMetrics(target, result, page) {
  const rows = result ? [['当前压缩页', ddsPageName(page)], ['总页数', result.pages.length], ['格式', 'DXT1 基础级']] : [];
  target.replaceChildren(...rows.flatMap(([label, value]) => {
    const a = document.createElement('dt'), b = document.createElement('dd');
    a.textContent = label; b.textContent = value; return [a, b];
  }));
}
