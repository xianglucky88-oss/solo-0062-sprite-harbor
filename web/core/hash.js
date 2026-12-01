// CRC32 (PNG polynomial) and SHA-256/HMAC helpers.
// Plain integer routines run in Node tests as well as browsers.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes, start = 0, end = bytes.length) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// JSON.stringify with deterministic key ordering, used for receipt sealing.
export function stableStringify(value) {
  return JSON.stringify(canonical(value));
}

// --- Cryptographic digests via Web Crypto (browsers and Node >= 20 both have it).

const encoder = new TextEncoder();

function subtle() {
  const value = globalThis.crypto?.subtle;
  if (!value) throw new Error('当前环境不支持 SHA-256 摘要。');
  return value;
}

export async function sha256Hex(bytes) {
  const hash = await subtle().digest('SHA-256', bytes);
  return hex(new Uint8Array(hash));
}

export async function hmacSha256Hex(key, text) {
  const crypto = subtle();
  const imported = await crypto.importKey('raw', encoder.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.sign('HMAC', imported, encoder.encode(text));
  return hex(new Uint8Array(signature));
}

function hex(bytes) {
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonical(value[key]);
    return out;
  }
  return value;
}
