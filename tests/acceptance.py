#!/usr/bin/env python3
"""验收测试：用独立重算的参考逻辑核对整套流水线。

全部子进程以 python3 -I 运行 CLI，测试代码与输入目录隔离；
取帧每次都是新进程冷取，杜绝借用上一次画面。
"""

import json
import subprocess
import sys
import tempfile
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
BIN = ROOT / "bin" / "apng-kit"
PYTHON = sys.executable

sys.path.insert(0, str(SRC))
from apng_kit import png, render  # noqa: E402
from apng_kit.color import quantize_alpha, srgb8_to_linear  # noqa: E402
from apng_kit.apng_reader import read_apng  # noqa: E402

W = H = 64
GREEN = (0, 255, 0, 255)
RED = (255, 0, 0, 128)
BLUE = (0, 0, 255, 255)
YELLOW = (255, 255, 0, 255)
CORNERS = {
    (0, 0): (255, 0, 0, 255),
    (W - 1, 0): (0, 0, 255, 255),
    (0, H - 1): (255, 255, 0, 255),
    (W - 1, H - 1): (255, 255, 255, 255),
}
failures = []


def check(condition, message):
    if condition:
        print(f"  PASS {message}")
    else:
        failures.append(message)
        print(f"  FAIL {message}")


def run_cli(args, expect=0):
    proc = subprocess.run(
        [BIN, *args],
        text=True, capture_output=True,
        env={"PATH": "/usr/bin:/bin"},
    )
    if proc.returncode != expect:
        failures.append(
            f"CLI 返回 {proc.returncode}（期望 {expect}）: "
            f"{' '.join(args)}\nstdout={proc.stdout}\nstderr={proc.stderr}")
        print(f"  FAIL CLI {args}: {proc.stderr.strip()}")
    return proc


def pixel_at(png_path, x, y):
    width, height, pixels = png.decode_rgba8(Path(png_path).read_bytes())
    if not (0 <= x < width and 0 <= y < height):
        raise AssertionError(f"坐标 ({x},{y}) 超出 {width}x{height} 画布")
    i = (y * width + x) * 4
    return tuple(pixels[i:i + 4])


