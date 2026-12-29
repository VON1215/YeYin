#!/usr/bin/env python3
"""Generate the three light TXT default book-cover textures for N79.

The covers are deterministic derivatives of the existing cloth cover:
the original photograph supplies the linen weave, binding and spine shading,
which are remapped to a light low-saturation palette and finished with a very
quiet tone-on-tone motif.  Titles are NOT baked into the texture; the app
draws every book title with ArkUI Text so long names can wrap and shrink.

Usage:
  python assets/generate_txt_light_covers.py
  python assets/generate_txt_light_covers.py --preview-dir <dir>

Requires Pillow + numpy (already used by the project's asset tooling).
"""
from __future__ import annotations

import argparse
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
MEDIA = ROOT / "entry" / "src" / "main" / "resources" / "base" / "media"
SOURCE = MEDIA / "book_cloth_blue.jpg"
OUT_WIDTH, OUT_HEIGHT = 640, 928
SCALE = 2
WORK_WIDTH, WORK_HEIGHT = OUT_WIDTH * SCALE, OUT_HEIGHT * SCALE

# Mid-cloth colours (before the photograph's weave/shading factor is applied).
# Final average cover colours are approximately:
#   moss #D7E5CC, oat #EDE3CF, mist #D7E6E6.
TONES = (
    {
        "key": "moss",
        "name": "苔笺",
        "asset": "book_txt_moss_v1.jpg",
        "base": (222, 236, 212),
        "background": "#D6E2D1",
        "ink": "#304438",
        "motif": (130, 159, 128),
        "motif_alpha": 0.27,
        "highlight": 0.11,
    },
    {
        "key": "oat",
        "name": "米笺",
        "asset": "book_txt_oat_v1.jpg",
        "base": (246, 235, 213),
        "background": "#EDE2CC",
        "ink": "#473D31",
        "motif": (171, 145, 106),
        "motif_alpha": 0.31,
        "highlight": 0.11,
    },
    {
        "key": "mist",
        "name": "雾笺",
        "asset": "book_txt_mist_v1.jpg",
        "base": (222, 237, 238),
        "background": "#D7E3E4",
        "ink": "#30464C",
        "motif": (112, 145, 153),
        "motif_alpha": 0.26,
        "highlight": 0.11,
    },
)


def _bezier(p0, p1, p2, p3, steps=36):
    points = []
    for index in range(steps + 1):
        t = index / steps
        mt = 1.0 - t
        x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
        y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
        points.append((x, y))
    return points


def _leaf(draw: ImageDraw.ImageDraw, x, y, length, width, angle, fill=255):
    """A small pointed leaf, drawn as two mirrored quadratic curves."""
    cos_a, sin_a = math.cos(angle), math.sin(angle)
    upper = []
    lower = []
    for index in range(25):
        t = index / 24
        along = length * t
        half = width * 0.5 * math.sin(math.pi * t) ** 0.82
        px = x + cos_a * along - sin_a * half
        py = y + sin_a * along + cos_a * half
        upper.append((px, py))
        qx = x + cos_a * along + sin_a * half
        qy = y + sin_a * along - cos_a * half
        lower.append((qx, qy))
    draw.polygon(upper + lower[::-1], fill=fill)


