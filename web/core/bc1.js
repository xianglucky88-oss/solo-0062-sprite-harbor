// BC1 / DXT1 block encoder.
//
// The encoder works entirely in the decoder's sample space: endpoints are
// RGB565 values, each component is widened to eight bits by bit replication,
// and interpolated colours are rounded down.  A block is accepted only when
// every opaque texel is within the requested per-channel tolerance of one of
// the colours the hardware will actually return.
//
// Opaque blocks may use the four-colour mode (colour0 > colour1).  Blocks
// containing transparent texels must use the three-colour mode (colour0 <=
// colour1) so index 3 decodes to transparent black.

const EXPAND5 = Array.from({ length: 32 }, (_, v) => (v << 3) | (v >> 2));
const EXPAND6 = Array.from({ length: 64 }, (_, v) => (v << 2) | (v >> 4));
const MAX = [31, 63, 31];

export const TOLERANCE = 8;

function expandChannel(value, channel) {
  return channel === 1 ? EXPAND6[value] : EXPAND5[value];
}

export function expandColor(color) {
  return [EXPAND5[(color >> 11) & 31], EXPAND6[(color >> 5) & 63], EXPAND5[color & 31]];
}

function channelOf(pixel, channel) {
  return channel === 0 ? pixel[0] : channel === 1 ? pixel[1] : pixel[2];
}

function paletteOf(mode, color0, color1) {
  const p0 = expandColor(color0), p1 = expandColor(color1);
  const colors = [p0, p1];
  if (mode === 4) {
    colors.push([0, 1, 2].map(c => ((2 * p0[c] + p1[c]) / 3) | 0));
    colors.push([0, 1, 2].map(c => ((p0[c] + 2 * p1[c]) / 3) | 0));
  } else {
    colors.push([0, 1, 2].map(c => ((p0[c] + p1[c]) / 2) | 0));
  }
  return colors;
}

// Intersect the admissible colour intervals of one assignment.  For one
// channel and one palette slot every pixel assigned to that slot only demands
// colour in [p-tolerance, p+tolerance], so the intersection is a single
// interval.  If the interval is empty the assignment cannot work.
function assignmentIntervals(colors, slots) {
  const lo = Array.from({ length: slots }, () => [0, 0, 0]);
  const hi = Array.from({ length: slots }, () => [255, 255, 255]);
  for (const { color, slot } of colors) {
    for (let c = 0; c < 3; c++) {
      const value = channelOf(color, c);
      if (value - TOLERANCE > lo[slot][c]) lo[slot][c] = value - TOLERANCE;
      if (value + TOLERANCE < hi[slot][c]) hi[slot][c] = value + TOLERANCE;
    }
  }
  for (let slot = 0; slot < slots; slot++)
    for (let c = 0; c < 3; c++) if (lo[slot][c] > hi[slot][c]) return null;
  return { lo, hi };
}

function feasiblePairs(lo, hi, mode) {
  const slots = mode === 4 ? 4 : 3;
  const pairs = [];
  for (let c = 0; c < 3; c++) {
    const max = MAX[c];
    const a = [], b = [];
    for (let v = 0; v <= max; v++) {
      const e = expandChannel(v, c);
      if (e >= lo[0][c] && e <= hi[0][c]) a.push(v);
      if (e >= lo[1][c] && e <= hi[1][c]) b.push(v);
    }
    const list = [];
    for (const v0 of a) {
      const e0 = expandChannel(v0, c);
      for (const v1 of b) {
        const e1 = expandChannel(v1, c);
        if (mode === 4) {
          // Four-colour mode: index 2 is 2/3 c0 + 1/3 c1, index 3 is 1/3 c0 + 2/3 c1.
          const second = ((2 * e0 + e1) / 3) | 0;
          if (second < lo[2][c] || second > hi[2][c]) continue;
          const third = ((e0 + 2 * e1) / 3) | 0;
          if (third < lo[3][c] || third > hi[3][c]) continue;
        } else {
          // Three-colour mode: index 2 is the averaged colour, index 3 is transparent.
          const middle = ((e0 + e1) / 2) | 0;
          if (middle < lo[2][c] || middle > hi[2][c]) continue;
        }
        list.push([v0, v1]);
      }
    }
    if (!list.length) return null;
    pairs.push(list);
  }
  return pairs;
}

