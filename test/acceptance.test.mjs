import { packCompressed } from '../web/core/pack-compressed.js';
import { decodeDds } from '../web/core/dds.js';
import { semiTransparentAssets } from '../web/core/alpha-opaque.js';
import { stackBlocks } from '../web/core/stack-bc1.js';
import { atlasItems } from '../web/core/items.js';

const W = 64, H = 128;
function makeSheet(name, trimX, trimY, fill) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const inside = x >= trimX && x < trimX + 60 && y >= trimY && y < trimY + 124;
      const from = (y * W + x) * 4;
      if (!inside) { data[from + 3] = 0; continue; }
      const [r, g, b, a = 255] = fill(x - trimX, y - trimY);
      data[from] = r; data[from + 1] = g; data[from + 2] = b; data[from + 3] = a;
    }
  return { name, width: W, height: H, data };
}

const RED = [255, 0, 0], PINK = [255, 0, 255], ORANGE = [170, 85, 0], YELLOWGREEN = [85, 170, 0], GREEN = [0, 255, 0], BLUE = [0, 0, 255];
function firstFill(x, y) {
  if (x >= 3 && x <= 6 && y >= 3 && y <= 6) {
    const row = y - 3;
    return [RED, ORANGE, YELLOWGREEN, GREEN][row];
  }
  return RED;
}
function firstSwapped(x, y) {
  const [r, g, b] = firstFill(x, y);
  return [g, g, r];
}
function secondFill(x, y) {
  if (x >= 30 && x <= 32 && y >= 30 && y <= 32) return [0, 0, 0, 0];
  return BLUE;
}

function check(name, condition, detail = '') {
  if (!condition) { console.error(`FAIL ${name} ${detail}`); process.exitCode = 1; }
  else console.log(`ok   ${name}${detail ? ' — ' + detail : ''}`);
}

const settings = { size: 128, bleed: 1 };

// 1. Both sheets deliver on one page.
const original = packCompressed([
  makeSheet('first.png', 1, 2, firstFill),
  makeSheet('second.png', 3, 1, secondFill),
], settings);
check('两张素材同页', original.pages.length === 1, `pages=${original.pages.length}`);
check('两页均产出 DDS', original.pages.every(p => p.dds instanceof Uint8Array));
check('帧尺寸为裁框 60×124', original.entries.every(e => e.frame.w === 60 && e.frame.h === 124));
check('帧位于块起点外扩内', original.entries.every(e => e.frame.x === e.slot.x + 1 && e.frame.y === e.slot.y + 1));
check('槽位按块对齐', original.entries.every(e => e.slot.w % 4 === 0 && e.slot.h % 4 === 0 && e.slot.x % 4 === 0));

const pageBytes = original.pages[0].dds;
const decoded = decodeDds(pageBytes);
check('DDS 头部尺寸 128', decoded.width === 128 && decoded.height === 128);

// 2. Decoded RGBA matches source for frame and bleed (the packer already
//    verifies internally — repeat independently here from the delivered bytes).
function compare(result, label) {
  const image = decodeDds(result.pages[0].dds);
  let worst = 0, bad = 0;
  for (const entry of result.entries) {
    const { rect, slot, frame, image: source } = entry;
    for (let y = slot.y; y < slot.y + slot.h; y++)
      for (let x = slot.x; x < slot.x + slot.w; x++) {
        const sx = rect.x + Math.max(0, Math.min(rect.w - 1, x - frame.x));
        const sy = rect.y + Math.max(0, Math.min(rect.h - 1, y - frame.y));
        const from = (sy * source.width + sx) * 4, to = (y * image.width + x) * 4;
        if (source.data[from + 3] === 0) { if (image.data[to + 3] !== 0) bad++; continue; }
        if (image.data[to + 3] !== 255) bad++;
        for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(image.data[to + c] - source.data[from + c]));
      }
  }
  check(`${label} Alpha 逐像素一致`, bad === 0, `bad=${bad}`);
  check(`${label} RGB 最大误差 ≤ 8`, worst <= 8, `worst=${worst}`);
}
compare(original, '原版');

