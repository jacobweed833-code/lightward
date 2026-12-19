#!/usr/bin/env python3
"""Turns Midjourney drops in assets/_raw/<ID>.png into the final .webp files listed in ASSET_MANIFEST.md.

    python3 tools/process_art.py            # every raw file that has a manifest entry
    python3 tools/process_art.py L14 C05    # just these

Per entry: centre-crop to the manifest aspect, Lanczos resize, WebP q82 (metadata stripped).
Crew entries also get a *_cut.webp alpha cutout: the prompts ask for a plain flat background,
so the background is flood-filled from the border, then the mask is cleaned and feathered 2 px.
"""
import sys, pathlib
import numpy as np
import cv2
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / 'assets' / '_raw'

# ID: (output path under assets/, width, height, cutout?)
M = {
    'T01': ('table/T01.webp', 1920, 1080, False),
    'B01': ('board/B01.webp', 2400, 1600, False),
    **{f'C0{i}': (f'crew/{k}.webp', 600, 840, True) for i, k in
       enumerate(['isvane', 'gorrund', 'wennick', 'ezrun', 'sallow'], 1)},
    **{f'L{i:02d}': (f'loc/L{i:02d}.webp', 640, 480, False) for i in range(16)},   # 4:3 = the art window above the action panel
    'K-TEDDY': ('card/letter_rose.webp', 512, 384, False), 'K-DOLL': ('card/letter_violet.webp', 512, 384, False),
    'K-TRAIN': ('card/letter_ivory.webp', 512, 384, False), 'K-ROBOT': ('card/letter_teal.webp', 512, 384, False),
    'M01': ('card/mallsanta.webp', 768, 512, False),
    'A-NICE': ('card/advent_nice.webp', 512, 640, False), 'A-NAUGHTY': ('card/advent_naughty.webp', 512, 640, False),   # 4:5, fits the card's window
    **{f'P-{k.upper()}': (f'paper/{k}.webp', 512, 512, False) for k in ['rose', 'violet', 'ivory', 'teal']},
    # elf workers, one per player colour (stickers for the Elf meeples)
    **{f'E-ELF-{k}': (f'crew/elf_{k}.webp', 640, 800, True) for k in ['isvane', 'gorrund', 'wennick', 'ezrun', 'sallow']},
    # player board (one set shared by all five boards; the trim carries the player colour)
    'PB-ROOF': ('board/pb_roof.webp', 512, 512, False),     # seamless (--tile)
    'PB-BRICK': ('board/pb_brick.webp', 512, 512, False),   # seamless (--tile)
    'PB-SLEIGH': ('board/pb_sleigh.webp', 640, 800, True),  # cutout; Toy Sack chips sit on the sack
    # painted objects: one image per concept, used as the wooden piece and as the card/tile icon
    **{f'S-{k.upper()}': (f'stk/{k}.webp', 512, 512, True) for k in ['teddy', 'doll', 'train', 'robot', 'cookie', 'milk', 'wild', 'tree', 'bow', 'peek', 'bell', 'sled', 'bulb', 'belief', 'cheer', 'mall', 'mailbox', 'answer', 'presents', 'nice', 'naughty', 'clock', 'mail']},
}

# Outfit colour grade toward the player token, for art whose outfit came out off-palette.
# (OpenCV hue 0-180.) Pixels inside the source hue band with enough saturation get the token's hue and
# a scaled saturation; value (the painted shading) is kept, so the gouache texture survives.
GRADE = {
    'E-ELF-gorrund': dict(band=(78, 104), hue=103, sat=.62, val=1.12),   # teal -> Frost Blue #8DB4D2
    'E-ELF-sallow':  dict(band=(70, 100), hue=69,  sat=.55, val=1.0),    # teal-green -> Cardigan Sage #7FA48A
}
def grade(im, band, hue, sat, val):
    hsv = cv2.cvtColor(np.array(im), cv2.COLOR_RGB2HSV).astype(np.float32)
    m = (hsv[..., 0] >= band[0]) & (hsv[..., 0] <= band[1]) & (hsv[..., 1] > 55)
    hsv[..., 0][m] = hue
    hsv[..., 1][m] *= sat
    hsv[..., 2][m] = np.minimum(255, hsv[..., 2][m] * val)
    return Image.fromarray(cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2RGB))