// Endpoint ordering must be judged on the packed RGB565 value (that is what the
// decoder compares), not channel by channel.  R is most significant, so the
// first channel that differs decides; equal channels fall through.
function orderedEndpoints(pairs, mode) {
  let states = new Map([[0, []]]);
  for (let c = 0; c < 3; c++) {
    const next = new Map();
    for (const [cmp, picked] of states) {
      for (const [v0, v1] of pairs[c]) {
        let nextCmp = cmp;
        if (cmp === 0) nextCmp = v0 < v1 ? -1 : v0 > v1 ? 1 : 0;
        if (!next.has(nextCmp)) next.set(nextCmp, [...picked, [v0, v1]]);
      }
    }
    states = next;
  }
  // Four-colour blocks must satisfy colour0 > colour1; three-colour blocks
  // (which may contain the transparent index) need colour0 <= colour1.
  const wanted = mode === 4 ? [1] : [-1, 0];
  for (const cmp of wanted) {
    const picked = states.get(cmp);
    if (!picked) continue;
    return picked;
  }
  return null;
}

function distinctColors(pixels) {
  const seen = new Map();
  for (const pixel of pixels) {
    if (pixel[3] === 0) continue;
    const key = (pixel[0] << 16) | (pixel[1] << 8) | pixel[2];
    seen.set(key, [pixel[0], pixel[1], pixel[2]]);
  }
  return [...seen.values()];
}

function assignmentSearch(pixels, mode, transparent) {
  const distinct = distinctColors(pixels);
  const slots = mode === 4 ? 4 : 3;
  // Exhaustive assignment is cheap for small palettes; beyond six colours the
  // SCALE candidate search below is tried instead.
  if (distinct.length > 6) return null;
  const assignment = new Array(distinct.length).fill(0);
  const colored = [];
  for (let index = 0; index < distinct.length; index++)
    colored.push({ color: distinct[index], slot: 0 });

  // Interval feasibility is monotone under added constraints, so a partial
  // colour set that is already infeasible cannot become feasible later.
  const visit = index => {
    if (index > 0 && !assignmentIntervals(colored.slice(0, index), slots)) return null;
    if (index === distinct.length) {
      const intervals = assignmentIntervals(colored, slots);
      if (!intervals) return null;
      const pairs = feasiblePairs(intervals.lo, intervals.hi, mode);
      if (!pairs) return null;
      const picked = orderedEndpoints(pairs, mode);
      if (!picked) return null;
      const color0 = (picked[0][0] << 11) | (picked[1][0] << 5) | picked[2][0];
      const color1 = (picked[0][1] << 11) | (picked[1][1] << 5) | picked[2][1];
      const lookup = new Map();
      for (let i = 0; i < distinct.length; i++) lookup.set(distinct[i].join(','), assignment[i]);
      const indices = new Uint8Array(16);
      for (let i = 0; i < 16; i++) {
        const pixel = pixels[i];
        if (pixel[3] === 0) {
          if (!transparent) return null;
          indices[i] = 3;
        } else {
          indices[i] = lookup.get([pixel[0], pixel[1], pixel[2]].join(','));
        }
      }
      return encodeResult(color0, color1, indices);
    }
    for (let slot = 0; slot < slots; slot++) {
      colored[index].slot = slot;
      assignment[index] = slot;
      const found = visit(index + 1);
      if (found) return found;
    }
    return null;
  };
  return visit(0);
}

function encodeResult(color0, color1, indices) {
  const blocks = new Uint8Array(8);
  blocks[0] = color0 & 255;
  blocks[1] = color0 >> 8;
  blocks[2] = color1 & 255;
  blocks[3] = color1 >> 8;
  for (let i = 0; i < 16; i++) blocks[4 + (i >> 2)] |= indices[i] << ((i & 3) * 2);
  return blocks;
}

function candidateColors(pixels) {
  const colors = new Map();
  const add = color => colors.set(color.join(','), color);
  for (let r = 0; r < 2; r++)
    for (let g = 0; g < 2; g++)
      for (let b = 0; b < 2; b++)
        add([r ? 255 : 0, g ? 255 : 0, b ? 255 : 0]);
  for (const pixel of pixels) {
    if (pixel[3] === 0) continue;
    add([pixel[0], pixel[1], pixel[2]]);
    for (let channel = 0; channel < 3; channel++) {
      for (const extreme of [0, 255]) {
        const color = [pixel[0], pixel[1], pixel[2]];
        color[channel] = extreme;
        add(color);
      }
    }
  }
  return [...colors.values()];
}

function quantize(color) {
  return [((color[0] * 31 + 127) / 255) | 0, ((color[1] * 63 + 127) / 255) | 0, ((color[2] * 31 + 127) / 255) | 0];
}

