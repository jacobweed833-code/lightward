#!/usr/bin/env python3
"""Player-coloured stickers for the painted wooden player pieces (sled, tree, bow, peek, cheer, belief).
The source stickers are printed in cherry red; for each player except Mrs. Claus (whose colour is cherry) the
red inks are moved to that player's token colour. Hue is replaced, saturation and value are scaled toward the
token, and the painted shading is kept. Writes assets/stk/<piece>_<key>_sticker.webp.
Run: python3 tools/recolor_pieces.py"""
import pathlib, numpy as np, cv2
from PIL import Image
ROOT = pathlib.Path(__file__).resolve().parent.parent
PIECES = ['sled', 'tree', 'bow', 'peek', 'cheer', 'belief']
# token colours from theme/tokens.css (--player-*)
TOKENS = {'gorrund': '#8DB4D2', 'wennick': '#E0A526', 'ezrun': '#24272C', 'sallow': '#7FA48A'}
def hsv_of(hexc):
    rgb = np.uint8([[[int(hexc[i:i + 2], 16) for i in (1, 3, 5)]]])
    return cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)[0, 0].astype(np.float32)
for piece in PIECES:
    src = Image.open(ROOT / f'assets/stk/{piece}_sticker.webp').convert('RGBA')
    rgb = np.array(src)[..., :3]; alpha = np.array(src)[..., 3]
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
    red = ((hsv[..., 0] <= 9) | (hsv[..., 0] >= 168)) & (hsv[..., 1] > 70) & (hsv[..., 2] > 60)
    sref = np.median(hsv[..., 1][red]) if red.any() else 200; vref = np.median(hsv[..., 2][red]) if red.any() else 200
    for key, hexc in TOKENS.items():
        th, ts, tv = hsv_of(hexc); out = hsv.copy()
        out[..., 0][red] = th
        out[..., 1][red] = np.clip(hsv[..., 1][red] * (ts / sref), 0, 255)
        out[..., 2][red] = np.clip(hsv[..., 2][red] * (max(tv, 70) / vref), 0, 255)
        img = cv2.cvtColor(out.astype(np.uint8), cv2.COLOR_HSV2RGB)
        Image.fromarray(np.dstack([img, alpha])).save(ROOT / f'assets/stk/{piece}_{key}_sticker.webp', quality=86, method=6)
    print(piece, int(red.sum()), 'red px recoloured')
