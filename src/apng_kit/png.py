"""最小 PNG 编解码：只支持八位、非隔行、RGBA（color type 6）。

成品页与取帧输出都由本模块写出；打包器读取 APNG 内嵌帧图与
离线取帧读取成品页时都走这里解码。
"""

import struct
import zlib


class PngError(ValueError):
    """PNG 数据不符合本流水线约定。"""


def _paeth(a, b, c):
    p = a + b - c
    pa = abs(p - a)
    pb = abs(p - b)
    pc = abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c


def _unfilter(raw, width, height, channels):
    stride = width * channels
    image = bytearray(stride * height)
    prev = bytearray(stride)
    pos = 0
    for y in range(height):
        kind = raw[pos]
        pos += 1
        line = bytearray(raw[pos:pos + stride])
        pos += stride
        if kind == 0:
            pass
        elif kind == 1:  # Sub：左邻为同一行前一个字节，行首 channels 个为 0
            for i in range(channels, stride):
                line[i] = (line[i] + line[i - 1]) & 0xFF
        elif kind == 2:  # Up
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 0xFF
        elif kind == 3:  # Average
            for i in range(stride):
                left = line[i - 1] if i >= channels else 0
                line[i] = (line[i] + ((left + prev[i]) >> 1)) & 0xFF
        elif kind == 4:  # Paeth
            for i in range(stride):
                left = line[i - 1] if i >= channels else 0
                up_left = prev[i - 1] if i >= channels else 0
                line[i] = (line[i] + _paeth(left, prev[i], up_left)) & 0xFF
        else:
            raise PngError(f"不支持的 PNG 过滤器类型: {kind}")
        start = y * stride
        image[start:start + stride] = line
        prev = line
    return image


def _iter_chunks(data):
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise PngError("不是 PNG 签名")
    pos = 8
    while pos < len(data):
        (length,) = struct.unpack(">I", data[pos:pos + 4])
        ctype = data[pos + 4:pos + 8]
        body = data[pos + 8:pos + 8 + length]
        if len(body) != length:
            raise PngError("PNG 数据块被截断")
        pos += 12 + length
        yield ctype, body


def decode_rgba8(data):
    """解码 PNG，返回 (width, height, RGBA8 字节)。"""
    width = height = bit_depth = color_type = interlace = None
    idat = bytearray()
    for ctype, body in _iter_chunks(data):
        if ctype == b"IHDR":
            (width, height, bit_depth, color_type, compression,
             filter_method, interlace) = struct.unpack(">IIBBBBB", body)
            if compression != 0 or filter_method != 0:
                raise PngError("只支持标准 PNG 压缩/过滤方式")
        elif ctype == b"IDAT":
            idat.extend(body)
        elif ctype == b"IEND":
            break
    if width is None:
        raise PngError("缺少 IHDR")
    if bit_depth != 8:
        raise PngError("只支持八位 PNG")
    if color_type != 6:
        raise PngError("只支持 RGBA（color type 6）PNG")
    if interlace != 0:
        raise PngError("不接受隔行 PNG")
    raw = zlib.decompress(bytes(idat))
    return width, height, _unfilter(raw, width, height, 4)


def _chunk(ctype, body):
    return (
        struct.pack(">I", len(body))
        + ctype
        + body
        + struct.pack(">I", zlib.crc32(ctype + body) & 0xFFFFFFFF)
    )


def _filter(raw, width, height, channels):
    stride = width * channels
    out = bytearray()
    prev = bytearray(stride)
    for y in range(height):
        start = y * stride
        line = raw[start:start + stride]
        # 过滤器选择：按 PNG 标准的字节绝对误差和挑代价最小者。
        # 差值是无符号字节，误差取 min(v, 256-v)。
        candidates = [(0, bytes(line),
                       sum(min(v, 256 - v) for v in line))]

        sub = bytearray(stride)
        for i in range(stride):
            left = line[i - 1] if i >= channels else 0
            value = (line[i] - left) & 0xFF
            sub[i] = value
        candidates.append((1, bytes(sub),
                           sum(min(v, 256 - v) for v in sub)))

        up = bytearray(stride)
        for i in range(stride):
            value = (line[i] - prev[i]) & 0xFF
            up[i] = value
        candidates.append((2, bytes(up),
                           sum(min(v, 256 - v) for v in up)))

        average = bytearray(stride)
        for i in range(stride):
            left = line[i - 1] if i >= channels else 0
            value = (line[i] - ((left + prev[i]) >> 1)) & 0xFF
            average[i] = value
        candidates.append((3, bytes(average),
                           sum(min(v, 256 - v) for v in average)))

        paeth = bytearray(stride)
        for i in range(stride):
            left = line[i - 1] if i >= channels else 0
            up_left = prev[i - 1] if i >= channels else 0
            value = (line[i] - _paeth(left, prev[i], up_left)) & 0xFF
            paeth[i] = value
        candidates.append((4, bytes(paeth),
                           sum(min(v, 256 - v) for v in paeth)))

        kind, chosen, _ = min(candidates, key=lambda item: item[2])
        out.append(kind)
        out.extend(chosen)
        prev = line
    return bytes(out)


def encode_rgba8(width, height, pixels):
    """把 RGBA8 字节编码为 PNG 字节串。"""
    if len(pixels) != width * height * 4:
        raise PngError("像素长度与画布尺寸不一致")
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    raw = _filter(bytes(pixels), width, height, 4)
    return b"".join((
        b"\x89PNG\r\n\x1a\n",
        _chunk(b"IHDR", ihdr),
        _chunk(b"IDAT", zlib.compress(raw, 9)),
        _chunk(b"IEND", b""),
    ))