def crop_to(im, w, h):
    W, H = im.size; r = w / h
    if W / H > r:
        nw = round(H * r); x = (W - nw) // 2; im = im.crop((x, 0, x + nw, H))
    else:
        nh = round(W / r); y = (H - nh) // 2; im = im.crop((0, y, W, y + nh))
    return im.resize((w, h), Image.LANCZOS)

_SESS = {}
# Per-image segmentation override: some backgrounds (C02's sunburst) fool the default union.
CUT_MODELS = {'C02': ('u2net',), 'S-COOKIE': ('u2net',), 'S-TREE': ('isnet-general-use',), 'S-TRAIN': ('u2net',), 'S-BELIEF': ('isnet-general-use',), 'S-NICE': ('isnet-general-use',), 'S-BULB': ('isnet-general-use',)}

# Cutouts that need holes filled and thin strokes (background rays) opened away.
CUT_FILL = {'S-TREE': -9, 'S-NICE': 25, 'S-BELIEF': 9, 'S-BULB': 9}   # id: opening kernel (px); negative = trim before filling holes

def fill_holes(fg, k=9):
    m = (fg > 127).astype(np.uint8) * 255
    se = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (abs(k), abs(k)))
    if k < 0: m = cv2.morphologyEx(m, cv2.MORPH_OPEN, se)
    h, w = m.shape; ff = m.copy(); mask = np.zeros((h + 2, w + 2), np.uint8)
    cv2.floodFill(ff, mask, (0, 0), 255)                                  # fill holes first...
    m = m | cv2.bitwise_not(ff)
    if k > 0: m = cv2.morphologyEx(m, cv2.MORPH_OPEN, se)                # ...then trim thin strokes
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    if n > 1: m = np.where(lab == 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA])), 255, 0).astype(np.uint8)
    return cv2.GaussianBlur(m, (3, 3), 0)