def draw_moss(draw: ImageDraw.ImageDraw, w: int, h: int):
    """苔笺：一枝低垂的叶轴，少量露珠，安静地落在右下留白处。"""
    p0, p1, p2, p3 = (0.905, 0.952), (0.80, 0.925), (0.735, 0.875), (0.69, 0.785)
    stem = _bezier(p0, p1, p2, p3, 44)
    draw.line([(x * w, y * h) for x, y in stem], fill=255, width=max(2, int(w * 0.0036)), joint="curve")
    leaf_specs = (
        (0.86, -1.98, 0.072, 0.031),
        (0.775, -0.92, 0.078, 0.032),
        (0.705, -2.05, 0.070, 0.029),
        (0.635, -0.90, 0.066, 0.027),
        (0.565, -2.06, 0.060, 0.026),
        (0.50, -0.95, 0.058, 0.025),
        (0.34, -2.16, 0.052, 0.023),
        (0.275, -0.82, 0.048, 0.022),
    )
    for t, angle, length, width in leaf_specs:
        index = min(len(stem) - 1, max(0, int(t * (len(stem) - 1))))
        x, y = stem[index]
        _leaf(draw, x * w, y * h, length * w, width * w, angle)
    # Three quiet dew dots near the sprig.
    for dx, dy, radius in ((0.745, 0.803, 0.0046), (0.775, 0.786, 0.0033), (0.806, 0.806, 0.0028)):
        rx, ry = radius * w, radius * w
        draw.ellipse((dx * w - rx, dy * h - ry, dx * w + rx, dy * h + ry), fill=255)


def draw_oat(draw: ImageDraw.ImageDraw, w: int, h: int):
    """米笺：一扇纸雕拱窗与初升的圆日，像翻开的旧书页。"""
    base_y = 0.905
    cx = 0.5
    line_width = max(2, int(w * 0.0038))
    for radius in (0.178, 0.132):
        box = ((cx - radius) * w, (base_y - radius * w / h) * h, (cx + radius) * w, (base_y + radius * w / h) * h)
        draw.arc(box, start=180, end=360, fill=255, width=line_width)
        # Short sill lines extending outward keep the mark from looking like a UI icon.
        y = base_y * h
        draw.line(((cx - radius) * w, y, (cx - radius * 1.10) * w, y), fill=255, width=line_width)
        draw.line(((cx + radius) * w, y, (cx + radius * 1.10) * w, y), fill=255, width=line_width)
    # Small sun inside the arch.
    sx, sy, radius = 0.5 * w, (base_y - 0.075) * h, 0.026 * w
    draw.ellipse((sx - radius, sy - radius, sx + radius, sy + radius), fill=255)
    # A faint horizon rule grounds the arch.
    draw.line((0.27 * w, (base_y + 0.022) * h, 0.73 * w, (base_y + 0.022) * h), fill=255, width=max(2, int(w * 0.0025)))


def draw_mist(draw: ImageDraw.ImageDraw, w: int, h: int):
    """雾笺：一轮淡月与三道水纹，低低地铺在湖蓝布面上。"""
    # Moon / soft sun at upper right, safely away from the title's central block.
    mx, my, radius = 0.80 * w, 0.178 * h, 0.046 * w
    draw.ellipse((mx - radius, my - radius, mx + radius, my + radius), fill=255)
    # Three water lines, gently curved and tapering at both ends.
    for index, (baseline, amplitude, phase) in enumerate(((0.805, 0.010, 0.0), (0.842, 0.013, 0.6), (0.879, 0.016, 1.2))):
        points = []
        count = 120
        for step in range(count + 1):
            t = step / count
            x = 0.14 + 0.72 * t
            y = baseline + amplitude * math.sin(2 * math.pi * (t * (1.35 + index * 0.25)) + phase)
            points.append((x * w, y * h))
        draw.line(points, fill=255, width=max(2, int(w * 0.0034)), joint="curve")


MOTIFS = {"moss": draw_moss, "oat": draw_oat, "mist": draw_mist}


def _lighting_field():
    source = Image.open(SOURCE).convert("L").resize((WORK_WIDTH, WORK_HEIGHT), Image.Resampling.LANCZOS)
    values = np.asarray(source, dtype=np.float32)
    p2, p98 = np.percentile(values, [2.0, 98.0])
    normalized = np.clip((values - p2) / (p98 - p2), 0.0, 1.0)
    # Compress the photograph's dark shading so the cover reads as light cloth,
    # while retaining the woven grain, binding edge and the pressed frame.
    factor = 0.875 + 0.225 * normalized
    # Extremely soft top-to-bottom lift keeps the palette from looking flat.
    y = np.linspace(0.0, 1.0, WORK_HEIGHT, dtype=np.float32)[:, None]
    factor = factor + 0.012 * (1.0 - y)
    return factor


