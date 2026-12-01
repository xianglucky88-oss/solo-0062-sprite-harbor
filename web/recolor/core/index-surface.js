export function indexSurface(size) {
  return {width:size,height:size,indices:new Uint8Array(size*size)};
}
