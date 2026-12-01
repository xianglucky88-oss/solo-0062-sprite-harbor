function collectStream(stream) {
  return new Response(stream).arrayBuffer();
}
export async function deflate(bytes) {
  return new Uint8Array(await collectStream(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))));
}
export async function inflate(bytes) {
  return new Uint8Array(await collectStream(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))));
}