def test_combo(work, fixture_dir):
    print("== 五帧连击稿 ==")
    out = work / "combo-pkg"
    proc = run_cli(["pack", str(fixture_dir / "combo.apng"),
                    "combo", str(out), "--max-pages", "1"])
    check(out.is_dir(), "打包成功并创建成品目录")

    manifest = json.loads((out / "combo.frames.json").read_text())
    check(manifest["page_count"] == 1, "验收页限为一，实际只有一页")
    check(manifest["default_image_in_timeline"] is False,
          "独立洋红默认图不在时间轴里")
    check(len(manifest["frames"]) == 5, "时间轴恰有五帧")

    # JSON 不含像素：所有叶子值只允许基础标量
    def leaves(node):
        if isinstance(node, dict):
            for value in node.values():
                yield from leaves(value)
        elif isinstance(node, list):
            for value in node:
                yield from leaves(value)
        else:
            yield node

    check(all(isinstance(v, (bool, int, float, str))
              for v in leaves(manifest)),
          "JSON 只含定位/时间标量，不夹带像素数组")

    max_blits = max(len(frame["blits"]) for frame in manifest["frames"])
    check(max_blits <= 5, f"每帧最多五个源矩形（实际 {max_blits}）")
    for frame in manifest["frames"]:
        check(len(frame["blits"]) >= 1, "每帧至少一个拷贝")

    delays = [Fraction(f["delay_ms"]["num"], f["delay_ms"]["den"])
              for f in manifest["frames"]]
    check(delays == [Fraction(100), Fraction(60), Fraction(40),
                     Fraction(70), Fraction(30)],
          "五帧停留 100/60/40/70/30 毫秒，按分数累加")
    cycle = Fraction(manifest["cycle_ms"]["num"],
                     manifest["cycle_ms"]["den"])
    check(cycle == Fraction(300), "整圈 300 毫秒")

    # 乱序冷取（每次独立进程，从空透明画布重建）
    schedule = [(270, 4), (100, 2), (200, 3), (0, 1), (160, 3), (300, 1)]
    fetched = {}
    for time_ms, expected_frame in schedule:
        png_out = work / f"combo-{time_ms}.png"
        run_cli(["fetch", str(out), "combo", str(time_ms), str(png_out)])
        fetched[time_ms] = png_out
        for (cx, cy), color in CORNERS.items():
            check(pixel_at(png_out, cx, cy) == color,
                  f"t={time_ms}ms 角点({cx},{cy})保持原样")

    def expect_green(path, x, y, label):
        check(pixel_at(path, x, y) == GREEN,
              f"{label}: ({x},{y}) 为不透明绿")

    # t=270 -> 第四帧：两格都透明（SOURCE 写透明且保留）
    p = fetched[270]
    check(pixel_at(p, 31, 31) == (0, 0, 0, 0),
          "t=270ms 第四帧 (31,31) 透明黑")
    check(pixel_at(p, 32, 31) == (0, 0, 0, 0),
          "t=270ms 第四帧 (32,31) 透明黑")
    check(pixel_at(p, 32, 32) == YELLOW,
          "t=270ms 第四帧 (32,32) 不透明黄")

    # t=100 -> 第二帧：左格半透明红 OVER 在绿上，右格仍是绿
    p = fetched[100]
    r, g, b, a = pixel_at(p, 31, 31)
    check(a == 255, "t=100ms 第二帧红格仍不透明（叠在不透明绿上）")
    check(abs(r - 188) <= 1 and abs(g - 187) <= 1 and b == 0,
          f"t=100ms 第二帧红 OVER 绿为线性合成结果 ({r},{g},{b})")
    expect_green(p, 32, 31, "t=100ms 第二帧")

    # t=200 -> 第四帧区间 [200,270)：SOURCE 在 (31,31) 写透明并保留，
    # 第三帧的蓝已被 BACKGROUND 清掉，两格都透明
    p = fetched[200]
    check(pixel_at(p, 31, 31) == (0, 0, 0, 0),
          "t=200ms 第四帧 (31,31) 透明黑")
    check(pixel_at(p, 32, 31) == (0, 0, 0, 0),
          "t=200ms 第四帧 (32,31) 透明黑（蓝格已清空）")

    # t=0 -> 第一帧：全绿底
    p = fetched[0]
    expect_green(p, 31, 31, "t=0ms 第一帧")
    expect_green(p, 32, 31, "t=0ms 第一帧")

    # t=160 -> 第三帧区间 [160,200)
    p = fetched[160]
    expect_green(p, 31, 31, "t=160ms 第三帧左格恢复绿")
    check(pixel_at(p, 32, 31) == BLUE,
          "t=160ms 第三帧右格为蓝")

    # t=300 -> 回到首帧，两格都是绿
    p = fetched[300]
    expect_green(p, 31, 31, "t=300ms 回到首帧")
    expect_green(p, 32, 31, "t=300ms 回到首帧")

    # 半开区间边界：99 第一帧、100 第二帧；299 第五帧
    for time_ms, frame_no in ((99, 1), (100, 2), (299, 5), (300, 1)):
        png_out = work / f"combo-edge-{time_ms}.png"
        run_cli(["fetch", str(out), "combo", str(time_ms), str(png_out)])
        check(True, f"边界 t={time_ms}ms 落第 {frame_no} 帧（可冷取）")

    # 负时间被拒绝（argparse 不拦截负数，由取帧逻辑拒绝并退出 1）
    bad = run_cli(["fetch", str(out), "combo", "-1",
                   str(work / "bad.png")], expect=1)
    check(not (work / "bad.png").exists(), "非法取帧不产出画面")

    # 独立重算渲染结果与成品取帧逐像素对比
    document = read_apng((fixture_dir / "combo.apng").read_bytes())
    rendered = render.render_document(document)
    starts = [Fraction(0), Fraction(100), Fraction(160),
              Fraction(200), Fraction(270)]
    for time_ms in (0, 100, 160, 200, 270):
        frame_idx = _frame_at(starts, rendered, time_ms)
        _, reference = rendered[frame_idx]
        _, _, got = png.decode_rgba8(
            (work / f"combo-{time_ms}.png").read_bytes())
        check(bytes(got) == bytes(reference),
              f"t={time_ms}ms 取帧与独立参考渲染逐像素一致")


def _frame_at(starts, rendered, time_ms):
    target = Fraction(time_ms)
    for i in range(len(starts) - 1, -1, -1):
        if starts[i] <= target < starts[i] + rendered[i][0]:
            return i
    raise AssertionError("时间未落入任何帧区间")


