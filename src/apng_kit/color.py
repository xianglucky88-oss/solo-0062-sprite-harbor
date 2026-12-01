"""sRGB 与线性光之间的转换及八位量化。

渲染画布始终保存线性光、未预乘、未量化的浮点 RGBA；
只有在输出显示帧时才按本模块量化到八位。
"""

# 八位 sRGB 码值 -> 线性分量（0..1）
_SRGB_TO_LINEAR = tuple(
    (c / 12.92) if c <= 10
    else (((c / 255.0 + 0.055) / 1.055) ** 2.4)
    for c in range(256)
)

def srgb8_to_linear(code):
    """八位 sRGB 码值转线性光分量。"""
    return _SRGB_TO_LINEAR[code]


def linear_to_srgb8(value):
    """线性光分量转八位 sRGB 码值（最近整数，差一个读数以内的取整口径）。"""
    if value <= 0.0:
        return 0
    if value >= 1.0:
        return 255
    if value <= 0.04045 / 12.92:
        scaled = value * 12.92 * 255.0
    else:
        scaled = (1.055 * (value ** (1.0 / 2.4)) - 0.055) * 255.0
    # 标准四舍五入（半数向上），输出允许与理想值相差一个读数
    return int(scaled + 0.5)


def quantize_alpha(value):
    """Alpha 先乘 255，再取最近整数；正好在中间时向上取整。"""
    if value <= 0.0:
        return 0
    if value >= 1.0:
        return 255
    return int(value * 255.0 + 0.5)


def quantize_rgba8(linear_rgba):
    """把一串线性 RGBA 浮点分量量化为 RGBA8。

    Alpha 为零时按要求写透明黑。
    """
    out = bytearray(len(linear_rgba))
    for i in range(0, len(linear_rgba), 4):
        a = linear_rgba[i + 3]
        if a <= 0.0:
            out[i] = 0
            out[i + 1] = 0
            out[i + 2] = 0
            out[i + 3] = 0
            continue
        out[i] = linear_to_srgb8(linear_rgba[i])
        out[i + 1] = linear_to_srgb8(linear_rgba[i + 1])
        out[i + 2] = linear_to_srgb8(linear_rgba[i + 2])
        out[i + 3] = quantize_alpha(a)
    return out


def rgba8_to_linear(pixels):
    """RGBA8 字节转线性浮点 RGBA（Alpha 直接除以 255，不做 Gamma）。"""
    count = len(pixels) // 4
    out = [0.0] * (count * 4)
    for i in range(count):
        s = i * 4
        d = i * 4
        out[d] = _SRGB_TO_LINEAR[pixels[s]]
        out[d + 1] = _SRGB_TO_LINEAR[pixels[s + 1]]
        out[d + 2] = _SRGB_TO_LINEAR[pixels[s + 2]]
        out[d + 3] = pixels[s + 3] / 255.0
    return out
