// 离线取样入口：node offline/sample-cli.js --dir <页目录> --asset <素材名> --x <坐标> --y <坐标>
// 输出单行 JSON：{"r","g","b","a"} 以及本次实际读取的页数。
import { isAbsolute, resolve } from 'node:path';
import { TileStore } from './store.js';
import { sampleTexture } from './sample.js';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) args[argv[i].replace(/^--/, '')] = argv[i + 1];
  if (!args.dir || !args.asset || args.x === undefined || args.y === undefined) {
    throw new Error('用法：node offline/sample-cli.js --dir <页目录> --asset <素材名> --x <坐标> --y <坐标>');
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const x = Number(args.x);
  const y = Number(args.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('取样坐标必须是有限数值。');
  const dir = isAbsolute(args.dir) ? args.dir : resolve(process.cwd(), args.dir);
  const store = await TileStore.open(dir);
  const color = await sampleTexture(store, args.asset, x, y);
  process.stdout.write(`${JSON.stringify({ ...color, pagesRead: store.readCount })}\n`);
}

main().catch(error => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