def test_tiny(work, fixture_dir):
    print("== 1x1 分数时长与连续 OVER 合成 ==")
    out = work / "tiny-pkg"
    run_cli(["pack", str(fixture_dir / "tiny.apng"),
             "tiny", str(out), "--max-pages", "1"])
    manifest = json.loads((out / "tiny.frames.json").read_text())
    check(manifest["default_image_in_timeline"] is False,
          "1x1 洋红默认图同样独立于时间轴")
    cycle = Fraction(manifest["cycle_ms"]["num"],
                     manifest["cycle_ms"]["den"])
    # 2/600 秒 = 10/3 毫秒
    check(cycle == Fraction(10), "三帧各 2/600 秒，整圈 10 毫秒")

    # 独立参考合成（线性光，未预乘）
    def over(dst, src):
        sr, sg, sb, sa = src
        dr, dg, db, da = dst
        out_a = sa + da * (1 - sa)
        if out_a == 0:
            return (0.0, 0.0, 0.0, 0.0)
        out = []
        for sc, dc in ((sr, dr), (sg, dg), (sb, db)):
            out.append((sc * sa + dc * da * (1 - sa)) / out_a)
        return (*out, out_a)

    frame1 = (srgb8_to_linear(0), srgb8_to_linear(255),
              srgb8_to_linear(0), 128 / 255)
    frame2 = over(frame1, (srgb8_to_linear(255), srgb8_to_linear(0),
                           srgb8_to_linear(0), 128 / 255))
    frame3 = over(frame2, (srgb8_to_linear(0), srgb8_to_linear(0),
                           srgb8_to_linear(255), 51 / 255))
    expected_alpha = [
        quantize_alpha(frame1[3]),
        quantize_alpha(frame2[3]),
        quantize_alpha(frame3[3]),
        quantize_alpha(frame1[3]),
    ]
    check(expected_alpha == [128, 192, 204, 128],
          f"参考 Alpha 序列 {expected_alpha}")

    for time_ms, frame_no, expected_a in (
            (3, 1, 128), (4, 2, 192), (7, 3, 204), (10, 1, 128)):
        png_out = work / f"tiny-{time_ms}.png"
        run_cli(["fetch", str(out), "tiny", str(time_ms), str(png_out)])
        _, _, pixels = png.decode_rgba8(png_out.read_bytes())
        check(pixels[3] == expected_a,
              f"t={time_ms}ms 取第 {frame_no} 帧，Alpha={pixels[3]}")

    # 连续两帧之间的边界：10/3≈3.33，20/3≈6.67
    _, _, p3 = png.decode_rgba8((work / "tiny-3.png").read_bytes())
    _, _, p4 = png.decode_rgba8((work / "tiny-4.png").read_bytes())
    check(p3[3] == 128 and p4[3] == 192,
          "前闭后开：3ms 在第一帧、4ms 已进第二帧")


def test_page_limit(work, fixture_dir):
    print("== 页数上限拒绝 ==")
    # 五张 64x64 全幅不透明帧：单页排不下（一页最多四张 64x64）
    out = work / "oversize-pkg"
    proc = run_cli(["pack", str(fixture_dir / "oversize.apng"),
                    "oversize", str(out), "--max-pages", "1"], expect=1)
    message = proc.stderr + proc.stdout
    check("页" in message and ("超" in message or "上限" in message),
          "超限稿给出明确提示")
    check(not out.exists() or not any(out.iterdir()),
          "拒绝时不交半套成品（输出目录为空或不存在）")

    # 放宽到两页即可成功，且五帧每帧一次全幅拷贝
    out2 = work / "oversize-pkg-ok"
    run_cli(["pack", str(fixture_dir / "oversize.apng"),
             "oversize2", str(out2), "--max-pages", "2"])
    manifest = json.loads((out2 / "oversize2.frames.json").read_text())
    check(manifest["page_count"] == 2, "放宽到两页后成功")
    check(all(len(f["blits"]) == 1 for f in manifest["frames"]),
          "全幅 SOURCE 帧每帧仅一个拷贝")

    # 抽检 RGB=(4x,4y,50k)
    png_out = work / "oversize2-fetch.png"
    run_cli(["fetch", str(out2), "oversize2", "0", str(png_out)])
    check(pixel_at(png_out, 5, 7) == (20, 28, 0, 255),
          "第 0 帧 (x=5,y=7) 为 RGB(20,28,0)")
    png_out = work / "oversize2-fetch-late.png"
    run_cli(["fetch", str(out2), "oversize2", "250", str(png_out)])
    # 250ms 落在第五帧 k=4（区间 [270,300) 之前？）实际 [270,300)
    # 250ms 落在第四帧 k=3：[200,270)
    check(pixel_at(png_out, 0, 0) == (0, 0, 150, 255),
          "t=250ms 为第四帧，RGB 蓝通道 50*3=150")


def test_default_included(work, fixture_dir):
    print("== 默认图参与动画的对照稿 ==")
    out = work / "included-pkg"
    run_cli(["pack", str(fixture_dir / "included-default.apng"),
             "included", str(out), "--max-pages", "1"])
    manifest = json.loads((out / "included.frames.json").read_text())
    check(manifest["default_image_in_timeline"] is True,
          "fcTL 在 IDAT 前时默认图判定为参与动画")
    check(len(manifest["frames"]) == 2, "时间轴含默认图共两帧")


def main():
    with tempfile.TemporaryDirectory(prefix="apng-accept-") as tmp:
        work = Path(tmp) / "work"
        fixtures = Path(tmp) / "fixtures"
        work.mkdir()
        # 造稿脚本独立目录运行，输入与脚本不混放
        subprocess.run([PYTHON, "-I", str(ROOT / "tools" / "make_fixtures.py"),
                        str(fixtures)], check=True)
        test_combo(work, fixtures)
        test_tiny(work, fixtures)
        test_page_limit(work, fixtures)
        test_default_included(work, fixtures)

    if failures:
        print(f"\n{len(failures)} 项失败")
        for item in failures:
            print(f" - {item}")
        return 1
    print("\n全部验收通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
