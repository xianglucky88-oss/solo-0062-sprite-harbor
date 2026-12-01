"""从显示帧推导可跳帧的纹理计划。

硬约束：重建任意一帧都从一张空透明画布开始，
只允许从成品页按整数坐标等尺寸拷贝，且每帧最多五个源矩形。
因此帧计划不依赖任何前序帧的运行时状态，可直接按毫秒跳帧。
"""

import hashlib
from collections import deque

PAGE_SIZE = 128
MAX_BLITS = 5


class SpritePlanError(ValueError):
    """无法在每帧五个源矩形的限制内表达该动效。"""


def _pixel_index(width, x, y):
    return (y * width + x) * 4


def _same_pixel(a, b, index):
    return (a[index] == b[index] and a[index + 1] == b[index + 1]
            and a[index + 2] == b[index + 2]
            and a[index + 3] == b[index + 3])


def _diff_components(width, height, current, base):
    """返回与基准帧不同像素的四连通分量包围盒列表。"""
    diff = bytearray(width * height)
    for y in range(height):
        for x in range(width):
            idx = _pixel_index(width, x, y)
            if not _same_pixel(current, base, idx):
                diff[y * width + x] = 1

    components = []
    seen = bytearray(width * height)
    for y in range(height):
        for x in range(width):
            start = y * width + x
            if not diff[start] or seen[start]:
                continue
            queue = deque([(x, y)])
            seen[start] = 1
            min_x = max_x = x
            min_y = max_y = y
            while queue:
                cx, cy = queue.popleft()
                if cx < min_x:
                    min_x = cx
                if cx > max_x:
                    max_x = cx
                if cy < min_y:
                    min_y = cy
                if cy > max_y:
                    max_y = cy
                for nx, ny in ((cx - 1, cy), (cx + 1, cy),
                               (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < width and 0 <= ny < height:
                        ni = ny * width + nx
                        if diff[ni] and not seen[ni]:
                            seen[ni] = 1
                            queue.append((nx, ny))
            components.append((min_x, min_y, max_x + 1, max_y + 1))
    return components


def _crop(pixels, width, box):
    x0, y0, x1, y1 = box
    w = x1 - x0
    h = y1 - y0
    out = bytearray(w * h * 4)
    for y in range(h):
        src = _pixel_index(width, x0, y0 + y)
        dst = y * w * 4
        out[dst:dst + w * 4] = pixels[src:src + w * 4]
    return bytes(out)


class SpriteTable:
    """按内容去重的精灵表，精灵在页上的位置由打包阶段再决定。"""

    def __init__(self):
        self._key_to_id = {}
        self.sprites = []  # (w, h, pixels)

    def add(self, width, height, pixels):
        key = (width, height, hashlib.sha256(pixels).digest())
        existing = self._key_to_id.get(key)
        if existing is not None:
            return existing
        sprite_id = len(self.sprites)
        self._key_to_id[key] = sprite_id
        self.sprites.append((width, height, bytes(pixels)))
        return sprite_id


def build_sprite_plan(width, height, display_frames):
    """根据显示帧生成精灵表与每帧拷贝计划。

    display_frames: RGBA8 字节列表，尺寸均为 width×height。
    返回 (sprites, plans)，plans[k] 为 (sprite_id, dest_x, dest_y) 列表。
    """
    if not display_frames:
        raise SpritePlanError("没有可打包的显示帧")

    table = SpriteTable()
    base_pixels = display_frames[0]
    base_id = table.add(width, height, base_pixels)
    plans = []

    for frame_index, pixels in enumerate(display_frames):
        if frame_index == 0 or pixels == base_pixels:
            plans.append([(base_id, 0, 0)])
            continue

        components = _diff_components(width, height, pixels, base_pixels)
        # 差异覆盖整幅（或零碎到超过四个分量）时，整帧一个精灵一次拷贝
        full_box = (0, 0, width, height)
        if len(components) == 1 and components[0] == full_box:
            sprite_id = table.add(width, height, pixels)
            plans.append([(sprite_id, 0, 0)])
            continue
        if len(components) <= MAX_BLITS - 1:
            blits = [(base_id, 0, 0)]
            for box in components:
                x0, y0, x1, y1 = box
                patch = _crop(pixels, width, box)
                sprite_id = table.add(x1 - x0, y1 - y0, patch)
                blits.append((sprite_id, x0, y0))
        else:
            # 差异过于零碎：整帧作为一个精灵，仍然只需一次拷贝
            sprite_id = table.add(width, height, pixels)
            blits = [(sprite_id, 0, 0)]

        if len(blits) > MAX_BLITS:
            raise SpritePlanError(
                f"第 {frame_index} 帧需要 {len(blits)} 个源矩形，"
                f"超过上限 {MAX_BLITS}")
        plans.append(blits)

    return table.sprites, plans


def tile_oversized(sprites, plans):
    """把超过页面尺寸的精灵切成页面可容纳的等尺寸瓦片。"""
    tiled = []
    remap = {}
    new_plans = []

    for sprite_id, (w, h, pixels) in enumerate(sprites):
        if w <= PAGE_SIZE and h <= PAGE_SIZE:
            remap[sprite_id] = [(len(tiled), 0, 0)]
            tiled.append((w, h, pixels))
            continue
        pieces = []
        for y0 in range(0, h, PAGE_SIZE):
            for x0 in range(0, w, PAGE_SIZE):
                x1 = min(x0 + PAGE_SIZE, w)
                y1 = min(y0 + PAGE_SIZE, h)
                tile = _crop(pixels, w, (x0, y0, x1, y1))
                pieces.append((len(tiled), x0, y0))
                tiled.append((x1 - x0, y1 - y0, tile))
        remap[sprite_id] = pieces

    for blits in plans:
        expanded = []
        for sprite_id, dest_x, dest_y in blits:
            for tile_id, off_x, off_y in remap[sprite_id]:
                expanded.append((tile_id, dest_x + off_x, dest_y + off_y))
        if len(expanded) > MAX_BLITS:
            raise SpritePlanError(
                f"切瓦后某帧需要 {len(expanded)} 个源矩形，"
                f"超过上限 {MAX_BLITS}")
        new_plans.append(expanded)

    return tiled, new_plans