def cutout(rgb, models=('isnet-general-use', 'isnet-anime'), fill=0):
    """Alpha cutout. Uses rembg when installed: the union of two models' masks
    (isnet-general-use keeps thin parts such as runners and edges; isnet-anime keeps flat painted
    masses such as a burlap sack that the general model mistakes for paper). Falls back to a flood
    fill from the border, which only works on a truly plain background."""
    try:
        from rembg import remove, new_session
        masks = []
        for m in models:
            _SESS.setdefault(m, new_session(m))
            masks.append(np.array(remove(rgb, session=_SESS[m], only_mask=True, post_process_mask=True)))
        fg = np.maximum.reduce(masks).astype(np.uint8)
        n, lab, stats, _ = cv2.connectedComponentsWithStats((fg > 127).astype(np.uint8))   # drop small specks
        keep = np.zeros_like(fg)
        for k in range(1, n):
            if stats[k, cv2.CC_STAT_AREA] > 0.004 * fg.size:
                keep[lab == k] = 255
        fg = np.minimum(fg, cv2.dilate(keep, np.ones((5, 5), np.uint8)))
        if fill: fg = fill_holes(fg, fill)
        return Image.fromarray(np.dstack([np.array(rgb), fg]), 'RGBA')
    except ImportError:
        pass
    a = np.array(rgb)
    h, w = a.shape[:2]
    mask = np.zeros((h + 2, w + 2), np.uint8)
    flags = 4 | cv2.FLOODFILL_MASK_ONLY | cv2.FLOODFILL_FIXED_RANGE | (255 << 8)
    bgr = cv2.cvtColor(a, cv2.COLOR_RGB2BGR)
    for x, y in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (w // 2, 0), (w // 2, h - 1), (0, h // 2), (w - 1, h // 2)]:
        if mask[y + 1, x + 1] == 0:
            cv2.floodFill(bgr, mask, (x, y), 0, (14, 14, 14), (14, 14, 14), flags)
    fg = 255 - mask[1:-1, 1:-1]
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(fg)
    if n > 1:
        keep = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        fg = np.where(lab == keep, 255, 0).astype(np.uint8)
    fg = cv2.GaussianBlur(fg, (5, 5), 0)
    return Image.fromarray(np.dstack([a, fg]), 'RGBA')

def sticker(cut):
    """Vinyl sticker + matching wood blank from a cutout.
    Sticker: the figure with a white die-cut border and a faint grey cut line.
    Wood: the same outline grown by an even margin; the meeple is cut to this shape and painted in the
    player colour in CSS (mask). Both are cropped to the wood's box so they line up exactly."""
    a = np.array(cut)
    h, w = a.shape[:2]
    pad = int(w * .12)
    A = np.pad(a, ((pad, pad), (pad, pad), (0, 0)))
    alpha = A[..., 3]
    r = max(3, int(w * .028))
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    border = cv2.GaussianBlur(cv2.dilate((alpha > 40).astype(np.uint8) * 255, k), (5, 5), 0)
    edge = cv2.dilate(border, np.ones((3, 3), np.uint8))
    out = np.zeros_like(A)
    out[..., :3] = 160; out[..., 3] = (edge * .55).astype(np.uint8)
    white = border > 0
    out[white, :3] = (251, 246, 232); out[white, 3] = np.maximum(out[white, 3], border[white])
    fa = A[..., 3:4].astype(np.float32) / 255
    out[..., :3] = (A[..., :3] * fa + out[..., :3] * (1 - fa)).astype(np.uint8)
    out[..., 3] = np.maximum(out[..., 3], A[..., 3])
    rw = max(4, int(w * .045))                                                   # even wood margin
    kw = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * rw + 1, 2 * rw + 1))
    wood = cv2.GaussianBlur(cv2.morphologyEx(cv2.dilate((border > 60).astype(np.uint8) * 255, kw), cv2.MORPH_CLOSE, kw), (3, 3), 0)
    ys, xs = np.where(wood > 10)
    box = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
    W = np.zeros(wood.shape + (4,), np.uint8); W[..., :3] = 255; W[..., 3] = wood
    return Image.fromarray(out[box], 'RGBA'), Image.fromarray(W[box], 'RGBA')

def process(i):
    src = RAW / f'{i}.png'
    if i not in M: print(f'{i}: not in manifest, skipped'); return
    if not src.exists(): print(f'{i}: no {src.name} yet'); return
    rel, w, h, cut = M[i]
    out = ROOT / 'assets' / rel; out.parent.mkdir(parents=True, exist_ok=True)
    im = crop_to(Image.open(src).convert('RGB'), w, h)
    if i in GRADE: im = grade(im, **GRADE[i])
    im.save(out, 'WEBP', quality=82, method=6)
    msg = f'{i}: {rel} {w}x{h} {out.stat().st_size // 1024} KB'
    if cut:
        co = out.with_name(out.stem + '_cut.webp')
        c = cutout(im, CUT_MODELS.get(i, ('isnet-general-use', 'isnet-anime')), fill=CUT_FILL.get(i, 0)); c.save(co, 'WEBP', quality=82, method=6)
        msg += f' + {co.name} {co.stat().st_size // 1024} KB'
        if not i.startswith('PB-'):                                    # characters also get a vinyl sticker
            if i.startswith('S-'):                                    # objects: crop to the object first so the border scales with it
                bb = c.getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox(); c = c.crop(bb); c.thumbnail((440, 440), Image.LANCZOS)
            s_img, w_img = sticker(c)
            st = out.with_name(out.stem + '_sticker.webp'); s_img.save(st, 'WEBP', quality=85, method=6)
            wd = out.with_name(out.stem + '_wood.webp'); w_img.save(wd, 'WEBP', lossless=True)
            msg += f' + {st.name} + {wd.name}'
    print(msg)

if __name__ == '__main__':
    ids = sys.argv[1:] or sorted(p.stem for p in RAW.glob('*.png'))
    for i in ids: process(i)
