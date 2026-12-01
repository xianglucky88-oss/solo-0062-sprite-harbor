// Colorimetric helpers shared by the color-preserving atlas pipeline.
//
// Source and product PNGs are 8-bit straight-alpha RGBA.  Colour is described
// either by an sRGB chunk (sRGB primaries, sRGB transfer) or by a standard
// full-range Display P3 cICP block (primaries 12, transfer 13, matrix 0,
// full range).  All math below uses D65 and the standard sRGB / Display P3
// matrices, with white mapped to Y = 1.

const SRGB_TO_XYZ = [
  [0.41239079926595934, 0.357584339383878, 0.1804807884018343],
  [0.21263900587151027, 0.715168678767756, 0.07219231536073371],
  [0.01933081871559182, 0.11919477979462598, 0.9505321522496607],
];
const XYZ_TO_SRGB = [
  [3.2409699419045226, -1.537383177570094, -0.4986107602930034],
  [-0.9692436362808796, 1.8759675015077202, 0.04155505740717559],
  [0.05563007969699366, -0.20397695888897652, 1.0569715142428786],
];
const P3_TO_XYZ = [
  [0.4865709486482162, 0.26566769316909306, 0.1982172852343625],
  [0.2289745640697488, 0.6917385218365064, 0.079286914093745],
  [0, 0.04511338185890264, 1.043944368900976],
];
const XYZ_TO_P3 = [
  [2.493496911941425, -0.9313836179191239, -0.40271078445071684],
  [-0.8294889695615747, 1.7626640603183463, 0.023624685841943577],
  [0.03584583024378447, -0.07617238926804182, 0.9568845240076872],
];

const MATRICES = {
  srgb: { toXYZ: SRGB_TO_XYZ, fromXYZ: XYZ_TO_SRGB },
  p3: { toXYZ: P3_TO_XYZ, fromXYZ: XYZ_TO_P3 },
};

export const COLOR_LABELS = { srgb: 'sRGB', p3: 'Display P3' };
export const COLOR_SPACES = new Set(Object.keys(MATRICES));

// Anything this far outside nominal linear RGB is still treated as boundary.
const GAMUT_EPSILON = 1e-6;

function multiply(matrix, vector) {
  return matrix.map(row => row[0] * vector[0] + row[1] * vector[1] + row[2] * vector[2]);
}

function decodeTransfer(value) {
  return DECODE[value];
}

function encodeTransfer(value) {
  return value <= 0.0031308 ? 12.92 * value : 1.055 * Math.pow(value, 1 / 2.4) - 0.055;
}

const DECODE = (() => {
  const table = new Float64Array(256);
  for (let code = 0; code < 256; code += 1) {
    const encoded = code / 255;
    table[code] = encoded <= 0.04045 ? encoded / 12.92 : Math.pow((encoded + 0.055) / 1.055, 2.4);
  }
  return table;
})();

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

export function xyzFromCode(code, space) {
  const { toXYZ } = MATRICES[space];
  return multiply(toXYZ, code.map(decodeTransfer));
}

export function linearFromXyz(xyz, space) {
  return multiply(MATRICES[space].fromXYZ, xyz);
}

// Linear sRGB coordinates of an 8-bit code interpreted in `space`.
export function linearSrgbFromCode(code, space) {
  return linearFromXyz(xyzFromCode(code, space), 'srgb');
}

export function inSrgbGamut(code, space) {
  if (space === 'srgb') return true;
  return linearSrgbFromCode(code, space)
    .every(component => component >= -GAMUT_EPSILON && component <= 1 + GAMUT_EPSILON);
}

// Pick the 8-bit destination code whose XYZ is closest (per component) to the
// source colour.  This intentionally does more than round each channel: a
// neighbouring code can carry less colorimetric error.  `clamp` is only set
// by the on-screen preview; colour-preserving delivery never passes a
// colour outside the destination gamut here.
function nearestCode(targetXyz, destination, clamp) {
  const linear = linearFromXyz(targetXyz, destination);
  const usable = clamp ? linear.map(clamp01) : linear;
  const center = usable.map(value =>
    Math.min(255, Math.max(0, Math.round(encodeTransfer(value) * 255))));
  let bestCode = null;
  let bestError = Infinity;
  // A 5×5×5 neighbourhood around the per-channel rounded code.  Exhaustive
  // sweeps show the optimum is always inside it for in-gamut colours, and the
  // wider ring buys margin near the gamut boundary.
  const RADIUS = 2;
  for (let dr = -RADIUS; dr <= RADIUS; dr += 1) {
    for (let dg = -RADIUS; dg <= RADIUS; dg += 1) {
      for (let db = -RADIUS; db <= RADIUS; db += 1) {
        const code = [center[0] + dr, center[1] + dg, center[2] + db];
        if (code.some(channel => channel < 0 || channel > 255)) continue;
        const candidateXyz = xyzFromCode(code, destination);
        const error = Math.max(
          Math.abs(candidateXyz[0] - targetXyz[0]),
          Math.abs(candidateXyz[1] - targetXyz[1]),
          Math.abs(candidateXyz[2] - targetXyz[2]),
        );
        if (error < bestError - 1e-12 ||
            (Math.abs(error - bestError) <= 1e-12 && bestCode && code.join(',') < bestCode.join(','))) {
          bestError = error;
          bestCode = code;
        }
      }
    }
  }
  return bestCode;
}

const MAX_CACHE_ENTRIES = 65536;

function cached(cache, key, compute) {
  if (cache.has(key)) return cache.get(key);
  const value = compute();
  if (cache.size >= MAX_CACHE_ENTRIES) cache.clear();
  cache.set(key, value);
  return value;
}

const conversionCache = new Map();
const gamutCache = new Map();

// Convert an 8-bit straight-RGB code from one declared space to another.
// Same-space conversion is the identity.  Returns null when the colour lies
// outside the destination gamut: callers must never fake a result by clipping.
export function convertCode(code, from, to) {
  if (from === to) return [code[0], code[1], code[2]];
  return cached(conversionCache, `${from}>${to}:${code[0]},${code[1]},${code[2]}`, () => (
    to !== 'srgb' || inSrgbGamut(code, from)
      ? nearestCode(xyzFromCode(code, from), to, false)
      : null
  ));
}

// Clipped conversion for on-screen preview only.  Never used for delivery.
export function previewCode(code, from, to) {
  if (from === to) return [code[0], code[1], code[2]];
  return nearestCode(xyzFromCode(code, from), to, true);
}

export function codeNeedsP3(code, space) {
  if (space === 'srgb') return false;
  return !cached(gamutCache, `${code[0]},${code[1]},${code[2]}`, () => inSrgbGamut(code, space));
}
