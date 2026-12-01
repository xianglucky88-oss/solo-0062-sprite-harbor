#!/usr/bin/env python3
# 造稿工具：生成验收用的透明 APNG。仅用于测试，不参与成品流水线。
import sys
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"
sys.path.insert(0, str(SRC))

from apng_kit.apng_writer import encode_apng  # noqa: E402

W = H = 64
GREEN = (0, 255, 0, 255)
MAGENTA = (255, 0, 255, 255)
RED = (255, 0, 0, 128)
BLUE = (0, 0, 255, 255)
YELLOW = (255, 255, 0, 255)
# 四角四种不同的不透明记号
CORNER_COLORS = {
    (0, 0): (255, 0, 0, 255),
    (W - 1, 0): (0, 0, 255, 255),
    (0, H - 1): (255, 255, 0, 255),
    (W - 1, H - 1): (255, 255, 255, 255),
}


def full_canvas(pixel_fn):
    pixels = bytearray(W * H * 4)
    for y in range(H):
        for x in range(W):
            r, g, b, a = pixel_fn(x, y)
            i = (y * W + x) * 4
            pixels[i:i + 4] = bytes((r, g, b, a))
    return bytes(pixels)


def cell_pixels(px, py, color):
    return bytes(color)


def build_combo():
    """五帧连击特效，洋红默认图独立于时间轴。"""
    base = full_canvas(lambda x, y: CORNER_COLORS.get((x, y), GREEN))
    default = full_canvas(lambda x, y: MAGENTA)

    frames = [
        # 第一帧：整幅绿底（含四角记号），停 100ms，保留
        (base, W, H, 0, 0, 100, 1000, 0, 0),
        # 第二帧：(31,31) Alpha128 纯红 OVER，停 60ms，PREVIOUS 恢复
        (cell_pixels(31, 31, RED), 1, 1, 31, 31, 60, 1000, 2, 1),
        # 第三帧：(32,31) 不透明蓝 SOURCE，停 40ms，BACKGROUND 清空
        (cell_pixels(32, 31, BLUE), 1, 1, 32, 31, 40, 1000, 1, 0),
        # 第四帧：(31,31) SOURCE 写透明并保留，停 70ms
        (cell_pixels(31, 31, (0, 0, 0, 0)), 1, 1, 31, 31,
         70, 1000, 0, 0),
        # 第五帧：(32,32) 不透明黄 SOURCE 并保留，停 30ms
        (cell_pixels(32, 32, YELLOW), 1, 1, 32, 32, 30, 1000, 0, 0),
    ]
    return encode_apng(W, H, frames, default,
                       default_in_timeline=False, plays=0)


def build_tiny():
    """1x1 分数时长动图：三帧各停 2/600 秒，全部保留。"""
    default = bytes(MAGENTA)
    frames = [
        (bytes((0, 255, 0, 128)), 1, 1, 0, 0, 2, 600, 0, 0),
        (bytes((255, 0, 0, 128)), 1, 1, 0, 0, 2, 600, 0, 1),
        (bytes((0, 0, 255, 51)), 1, 1, 0, 0, 2, 600, 0, 1),
    ]
    return encode_apng(1, 1, frames, default,
                       default_in_timeline=False, plays=0)


def build_oversize():
    """五张全幅不透明 SOURCE 帧，RGB=(4x,4y,50k)，时长同五帧稿。"""
    delays = [(100, 1000), (60, 1000), (40, 1000), (70, 1000), (30, 1000)]
    frames = []
    default = full_canvas(lambda x, y: MAGENTA)
    for k, (dnum, dden) in enumerate(delays):
        pixels = bytearray(W * H * 4)
        for y in range(H):
            for x in range(W):
                i = (y * W + x) * 4
                pixels[i:i + 4] = bytes((4 * x, 4 * y, 50 * k, 255))
        frames.append((bytes(pixels), W, H, 0, 0,
                       dnum, dden, 0, 0))
    return encode_apng(W, H, frames, default,
                       default_in_timeline=False, plays=0)


def build_included_default():
    """对照稿：fcTL 在 IDAT 前，默认图参与时间轴。"""
    base = full_canvas(lambda x, y: CORNER_COLORS.get((x, y), GREEN))
    default = base  # 默认图就是首帧
    frames = [
        (base, W, H, 0, 0, 100, 1000, 0, 0),
        (cell_pixels(0, 0, BLUE), 1, 1, 0, 0, 50, 1000, 0, 0),
    ]
    return encode_apng(W, H, frames, default,
                       default_in_timeline=True, plays=0)


def main():
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for name, builder in (
        ("combo", build_combo),
        ("tiny", build_tiny),
        ("oversize", build_oversize),
        ("included-default", build_included_default),
    ):
        target = out / f"{name}.apng"
        target.write_bytes(builder())
        print(target)


if __name__ == "__main__":
    main()
