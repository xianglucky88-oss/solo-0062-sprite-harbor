"""把精灵排入 128 像素见方的页面并写出成品（PNG + 定位 JSON）。

美术指定的页数上限在排页前检查；超限直接报错，不写任何成品，
保证不会出现只交半套的情况。JSON 只含定位与时间信息，不夹带像素。
"""

import json
from fractions import Fraction

from . import png
from .sprites import PAGE_SIZE


class PageLimitError(ValueError):
    """所需页数超过美术指定的上限。"""


def _pack_shelves(sprites):
    """高度降序的货架装箱，返回每页 {"entries", "shelves", "used"}。"""
    order = sorted(range(len(sprites)),
                   key=lambda i: (sprites[i][1], sprites[i][0]),
                   reverse=True)
    pages = []
    for sprite_id in order:
        w, h, _pixels = sprites[sprite_id]
        if w > PAGE_SIZE or h > PAGE_SIZE:
            raise PageLimitError("存在超过页面尺寸的精灵")
        placed = False
        for page in pages:
            rect = _place_on_page(page, w, h)
            if rect is not None:
                page["entries"].append((sprite_id,) + rect)
                placed = True
                break
        if not placed:
            page = {"shelves": [], "used": 0, "entries": []}
            rect = _place_on_page(page, w, h)
            if rect is None:
                raise PageLimitError("精灵无法排入单页")
            page["entries"].append((sprite_id,) + rect)
            pages.append(page)
    return pages


def _place_on_page(page, w, h):
    for shelf in page["shelves"]:
        if shelf["height"] >= h and shelf["used"] + w <= PAGE_SIZE:
            rect = (shelf["used"], shelf["y"], w, h)
            shelf["used"] += w
            return rect
    if page["used"] + h > PAGE_SIZE:
        return None
    shelf = {"y": page["used"], "height": h, "used": w}
    page["shelves"].append(shelf)
    page["used"] += h
    return (0, shelf["y"], w, h)


def required_page_count(sprites):
    """不触盘的页数预估，供上限检查使用。"""
    return len(_pack_shelves(sprites))


def _render_page(page_entries, sprites):
    canvas = bytearray(PAGE_SIZE * PAGE_SIZE * 4)  # 空透明页
    for sprite_id, x, y, w, h in page_entries:
        sw, sh, pixels = sprites[sprite_id]
        assert (sw, sh) == (w, h)
        for row in range(h):
            src = row * w * 4
            dst = ((y + row) * PAGE_SIZE + x) * 4
            canvas[dst:dst + w * 4] = pixels[src:src + w * 4]
    return png.encode_rgba8(PAGE_SIZE, PAGE_SIZE, canvas)


def build_manifest(material, width, height, sprites, plans,
                   pages, durations, default_in_timeline):
    sprite_records = [None] * len(sprites)
    for page_index, page in enumerate(pages):
        for sprite_id, x, y, w, h in page["entries"]:
            sprite_records[sprite_id] = {
                "id": sprite_id,
                "page": page_index,
                "rect": {"x": x, "y": y, "w": w, "h": h},
            }
    if any(record is None for record in sprite_records):
        raise RuntimeError("存在未排入页面的精灵")

    frame_records = []
    starts = []
    cursor = Fraction(0)
    for index, (blits, delay) in enumerate(zip(plans, durations)):
        starts.append(cursor)
        frame_records.append({
            "index": index,
            "start_ms": _fraction_to_ms(cursor),
            "delay_ms": _fraction_to_ms(delay),
            "blits": [
                {"sprite": sprite_id, "x": dest_x, "y": dest_y}
                for sprite_id, dest_x, dest_y in blits
            ],
        })
        cursor += delay

    return {
        "version": 1,
        "material": material,
        "canvas": {"w": width, "h": height},
        "page_size": PAGE_SIZE,
        "page_count": len(pages),
        "cycle_ms": _fraction_to_ms(cursor),
        "default_image_in_timeline": default_in_timeline,
        "sprites": sprite_records,
        "frames": frame_records,
    }


def _fraction_to_ms(value):
    """精确分数秒转毫秒分数对象，JSON 导出时序列化为分子/分母。"""
    ms = value * 1000
    return {"num": ms.numerator, "den": ms.denominator}


def write_package(out_dir, material, sprites, plans, pages, manifest):
    page_files = []
    for page_index, page in enumerate(pages):
        name = f"{material}.page-{page_index}.png"
        (out_dir / name).write_bytes(
            _render_page(page["entries"], sprites))
        page_files.append(name)
    manifest_name = f"{material}.frames.json"
    (out_dir / manifest_name).write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2)
        + "\n",
        encoding="utf-8",
    )
    return page_files, manifest_name
