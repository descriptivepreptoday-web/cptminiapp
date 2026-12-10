#!/usr/bin/env python3
"""prepare-assets.py — CPT Mini App (Railway) asset preparation.

Turns the user's exact source files into web-ready transparent PNGs:

  mouse logo   ~/workspace/user/files/1000081765_8_yijk.png  -> public/assets/logo.png
  anger icon   ~/workspace/user/files/1000081739_6_6dgs.png  -> public/assets/anger.png
  avatar sheet ~/workspace/user/files/1000081719_4_rnfv.jpg  -> public/assets/avatars/dp-01..dp-16.png
  kitten       public/assets/kitten.png + kitten-awake.png   -> VERIFIED, never re-extracted;
                                                            this script only checks they exist.

White-background removal uses the GIMP "color to alpha" algorithm
(un-premultiplied against white), so anti-aliased edges stay smooth and the
red anger mark keeps its exact red. The mouse logo is forced to pure black
afterwards, because the CSS inverts it for the dark theme (black in light,
white in dark) — a coloured logo would invert wrong.

Avatar crops: the sheet is a 4x4 grid (736x920). Each face is located by
finding non-background pixels inside its cell, then a square crop centred
on the face (side = face size x 1.12) is taken and resized to 256x256.
Row-major order: top-left face = dp-01, bottom-right = dp-16.

Run:  python3 scripts/prepare-assets.py
Idempotent: safe to re-run; outputs are overwritten.
"""
import os
import shutil
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
USER_FILES = os.path.expanduser('~/workspace/user/files')
ASSETS = os.path.join(ROOT, 'public', 'assets')
AVATARS = os.path.join(ASSETS, 'avatars')

LOGO_SRC = os.path.join(USER_FILES, '1000081765_8_yijk.png')
ANGER_SRC = os.path.join(USER_FILES, '1000081739_6_6dgs.png')
SHEET_SRC = os.path.join(USER_FILES, '1000081719_4_rnfv.jpg')
KITTEN = ['kitten.png', 'kitten-awake.png']


def white_to_transparent(path, force_black=False):
    """Remove a white background (GIMP color-to-alpha against white)."""
    im = Image.open(path).convert('RGB')
    arr = np.asarray(im).astype(np.float32)  # H x W x 3
    # alpha = 255 - min channel (the most saturated channel carries the ink)
    alpha = 255.0 - arr.min(axis=2)
    # Un-premultiply to recover the true foreground colour.
    a = np.maximum(alpha, 1.0)
    fg = (arr - (255.0 - alpha)[..., None]) / (a / 255.0)[..., None]
    fg = np.clip(fg, 0, 255)
    if force_black:
        fg[:] = 0.0
    out = np.dstack([fg, alpha]).astype(np.uint8)
    img = Image.fromarray(out, 'RGBA')
    # Trim fully-transparent borders (keep 4px padding).
    bbox = img.getchannel('A').getbbox()
    if bbox:
        pad = 4
        img = img.crop((
            max(0, bbox[0] - pad), max(0, bbox[1] - pad),
            min(img.width, bbox[2] + pad), min(img.height, bbox[3] + pad),
        ))
    return img


def _bands(mask1d, min_gap=12):
    """Contiguous True runs in a 1-D mask, merging runs split by < min_gap."""
    idx = np.nonzero(mask1d)[0]
    if len(idx) == 0:
        return []
    bands, start, prev = [], idx[0], idx[0]
    for i in idx[1:]:
        if i - prev > min_gap:
            bands.append((start, prev))
            start = i
        prev = i
    bands.append((start, prev))
    return bands


def make_avatars(sheet_path, out_dir):
    """Crop the 16 faces from the sheet into 256x256 circular-ready PNGs.

    The faces do NOT sit on an exact quarter grid (headgear crosses the
    quarter lines), so row/column bands are found from the ink projection
    itself, then each face is cropped square around its own ink bbox.
    """
    im = Image.open(sheet_path).convert('RGB')
    w, h = im.size
    arr = np.asarray(im).astype(np.int16)
    # Background cream ~ (246, 232, 216). A pixel is "ink" if it differs
    # from the sheet's corner colour by a clear margin on any channel.
    bg = np.median(np.concatenate([
        arr[:8, :8].reshape(-1, 3), arr[:8, -8:].reshape(-1, 3),
        arr[-8:, :8].reshape(-1, 3), arr[-8:, -8:].reshape(-1, 3),
    ]), axis=0)
    ink = (np.abs(arr - bg).max(axis=2) > 28)
    row_bands = _bands(ink.any(axis=1))
    col_bands = _bands(ink.any(axis=0))
    if len(row_bands) != 4 or len(col_bands) != 4:
        raise SystemExit(f'avatar sheet: found {len(row_bands)} rows x {len(col_bands)} cols, expected 4x4')
    made = []
    for r, (ry0, ry1) in enumerate(row_bands):
        for c, (cx0, cx1) in enumerate(col_bands):
            cell = ink[ry0:ry1 + 1, cx0:cx1 + 1]
            ys, xs = np.nonzero(cell)
            if len(xs) == 0:
                raise SystemExit(f'avatar cell r{r} c{c}: no face found')
            fx0, fx1 = xs.min() + cx0, xs.max() + cx0
            fy0, fy1 = ys.min() + ry0, ys.max() + ry0
            cx, cy = (fx0 + fx1) / 2, (fy0 + fy1) / 2
            side = max(fx1 - fx0, fy1 - fy0) * 1.12
            side = min(side, w, h)
            left = int(round(cx - side / 2))
            top = int(round(cy - side / 2))
            left = max(0, min(left, w - int(side)))
            top = max(0, min(top, h - int(side)))
            side = int(round(side))
            crop = im.crop((left, top, left + side, top + side))
            crop = crop.resize((256, 256), Image.LANCZOS)
            name = f'dp-{r * 4 + c + 1:02d}.png'
            crop.save(os.path.join(out_dir, name))
            made.append(name)
    return made


def main():
    os.makedirs(AVATARS, exist_ok=True)

    # 1. Mouse logo (pure black, transparent background).
    logo = white_to_transparent(LOGO_SRC, force_black=True)
    logo.save(os.path.join(ASSETS, 'logo.png'))
    print(f'logo.png: {logo.size} RGBA (black mouse, transparent bg)')

    # 2. Anger icon (exact red preserved, transparent background).
    anger = white_to_transparent(ANGER_SRC)
    anger.save(os.path.join(ASSETS, 'anger.png'))
    print(f'anger.png: {anger.size} RGBA (exact red, transparent bg)')

    # 3. Avatar crops dp-01..dp-16.
    made = make_avatars(SHEET_SRC, AVATARS)
    print(f'avatars: {len(made)} crops -> {AVATARS} ({", ".join(made)})')

    # 4. Kitten — VERIFIED files already in public/assets/. Never re-extract:
    # an earlier flood-fill extraction leaked holes into the white fur.
    for name in KITTEN:
        p = os.path.join(ASSETS, name)
        if not os.path.exists(p):
            print(f'ERROR: {name} is MISSING from public/assets/ — restore the verified file; do NOT re-extract the kitten.', file=sys.stderr)
            sys.exit(1)
        k = Image.open(p)
        if k.mode != 'RGBA' or k.size != (736, 736):
            print(f'WARNING: {name} is {k.size} {k.mode} (expected 736x736 RGBA) — check it is the verified file.', file=sys.stderr)
        else:
            print(f'{name}: present, verified 736x736 RGBA (not re-extracted)')
    print('done.')


if __name__ == '__main__':
    main()
