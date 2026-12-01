export function assetKey(name) {
  const key=name.replace(/\.png$/i,'').normalize('NFC').trim();
  if(!key || key.length>120 || /[\x00-\x1f]/.test(key)) throw new Error('素材名为空、过长或包含控制字符。');
  return key;
}
