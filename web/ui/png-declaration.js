// Cheap declaration sniff used before deciding which reading pipeline a batch
// needs.  PNG colour declarations must precede IDAT, so a small prefix almost
// always suffices; if the prefix ends before IDAT the whole (capped) file is
// read instead, so a huge ancillary chunk cannot hide a declaration.
const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const PREFIX_BYTES = 64 * 1024;

function scan(bytes) {
  let offset = 8;
  let hasSrgb = false, hasIccp = false, cicp = null, complete = false;
  while (offset + 12 <= bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    const length = view.getUint32(offset);
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    if (offset + 12 + length > bytes.length) break;
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === 'sRGB') hasSrgb = true;
    else if (type === 'iCCP') hasIccp = true;
    else if (type === 'cICP' && data.length === 4) {
      cicp = { primaries: data[0], transfer: data[1], matrix: data[2], fullRange: data[3] };
    } else if (type === 'IDAT' || type === 'IEND') { complete = true; break; }
    offset += 12 + length;
  }
  return { hasSrgb, hasIccp, cicp, complete };
}

export async function sniffDeclaration(file) {
  const prefix = new Uint8Array(await file.slice(0, PREFIX_BYTES).arrayBuffer());
  if (prefix.length < 8 || SIGNATURE.some((value, index) => prefix[index] !== value)) {
    throw new Error(`${file.name} 不是有效的 PNG。`);
  }
  let found = scan(prefix);
  if (!found.complete) found = scan(new Uint8Array(await file.arrayBuffer()));
  const { hasSrgb, hasIccp, cicp } = found;
  if (hasIccp) return { declaration: 'iCCP', colorSpace: null };
  if (hasSrgb && cicp) return { declaration: 'both', colorSpace: null };
  if (hasSrgb) return { declaration: 'sRGB', colorSpace: 'srgb' };
  if (cicp) {
    const full = cicp.primaries === 12 && cicp.transfer === 13 && cicp.matrix === 0 && cicp.fullRange === 1;
    return { declaration: 'cICP', colorSpace: full ? 'p3' : null };
  }
  return { declaration: 'none', colorSpace: null };
}
