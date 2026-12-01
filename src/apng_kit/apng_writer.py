"""APNG 编码器，仅供离线测试造稿使用（非成品流水线的一部分）。

可显式控制默认图是否进入时间轴、每帧的合成/处置方式与分数时长，
以便精确验收读取器与渲染器。
"""

import struct
import zlib

from . import png


def _chunk(ctype, body):
    return png._chunk(ctype, body)


def _image_chunks(png_bytes):
    """从单幅 PNG 字节里抽出 IHDR 与全部 IDAT 主体。"""
    ihdr = None
    idat = bytearray()
    for ctype, body in png._iter_chunks(png_bytes):
        if ctype == b"IHDR":
            ihdr = body
        elif ctype == b"IDAT":
            idat.extend(body)
        elif ctype == b"IEND":
            break
    return ihdr, bytes(idat)


def _fctl(sequence, width, height, x, y, delay_num, delay_den,
          dispose, blend):
    body = struct.pack(">IIIIIHHBB", sequence, width, height, x, y,
                       delay_num, delay_den, dispose, blend)
    return _chunk(b"fcTL", body)


def encode_apng(width, height, frames, default_image,
                default_in_timeline, plays=0):
    """构造 APNG 字节。

    frames: [(pixels, w, h, x, y, delay_num, delay_den, dispose, blend)]
    default_image: 独立默认图 RGBA8（全画布尺寸）
    default_in_timeline: True 时默认图即首帧（fcTL 在 IDAT 前）
    """
    num_frames = len(frames) + (1 if default_in_timeline else 0)
    out = bytearray(b"\x89PNG\r\n\x1a\n")
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    out += _chunk(b"IHDR", ihdr)
    out += _chunk(b"acTL", struct.pack(">II", num_frames, plays))

    sequence = 0
    default_ihdr, default_idat = _image_chunks(
        png.encode_rgba8(width, height, default_image))
    if default_ihdr != ihdr:
        raise ValueError("默认图尺寸需与画布一致")

    if default_in_timeline:
        if not frames:
            raise ValueError("默认图参与动画时至少需要一帧")
        first = frames[0]
        (_p, fw, fh, fx, fy, dnum, dden, dispose, blend) = first
        if (fw, fh, fx, fy) != (width, height, 0, 0):
            raise ValueError("参与动画的默认图必须是全画布首帧")
        if bytes(_p) != bytes(default_image):
            raise ValueError("默认图参与动画时首帧像素必须与默认图一致")
        out += _fctl(sequence, fw, fh, fx, fy, dnum, dden,
                     dispose, blend)
        sequence += 1
        out += _chunk(b"IDAT", default_idat)
        rest = frames[1:]
    else:
        out += _chunk(b"IDAT", default_idat)
        rest = frames

    for (_p, fw, fh, fx, fy, dnum, dden, dispose, blend) in rest:
        out += _fctl(sequence, fw, fh, fx, fy, dnum, dden,
                     dispose, blend)
        sequence += 1
        # 校验帧图尺寸声明
        expected = fw * fh * 4
        if len(_p) != expected:
            raise ValueError("帧图像素长度与尺寸不符")
        _, frame_idat = _image_chunks(png.encode_rgba8(fw, fh, _p))
        out += _chunk(b"fdAT",
                      struct.pack(">I", sequence) + frame_idat)
        sequence += 1

    out += _chunk(b"IEND", b"")
    return bytes(out)
