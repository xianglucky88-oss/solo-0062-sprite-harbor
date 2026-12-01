export function surface(size) {
  return {width:size,height:size,data:new Uint8ClampedArray(size*size*4)};
}