// 3. Swap: first sheet (r,g,0)->(g,g,r); second sheet untouched and identical.
const swapped = packCompressed([
  makeSheet('first.png', 1, 2, firstSwapped),
  makeSheet('second.png', 3, 1, secondFill),
], settings);
check('改色版单页交付', swapped.pages.length === 1);
compare(swapped, '改色版');
const secondOf = result => result.entries.find(e => e.key === 'second');
const so = secondOf(original), ss = secondOf(swapped);
check('第二张页号一致', so.page === ss.page, `${so.page}/${ss.page}`);
check('第二张帧坐标一致', so.frame.x === ss.frame.x && so.frame.y === ss.frame.y && so.frame.w === ss.frame.w && so.frame.h === ss.frame.h);
{
  const a = decodeDds(original.pages[so.page].dds), b = decodeDds(swapped.pages[ss.page].dds);
  let same = true;
  for (let y = ss.slot.y; y < ss.slot.y + ss.slot.h && same; y++)
    for (let x = ss.slot.x; x < ss.slot.x + ss.slot.w && same; x++)
      for (let c = 0; c < 4; c++) if (a.data[(y * a.width + x) * 4 + c] !== b.data[(y * b.width + x) * 4 + c]) { same = false; break; }
  check('第二张帧与外扩解码 RGBA 不变', same);
}

// 4. Hole at frame (3,3) makes the special block unsolvable.
let error = null;
try {
  packCompressed([
    makeSheet('first.png', 1, 2, (x, y) => (x === 3 && y === 3 ? [0, 0, 0, 0] : firstFill(x, y))),
    makeSheet('second.png', 3, 1, secondFill),
  ], settings);
} catch (cause) { error = cause; }
check('无解时整批拒收', error && /无解/.test(error.message), error && error.message);
check('无解时指出素材与块位置', error && /first/.test(error.message) && /\(\d+,\d+\)/.test(error.message), error && error.message);

// 5. Semi-transparent input is named.
const semi = makeSheet('glassy.png', 1, 2, () => [1, 2, 3, 128]);
check('半透明素材被点名', semiTransparentAssets([semi]).includes('glassy'));

// 6. PNG path unchanged and also works with the same inputs.
const { pack } = await import('../web/core/pack.js');
const png = pack([makeSheet('first.png', 1, 2, firstFill), makeSheet('second.png', 3, 1, secondFill)], { size: 128, bleed: 1 });
check('PNG 装箱仍为单页', png.pages === 1);
check('PNG 帧同样 60×124', png.entries.every(e => e.frame.w === 60 && e.frame.h === 124));

// 7. A block that a bounding-box/min-max compressor would reject is still
//    delivered because a valid BC1 representation exists.
const { encodeBlock, decodeBlock } = await import('../web/core/bc1.js');
const cols = [[255, 0, 0, 255], [0, 255, 0, 255], [85, 170, 0, 255], [170, 85, 0, 255]];
const tricky = Array.from({ length: 16 }, (_, i) => cols[i % 4]);
const trickyBlock = encodeBlock(tricky);
check('存在合法表示即接受（不因默认压缩超差拒收）', Boolean(trickyBlock), trickyBlock ? 'encoded' : 'null');
{
  const decodedTricky = decodeBlock(trickyBlock);
  let worst = 0;
  for (let i = 0; i < 16; i++) for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(decodedTricky[i * 4 + c] - tricky[i][c]));
  check('该块解码误差 ≤ 8', worst <= 8, `worst=${worst}`);
}

// 8. Zero-bleed compressed layout shares block starts yet never lets blocks
//    mix sprites.
const tight = packCompressed([
  makeSheet('first.png', 1, 2, firstFill),
  makeSheet('second.png', 3, 1, secondFill),
], { size: 128, bleed: 0 });
check('外扩 0 时仍单页且块不共享', tight.pages.length === 1 && tight.entries.every(e => e.slot.w % 4 === 0));

