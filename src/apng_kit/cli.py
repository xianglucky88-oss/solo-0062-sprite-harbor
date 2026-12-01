"""命令行入口：pack 打包成品，fetch 离线取帧。

两个子命令都只吃路径参数；配合 `python3 -I` 运行可完全隔离当前目录。
"""

import argparse
import sys
from pathlib import Path

# 允许在未安装包时直接从源码树运行（bin/ 下的启动器会先注入 src）
from apng_kit import fetch as fetch_mod
from apng_kit import pack as pack_mod
from apng_kit import png, render
from apng_kit.apng_reader import ApngError, read_apng
from apng_kit.fetch import FetchError
from apng_kit.png import PngError
from apng_kit.sprites import (MAX_BLITS, PAGE_SIZE,
                              build_sprite_plan, tile_oversized)


def _safe_name(name):
    if not name or any(ch in name for ch in ("/", "\\", "\0")):
        raise SystemExit(f"非法素材名: {name!r}")
    if name in (".", ".."):
        raise SystemExit(f"非法素材名: {name!r}")
    return name


def cmd_pack(args):
    material = _safe_name(args.material)
    source = Path(args.input).resolve()
    out_dir = Path(args.out).resolve()
    try:
        data = source.read_bytes()
        document = read_apng(data)

        rendered = render.render_document(document)
        durations = render.frame_durations(document)
        display_frames = [pixels for _delay, pixels in rendered]

        sprites, plans = build_sprite_plan(
            document.width, document.height, display_frames)
        sprites, plans = tile_oversized(sprites, plans)

        for blits in plans:
            if len(blits) > MAX_BLITS:
                raise SystemExit(
                    f"帧计划需要 {len(blits)} 个源矩形，"
                    f"超过上限 {MAX_BLITS}")

        needed = pack_mod.required_page_count(sprites)
        if args.max_pages is not None and needed > args.max_pages:
            raise pack_mod.PageLimitError(
                f"需要 {needed} 个 {PAGE_SIZE} 像素方页，"
                f"上限为 {args.max_pages}")

        if out_dir.exists():
            if not out_dir.is_dir():
                raise SystemExit(f"输出路径不是目录: {out_dir}")
            if any(out_dir.iterdir()):
                raise SystemExit(f"输出目录非空，拒绝覆盖: {out_dir}")
        out_dir.mkdir(parents=True)

        pages = pack_mod._pack_shelves(sprites)
        manifest = pack_mod.build_manifest(
            material, document.width, document.height, sprites, plans,
            pages, durations, document.default_in_timeline)
        page_files, manifest_name = pack_mod.write_package(
            out_dir, material, sprites, plans, pages, manifest)
    except (ApngError, PngError, FetchError,
            pack_mod.PageLimitError, OSError) as exc:
        raise SystemExit(f"打包失败: {exc}")

    print(f"素材 {material}: {len(display_frames)} 帧, "
          f"{needed} 页, 每帧最多 {max(len(b) for b in plans)} 个拷贝")
    for name in page_files:
        print(f"页: {out_dir / name}")
    print(f"定位: {out_dir / manifest_name}")
    return 0


def cmd_fetch(args):
    material = _safe_name(args.material)
    package_dir = Path(args.package).resolve()
    manifest_path = package_dir / f"{material}.frames.json"
    try:
        manifest = fetch_mod.load_manifest(manifest_path)

        # 只加载 JSON 点名的成品页，绝不触碰原动图
        pages = []
        for page_index in range(manifest["page_count"]):
            page_path = package_dir / f"{material}.page-{page_index}.png"
            pages.append(png.decode_rgba8(page_path.read_bytes()))

        width, height, pixels = fetch_mod.fetch_frame(
            manifest, pages, args.time_ms)
        out_path = Path(args.out).resolve()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(png.encode_rgba8(width, height, pixels))
    except (FetchError, PngError, OSError, KeyError, IndexError) as exc:
        raise SystemExit(f"取帧失败: {exc}")
    print(f"t={args.time_ms}ms -> {out_path}")
    return 0


def build_parser():
    parser = argparse.ArgumentParser(
        prog="apng-kit",
        description="透明 APNG 跳帧纹理打包与离线取帧工具")
    sub = parser.add_subparsers(dest="command", required=True)

    pack = sub.add_parser("pack", help="把 APNG 打成页 PNG + 定位 JSON")
    pack.add_argument("input", help="输入 APNG 路径")
    pack.add_argument("material", help="素材名（也是成品文件名前缀）")
    pack.add_argument("out", help="空输出目录")
    pack.add_argument("--max-pages", type=int, required=True,
                      help="128 像素方页页数上限")
    pack.set_defaults(func=cmd_pack)

    fetch = sub.add_parser("fetch", help="只用成品按毫秒取完整画布")
    fetch.add_argument("package", help="成品目录")
    fetch.add_argument("material", help="素材名")
    fetch.add_argument("time_ms", type=int, help="从开播起算的非负整数毫秒")
    fetch.add_argument("out", help="输出 PNG 路径")
    fetch.set_defaults(func=cmd_fetch)
    return parser


def main(argv=None):
    parser = build_parser()
    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
