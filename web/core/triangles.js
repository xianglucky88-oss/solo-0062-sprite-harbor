export function triangleCount(entries) {
  return entries.reduce((sum,entry)=>sum+(entry.quads?entry.quads.length*2:0),0);
}