function nearestAssignment(pixels, mode, color0, color1) {
  const palette = paletteOf(mode, color0, color1);
  const indices = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    const pixel = pixels[i];
    if (pixel[3] === 0) {
      if (mode !== 3) return null;
      indices[i] = 3;
      continue;
    }
    let best = -1, bestError = Infinity;
    for (let slot = 0; slot < palette.length; slot++) {
      const color = palette[slot];
      let error = 0;
      for (let c = 0; c < 3; c++) {
        const delta = Math.abs(color[c] - pixel[c]);
        if (delta > TOLERANCE) { error = Infinity; break; }
        error = Math.max(error, delta);
      }
      if (error < bestError) { bestError = error; best = slot; }
    }
    if (best < 0) return null;
    indices[i] = best;
  }
  return encodeResult(color0, color1, indices);
}

export function encodeBlock(pixels) {
  const transparent = pixels.some(pixel => pixel[3] === 0);
  for (const pixel of pixels)
    if (pixel[3] !== 0 && pixel[3] !== 255) throw new Error('BC1 只接受 Alpha 为 0 或 255 的样本。');

  if (!pixels.some(pixel => pixel[3] !== 0)) {
    return encodeResult(0, 0, new Uint8Array(16).fill(3));
  }

  const modes = transparent ? [3] : [4, 3];
  for (const mode of modes) {
    const found = assignmentSearch(pixels, mode, transparent);
    if (found) return found;
  }

  // Larger palettes need a candidate search rather than enumerating every
  // assignment.  Endpoints are drawn from the texel colours, the RGBA cube
  // corners, and per-channel extremes; every texel is then assigned to the
  // nearest decoded colour.
  const candidates = candidateColors(pixels);
  const quantized = candidates.map(quantize);
  return candidateSearch(quantized, pixels, transparent);
}

// Try endpoint pairs in a useful order; the first pair for which every texel
// can be matched within tolerance wins.
function candidateSearch(quantized, pixels, transparent) {
  const solid = pixels.filter(pixel => pixel[3] !== 0);
  const mean = [0, 0, 0];
  for (const pixel of solid) for (let c = 0; c < 3; c++) mean[c] += pixel[c];
  for (let c = 0; c < 3; c++) mean[c] /= solid.length || 1;

  let axis = [1, 0, 0], spread = -1;
  for (let c = 0; c < 3; c++) {
    let variance = 0;
    for (const pixel of solid) variance += (pixel[c] - mean[c]) ** 2;
    if (variance > spread) { spread = variance; axis = [0, 0, 0]; axis[c] = 1; }
  }
  const rank = color => {
    let sum = 0;
    for (let c = 0; c < 3; c++) sum += (color[c] - mean[c]) * axis[c];
    return sum;
  };
  const ordered = [...quantized].sort((a, b) => rank(expandColor((a[0] << 11) | (a[1] << 5) | a[2])) - rank(expandColor((b[0] << 11) | (b[1] << 5) | b[2])));
  const seen = new Set();
  const tryPair = (a, b) => {
    const ca = (a[0] << 11) | (a[1] << 5) | a[2], cb = (b[0] << 11) | (b[1] << 5) | b[2];
    const key = ca <= cb ? `${ca}:${cb}` : `${cb}:${ca}`;
    if (seen.has(key)) return null;
    seen.add(key);
    const modesForPair = transparent
      ? (ca <= cb ? [3] : [])
      : (ca > cb ? [4, 3] : [3]);
    for (const mode of modesForPair) {
      const found = nearestAssignment(pixels, mode, ca, cb);
      if (found) return found;
    }
    return null;
  };
  for (const low of ordered)
    for (const high of ordered) {
      if (low === high) continue;
      const rl = rank(expandColor((low[0] << 11) | (low[1] << 5) | low[2]));
      const rh = rank(expandColor((high[0] << 11) | (high[1] << 5) | high[2]));
      const found = rl <= rh ? tryPair(low, high) : tryPair(high, low);
      if (found) return found;
    }
  // The diagonal (both endpoints on the same colour) is worth testing too.
  for (const color of quantized) {
    const found = tryPair(color, color);
    if (found) return found;
  }
  return null;
}

export function decodeBlock(block, pixelCount = 16) {
  const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
  const color0 = view.getUint16(0, true), color1 = view.getUint16(2, true);
  const mode = color0 > color1 ? 4 : 3;
  const palette = paletteOf(mode, color0, color1);
  const out = new Uint8Array(pixelCount * 4);
  for (let i = 0; i < pixelCount; i++) {
    const bits = (block[4 + (i >> 2)] >> ((i & 3) * 2)) & 3;
    const offset = i * 4;
    if (mode === 3 && bits === 3) {
      out[offset] = out[offset + 1] = out[offset + 2] = out[offset + 3] = 0;
      continue;
    }
    const color = palette[bits];
    out[offset] = color[0]; out[offset + 1] = color[1]; out[offset + 2] = color[2]; out[offset + 3] = 255;
  }
  return out;
}
