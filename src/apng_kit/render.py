"""按 APNG 语义在线性光画布上渲染全部显示帧。

画布状态始终保持线性光浮点精度：
- SOURCE 直接写入帧像素（含 Alpha）；
- OVER 使用 W3C 未预乘 Alpha 合成公式；
- 处置 NONE 保留、BACKGROUND 清空局部、PREVIOUS 恢复覆盖前像素。
只有输出显示帧时才量化到八位。
"""

from fractions import Fraction

from .color import quantize_rgba8, srgb8_to_linear


def _empty_canvas(width, height):
    return [0.0] * (width * height * 4)


def _frame_linear(pixels):
    """RGBA8 帧图转线性浮点分量（一次性转换，合成时反复使用）。"""
    count = len(pixels) // 4
    values = [0.0] * (count * 4)
    for i in range(count):
        s = i * 4
        values[s] = srgb8_to_linear(pixels[s])
        values[s + 1] = srgb8_to_linear(pixels[s + 1])
        values[s + 2] = srgb8_to_linear(pixels[s + 2])
        values[s + 3] = pixels[s + 3] / 255.0
    return values


def _composite(canvas, canvas_w, frame, frame_linear):
    """把一张局部帧按原画布位置与 SOURCE/OVER 方式合成进画布。"""
    ctl = frame.control
    for fy in range(frame.height):
        row = fy * frame.width * 4
        canvas_y = ctl.y_offset + fy
        base = (canvas_y * canvas_w + ctl.x_offset) * 4
        for fx in range(frame.width):
            s = row + fx * 4
            d = base + fx * 4
            src_a = frame_linear[s + 3]
            if ctl.blend == 0:  # SOURCE：整体替换，含透明像素
                canvas[d] = frame_linear[s]
                canvas[d + 1] = frame_linear[s + 1]
                canvas[d + 2] = frame_linear[s + 2]
                canvas[d + 3] = src_a
            else:  # OVER：线性光下的未预乘 Alpha 合成
                dst_a = canvas[d + 3]
                out_a = src_a + dst_a * (1.0 - src_a)
                if out_a <= 0.0:
                    canvas[d] = 0.0
                    canvas[d + 1] = 0.0
                    canvas[d + 2] = 0.0
                    canvas[d + 3] = 0.0
                    continue
                for channel in range(3):
                    src_c = frame_linear[s + channel]
                    dst_c = canvas[d + channel]
                    numerator = (src_c * src_a
                                 + dst_c * dst_a * (1.0 - src_a))
                    canvas[d + channel] = numerator / out_a
                canvas[d + 3] = out_a


def _region_indices(canvas_w, frame):
    ctl = frame.control
    for y in range(ctl.y_offset, ctl.y_offset + frame.height):
        start = (y * canvas_w + ctl.x_offset) * 4
        yield range(start, start + frame.width * 4)


def render_document(document):
    """渲染整份 APNG，返回显示帧列表。

    每个元素为 (delay: Fraction, rgba8: bytearray)。
    """
    width, height = document.width, document.height
    canvas = _empty_canvas(width, height)
    displayed = []

    for frame in document.frames:
        ctl = frame.control
        frame_linear = _frame_linear(frame.pixels)

        # PREVIOUS 需要在覆盖前保存局部像素
        saved = None
        if ctl.dispose == 2:
            saved = []
            for index_range in _region_indices(width, frame):
                saved.extend(canvas[i] for i in index_range)

        _composite(canvas, width, frame, frame_linear)

        delay = Fraction(ctl.delay_num, ctl.delay_den)
        # 显示帧：此刻才量化到八位，画布内部仍保持浮点
        displayed.append((delay, quantize_rgba8(canvas)))

        if ctl.dispose == 1:  # BACKGROUND：清空局部为全透明
            for index_range in _region_indices(width, frame):
                for i in index_range:
                    canvas[i] = 0.0
        elif ctl.dispose == 2:  # PREVIOUS：恢复覆盖前像素
            cursor = 0
            for index_range in _region_indices(width, frame):
                for i in index_range:
                    canvas[i] = saved[cursor]
                    cursor += 1
        # NONE：保留

    return displayed


def frame_durations(document):
    """每帧停留时长（秒，精确分数）。"""
    return [Fraction(f.control.delay_num, f.control.delay_den)
            for f in document.frames]
