import { readFile } from 'node:fs/promises';
import { installDom } from './dom-stub.mjs';

const html = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
const elements = installDom(html);

let failed = false;
const check = (name, ok, detail = '') => {
  if (!ok) { failed = true; console.error(`FAIL ${name} ${detail}`); } else console.log(`ok   ${name}${detail ? ' — ' + detail : ''}`);
};

// main.js runs build() on import; it must wire every control without throwing.
const imported = await import('../web/main.js').then(() => null, error => error);
check('main.js 加载无异常', !imported, imported ? imported.message : '');

const status = elements.get('status');
check('状态栏已更新', /DXT1|装箱/.test(status.textContent), status.textContent);
check('DDS 下载按钮已启用', !elements.get('dds').disabled);
const options = elements.get('dds-page').children;
check('压缩页选择器有页', options.length >= 1, `${options.length}`);

// Download path: clicking handlers would use URL.createObjectURL; call the
// exported core code directly to confirm a real, parseable DDS is produced.
const { packCompressed } = await import('../web/core/pack-compressed.js');
const { decodeDds } = await import('../web/core/dds.js');
const { demoAssets } = await import('../web/core/demo.js');
let packed;
try {
  packed = packCompressed(demoAssets(), { size: 256, bleed: 2 });
  check('示例素材可交付', true, `${packed.pages.length} 页`);
} catch (error) {
  check('示例素材可交付', false, error.message);
}
if (packed) {
  const decoded = decodeDds(packed.pages[0].dds);
  check('交付 DDS 可独立解码', decoded.width === 256 && decoded.height === 256);
}

process.exitCode = failed ? 1 : 0;