def _mask_for(tone):
    layer = Image.new("L", (WORK_WIDTH, WORK_HEIGHT), 0)
    draw = ImageDraw.Draw(layer)
    MOTIFS[tone["key"]](draw, WORK_WIDTH, WORK_HEIGHT)
    return np.asarray(layer.resize((OUT_WIDTH, OUT_HEIGHT), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0


def render_cover(tone, lighting, motif_mask):
    source = Image.open(SOURCE).convert("RGB").resize((WORK_WIDTH, WORK_HEIGHT), Image.Resampling.LANCZOS)
    # Drop the blue chroma completely: only luminance detail is carried over.
    gray = source.convert("L").resize((OUT_WIDTH, OUT_HEIGHT), Image.Resampling.LANCZOS)
    grain = np.asarray(gray, dtype=np.float32) / 255.0
    grain = grain - np.asarray(Image.fromarray(np.uint8(grain * 255)).filter(ImageFilter.GaussianBlur(14)), dtype=np.float32) / 255.0
    # Downsample the lighting field after the full-resolution remap so both
    # the coarse binding shadow and the fine weave survive at display sizes.
    down = Image.fromarray(np.uint8(np.clip(lighting / 1.12, 0, 1) * 255)).resize((OUT_WIDTH, OUT_HEIGHT), Image.Resampling.LANCZOS)
    factor = np.asarray(down, dtype=np.float32) / 255.0 * 1.12
    # A touch of extra fine grain restores the tactile paper-cloth feel after
    # converting the original blue linen into a much lighter value range.
    factor = factor + grain * 0.10
    base = np.array(tone["base"], dtype=np.float32)
    rgb = base[None, None, :] * factor[..., None]

    # Letterpress motif: a darker ink pass and a one-pixel offset highlight.
    alpha = tone["motif_alpha"] * motif_mask
    ink = np.array(tone["motif"], dtype=np.float32)
    rgb = rgb * (1.0 - alpha[..., None]) + ink[None, None, :] * alpha[..., None]
    lifted = np.roll(motif_mask, (-1, -1), axis=(0, 1))
    rgb = rgb + (255.0 - rgb) * (tone["highlight"] * np.clip(lifted * 0.85, 0.0, 1.0))[..., None]

    rgb = np.clip(rgb, 0.0, 255.0).astype(np.uint8)
    return Image.fromarray(rgb, "RGB")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview-dir", default="", help="Optional directory for a plain 3-up asset preview.")
    args = parser.parse_args()

    if not SOURCE.exists():
        raise SystemExit(f"Missing source cloth texture: {SOURCE}")
    lighting = _lighting_field()
    previews = []
    for tone in TONES:
        mask = _mask_for(tone)
        cover = render_cover(tone, lighting, mask)
        out = MEDIA / tone["asset"]
        cover.save(out, "JPEG", quality=78, optimize=True, subsampling=1)
        previews.append(cover)
        print(f"{tone['key']}: {out} ({out.stat().st_size:,} bytes)")

    if args.preview_dir:
        folder = Path(args.preview_dir)
        folder.mkdir(parents=True, exist_ok=True)
        sheet = Image.new("RGB", (OUT_WIDTH * 3 + 80, OUT_HEIGHT + 80), (250, 249, 245))
        for index, cover in enumerate(previews):
            sheet.paste(cover, (20 + index * (OUT_WIDTH + 20), 40))
        sheet.save(folder / "N79-txt-light-covers-assets.png", optimize=True)
        print(f"preview: {folder / 'N79-txt-light-covers-assets.png'}")


if __name__ == "__main__":
    main()
