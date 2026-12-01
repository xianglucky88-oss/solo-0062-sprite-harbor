"""离线取帧：只认成品页 PNG 与定位 JSON。

按素材名与从开播起算的非负整数毫秒取完整画布。
每次都从一张空透明画布开始，按 JSON 的整数坐标等尺寸拷贝，
最多拷贝五个源矩形；不回放前序帧、不借用上次画面、不读取原动图。
区间前闭后开，走到整圈末尾回到首帧。
"""

import json
from fractions import Fraction

from . import png
from .sprites import MAX_BLITS


class FetchError(ValueError):
    """成品数据或取帧参数不合法。"""


def _ms_fraction(record):
    return Fraction(record["num"], record["den"])


def load_manifest(path):
    manifest = json.loads(path.read_text(encoding="utf-8"))
    required = ("version", "material", "canvas", "page_size",
                "page_count", "cycle_ms", "sprites", "frames")
    for key in required:
        if key not in manifest:
            raise FetchError(f"定位 JSON 缺少字段: {key}")
    if manifest["version"] != 1:
        raise FetchError("不支持的 JSON 版本")
    return manifest


def _locate_frame(manifest, time_ms):
    if not isinstance(time_ms, int) or time_ms < 0:
        raise FetchError("取帧时间必须是非负整数毫秒")
    cycle = _ms_fraction(manifest["cycle_ms"])
    frames = manifest["frames"]
    target = Fraction(time_ms)
    if target >= cycle:
        target = target % cycle  # 整圈循环：末尾回到首帧
    # 区间前闭后开 [start, start+delay)
    chosen = frames[0]
    for frame in frames:
        start = _ms_fraction(frame["start_ms"])
        if start <= target:
            chosen = frame
        else:
            break
    return chosen


def fetch_frame(manifest, pages, time_ms):
    """返回某时刻完整画布的 (width, height, RGBA8)。"""
    frame = _locate_frame(manifest, time_ms)
    width = manifest["canvas"]["w"]
    height = manifest["canvas"]["h"]
    canvas = bytearray(width * height * 4)  # 空透明画布

    blits = frame["blits"]
    if len(blits) > MAX_BLITS:
        raise FetchError(
            f"帧计划含 {len(blits)} 个拷贝，超过上限 {MAX_BLITS}")

    for blit in blits:
        sprite = manifest["sprites"][blit["sprite"]]
        rect = sprite["rect"]
        page = pages[sprite["page"]]
        pw, ph, page_pixels = page
        if pw != manifest["page_size"] or ph != manifest["page_size"]:
            raise FetchError("成品页尺寸与 JSON 声明不一致")
        x = blit["x"]
        y = blit["y"]
        w = rect["w"]
        h = rect["h"]
        if x < 0 or y < 0 or x + w > width or y + h > height:
            raise FetchError("拷贝目标超出画布")
        if rect["x"] + w > pw or rect["y"] + h > ph:
            raise FetchError("拷贝源超出页面")
        for row in range(h):
            src = ((rect["y"] + row) * pw + rect["x"]) * 4
            dst = ((y + row) * width + x) * 4
            canvas[dst:dst + w * 4] = page_pixels[src:src + w * 4]

    return width, height, canvas
