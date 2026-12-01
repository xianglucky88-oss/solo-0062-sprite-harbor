// 预览与完整下载均读取补版/装箱后统一的逐页表面。
export function paintPage(result,page) {
  return result.surfaces[page];
}
