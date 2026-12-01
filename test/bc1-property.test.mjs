import { encodeBlock, decodeBlock, TOLERANCE, expandColor } from '../web/core/bc1.js';

// Exhaustive reference solver: try every RGB565 endpoint pair and verify the
// block could be represented within tolerance.  Only feasible for small
// palettes; used to cross-check the fast encoder on random easy blocks.
function referenceSolvable(pixels) {
  const solid = pixels.filter(p => p[3] !== 0);
  const hasTransparent = solid.length !== pixels.length;
  const candidates = new Set();
  for (const p of solid) for (let c = 0; c < 3; c++) {
    for (let v = 0; v < (c === 1 ? 64 : 32); v++) {
      const e = expandColor(c === 0 ? (v << 11) : c === 1 ? (v << 5) : v)[c];
      if (Math.abs(e - p[c]) <= 2 * TOLERANCE) candidates.add((c << 8) | v);
    }
  }
  const byChannel = [0, 1, 2].map(c => [...candidates].filter(x => x >> 8 === c).map(x => x & 255));
  for (const r0 of byChannel[0]) for (const g0 of byChannel[1]) for (const b0 of byChannel[2])
    for (const r1 of byChannel[0]) for (const g1 of byChannel[1]) for (const b1 of byChannel[2]) {
      const c0 = (r0 << 11) | (g0 << 5) | b0, c1 = (r1 << 11) | (g1 << 5) | b1;
      const mode = c0 > c1 ? 4 : 3;
      if (hasTransparent && mode === 4) continue;
      const block = { block: true };
      const view = new Uint8Array(8);
      view[0] = c0 & 255; view[1] = c0 >> 8; view[2] = c1 & 255; view[3] = c1 >> 8;
      // Try every index assignment via nearest palette colour.
      const palette = [];
      const p0 = expandColor(c0), p1 = expandColor(c1);
      palette.push(p0, p1);
      if (mode === 4) {
        palette.push([0, 1, 2].map(k => ((2 * p0[k] + p1[k]) / 3) | 0));
        palette.push([0, 1, 2].map(k => ((p0[k] + 2 * p1[k]) / 3) | 0));
      } else {
        palette.push([0, 1, 2].map(k => ((p0[k] + p1[k]) / 2) | 0));
      }
      let ok = true;
      for (let i = 0; i < 16 && ok; i++) {
        const p = pixels[i];
        if (p[3] === 0) { if (mode === 4) ok = false; continue; }
        let good = false;
        for (let s = 0; s < palette.length; s++) {
          if (Math.max(...[0, 1, 2].map(k => Math.abs(palette[s][k] - p[k]))) <= TOLERANCE) { good = true; break; }
        }
        if (!good) ok = false;
      }
      if (ok) return true;
    }
  return false;
}

let failures = 0, encodable = 0, total = 0;
const rng = (() => { let s = 12345; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32; })();
for (let trial = 0; trial < 300; trial++) {
  const palette = [];
  const count = 1 + Math.floor(rng() * 3);
  for (let i = 0; i < count; i++) {
    const grey = rng() < 0.5;
    const v = Math.floor(rng() * 256);
    palette.push(grey ? [v, v, v] : [Math.floor(rng() * 256), Math.floor(rng() * 256), Math.floor(rng() * 256)]);
  }
  const transparent = rng() < 0.3;
  const pixels = [];
  for (let i = 0; i < 16; i++) {
    if (transparent && rng() < 0.2) { pixels.push([0, 0, 0, 0]); continue; }
    const c = palette[Math.floor(rng() * palette.length)];
    pixels.push([c[0], c[1], c[2], 255]);
  }
  total++;
  const block = encodeBlock(pixels);
  if (!block) {
    // Only trust a reference "unsolvable" verdict for tiny palettes, which we
    // generated here (<=3 colours).
    if (referenceSolvable(pixels)) {
      failures++;
      console.error('MISMATCH: encoder said unsolvable but reference found a solution', JSON.stringify(pixels));
    }
    continue;
  }
  encodable++;
  const decoded = decodeBlock(block);
  for (let i = 0; i < 16; i++) {
    if (pixels[i][3] === 0) {
      if (decoded[i * 4 + 3] !== 0) { failures++; console.error('alpha leak at', i, pixels, block); }
      continue;
    }
    if (decoded[i * 4 + 3] !== 255) { failures++; console.error('alpha lost at', i); }
    for (let c = 0; c < 3; c++) {
      const err = Math.abs(decoded[i * 4 + c] - pixels[i][c]);
      if (err > TOLERANCE) { failures++; console.error('tolerance breach', err, i, pixels, block); }
    }
  }
}
console.log(JSON.stringify({ total, encodable, failures }));
if (failures) process.exitCode = 1;
