"""非隔行八位 sRGB RGBA APNG 读取器。

默认图是否参与动画完全按文件本身判定：
首个 fcTL 出现在 IDAT 之前则默认图就是第一帧；
出现在 IDAT 之后则默认图独立于时间轴。
"""

import struct
import zlib
from dataclasses import dataclass

from . import png


class ApngError(ValueError):
    """APNG 数据不符合本流水线约定。"""


@dataclass(frozen=True)
class FrameControl:
    sequence: int
    width: int
    height: int
    x_offset: int
    y_offset: int
    delay_num: int
    delay_den: int
    dispose: int       # 0=NONE 1=BACKGROUND 2=PREVIOUS
    blend: int         # 0=SOURCE 1=OVER


@dataclass(frozen=True)
class RawFrame:
    control: FrameControl
    width: int          # 帧图自身尺寸
    height: int
    pixels: bytes       # RGBA8，帧图自身尺寸
    is_default_image: bool


@dataclass(frozen=True)
class ApngDocument:
    width: int
    height: int
    plays: int
    default_in_timeline: bool
    frames: tuple


def _parse_fctl(body):
    (sequence, width, height, x_off, y_off,
     delay_num, delay_den, dispose, blend) = struct.unpack(">IIIIIHHBB", body)
    if width <= 0 or height <= 0:
        raise ApngError("fcTL 帧尺寸必须为正")
    if dispose not in (0, 1, 2):
        raise ApngError(f"未知处置方式: {dispose}")
    if blend not in (0, 1):
        raise ApngError(f"未知合成方式: {blend}")
    # 分母为零时按 APNG 规范当作 100；分子为零会导致非正停留时长
    if delay_den == 0:
        delay_den = 100
    if delay_num <= 0:
        raise ApngError("每帧必须有正停留时长")
    return FrameControl(sequence, width, height, x_off, y_off,
                        delay_num, delay_den, dispose, blend)


def read_apng(data):
    """解析 APNG 字节，返回 ApngDocument。"""
    canvas_w = canvas_h = None
    plays = 0
    first_fctl_before_idat = None
    pending_control = None
    raw_frames = []

    # 每张帧图（默认图或 fdAT 序列）各自累积 PNG 数据块
    image_idat = None
    image_is_default = False
    image_fctl = None
    saw_idat = False

    def flush_image():
        nonlocal image_idat, image_is_default, image_fctl
        if image_idat is None:
            return
        if image_fctl is None:
            # 独立于时间轴的默认图：不属于任何动画帧，直接丢弃像素
            if not image_is_default:
                raise ApngError("帧图缺少对应 fcTL")
            image_idat = None
            return
        # PNG 规范：同一图像的 IDAT 分片拼接后是一条完整 zlib 流
        try:
            merged = zlib.decompress(bytes(image_idat))
        except zlib.error as exc:
            raise ApngError(f"帧图压缩数据损坏: {exc}") from exc
        merged_idat = zlib.compress(merged)
        # 帧图尺寸由 fcTL 决定，可能小于画布；IHDR 其余字段保持一致
        frame_ihdr = struct.pack(
            ">IIBBBBB", image_fctl.width, image_fctl.height, 8, 6, 0, 0, 0)
        png_bytes = b"".join((
            b"\x89PNG\r\n\x1a\n",
            png._chunk(b"IHDR", frame_ihdr),
            png._chunk(b"IDAT", merged_idat),
            png._chunk(b"IEND", b""),
        ))
        fw, fh, pixels = png.decode_rgba8(png_bytes)
        if (fw, fh) != (image_fctl.width, image_fctl.height):
            raise ApngError("帧图尺寸与 fcTL 声明不一致")
        if not (0 <= image_fctl.x_offset and 0 <= image_fctl.y_offset
                and image_fctl.x_offset + fw <= canvas_w
                and image_fctl.y_offset + fh <= canvas_h):
            raise ApngError("帧区域超出画布")
        raw_frames.append(RawFrame(image_fctl, fw, fh, pixels,
                                   image_is_default))
        image_idat = None
        image_fctl = None

    for ctype, body in png._iter_chunks(data):
        if ctype == b"IHDR":
            (canvas_w, canvas_h, bit_depth, color_type, _comp,
             _filt, interlace) = struct.unpack(">IIBBBBB", body)
            if bit_depth != 8 or color_type != 6 or interlace != 0:
                raise ApngError("只接受非隔行八位 RGBA APNG")
        elif ctype == b"acTL":
            num_frames, plays = struct.unpack(">II", body)
            if num_frames <= 0:
                raise ApngError("acTL 帧数必须为正")
        elif ctype == b"fcTL":
            flush_image()
            control = _parse_fctl(body)
            pending_control = control
            if first_fctl_before_idat is None:
                first_fctl_before_idat = not saw_idat
            if control.width > canvas_w or control.height > canvas_h:
                raise ApngError("fcTL 区域超出画布")
        elif ctype == b"IDAT":
            if not saw_idat:
                # 默认图开始：它前面的 fcTL（若有）即属于它
                image_idat = bytearray()
                image_is_default = True
                image_fctl = pending_control
                saw_idat = True
            if image_idat is not None and image_is_default:
                image_idat.extend(body)
        elif ctype == b"fdAT":
            # fdAT 主体前四字节是帧序号，其余与 IDAT 主体一致
            if pending_control is None:
                raise ApngError("fdAT 缺少对应 fcTL")
            if image_idat is None or image_is_default:
                flush_image()
                image_idat = bytearray()
                image_is_default = False
                image_fctl = pending_control
            image_idat.extend(body[4:])
        elif ctype == b"IEND":
            break
    flush_image()

    if canvas_w is None:
        raise ApngError("缺少 IHDR")
    if first_fctl_before_idat is None:
        raise ApngError("不是 APNG：缺少 fcTL")
    if not raw_frames:
        raise ApngError("APNG 没有任何动画帧")

    # 校验序号单调连续：fcTL 与 fdAT 共用序号空间。
    # 默认图（若在时间轴上）只有 fcTL，占一个序号；
    # 后续每帧由 fcTL + 至少一个 fdAT 组成，占两个序号。
    expected_seq = raw_frames[0].control.sequence
    for index, frame in enumerate(raw_frames):
        if frame.control.sequence != expected_seq:
            raise ApngError("APNG 帧序号不连续")
        expected_seq += 1
        if not frame.is_default_image:
            expected_seq += 1

    return ApngDocument(
        canvas_w, canvas_h, plays,
        default_in_timeline=bool(first_fctl_before_idat),
        frames=tuple(raw_frames),
    )
