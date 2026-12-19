# Feather the Midjourney scenery into one board background (3600x2400 board, composed at 3/4 scale)
import numpy as np, cv2
S = 0.75; W, H = int(3600*S), int(2400*S)
def load(p): return cv2.imread(p).astype(np.float32)
def ss(x): x = np.clip(x, 0, 1); return x*x*(3-2*x)
base = cv2.resize(load('/tmp/mj/sky2.png'), (W, H), interpolation=cv2.INTER_CUBIC)
def place(img, x, y, w, h, fl=.25, fr=.25, ft=.25, fb=.25, flip=False, alpha=1.0, radial=None, match=.6, detail=0):
    global base
    im = cv2.resize(img, (int(w*S), int(h*S)), interpolation=cv2.INTER_CUBIC)
    if flip: im = im[:, ::-1]
    hh, ww = im.shape[:2]
    X0, Y0 = int(x*S), int(y*S)
    ref = base[max(Y0,0):min(Y0+hh,H), max(X0,0):min(X0+ww,W)]
    if match and ref.size:   # pull the layer's colour toward the sky beneath it (Lab mean/std transfer, partial)
        a = cv2.cvtColor(np.clip(im,0,255).astype(np.uint8), cv2.COLOR_BGR2LAB).astype(np.float32); r = cv2.cvtColor(np.clip(ref,0,255).astype(np.uint8), cv2.COLOR_BGR2LAB).astype(np.float32)
        for c in (1, 2):
            t = (a[..., c] - a[..., c].mean()) / (a[..., c].std() + 1e-3) * r[..., c].std() + r[..., c].mean()
            a[..., c] = a[..., c] * (1 - match) + t * match
        im = cv2.cvtColor(np.clip(a,0,255).astype(np.uint8), cv2.COLOR_LAB2BGR).astype(np.float32)
    u = np.linspace(0, 1, ww)[None, :]; v = np.linspace(0, 1, hh)[:, None]
    m = (ss(u/fl) if fl else 1) * (ss((1-u)/fr) if fr else 1) * (ss(v/ft) if ft else 1) * (ss((1-v)/fb) if fb else 1)
    if radial:
        cx, cy, rx, ry = radial; d = np.sqrt(((u-cx)/rx)**2 + ((v-cy)/ry)**2); m = m * ss((1-d)/.45)
    m = (np.broadcast_to(m, (hh, ww)) * alpha)[..., None]
    X, Y = int(x*S), int(y*S)
    x0, y0, x1, y1 = max(X, 0), max(Y, 0), min(X+ww, W), min(Y+hh, H)
    sub = im[y0-Y:y1-Y, x0-X:x1-X]; mm = m[y0-Y:y1-Y, x0-X:x1-X]
    tgt = base[y0:y1, x0:x1]
    if detail:   # keep the sky's own broad tone; bring in only the layer's shapes (no halo round the subject)
        k = int(detail*S) | 1
        sub = sub - cv2.GaussianBlur(sub, (0, 0), detail*S) + cv2.GaussianBlur(tgt, (0, 0), detail*S)
    base[y0:y1, x0:x1] = tgt*(1-mm) + sub*mm
D = '/tmp/mj2/'
place(load(D+'mtn0.png'), -100, 520, 3800, 950, fl=0, fr=0, ft=.35, fb=.4, alpha=.9)
place(load(D+'pano3.png'), -150, 1120, 3900, 1310, fl=0, fr=0, ft=.3, fb=0)
place(load(D+'pine2.png'), -60, 420, 720, 1440, fl=0, fr=0, ft=0, fb=0, alpha=.95, radial=(.4, .5, .62, .55), detail=120)
place(load(D+'pine0.png'), 2960, 520, 700, 1400, fl=0, fr=0, ft=0, fb=0, flip=True, alpha=.95, radial=(.6, .5, .62, .55), detail=120)
place(load(D+'post1.png'), 120, 1520, 1300, 870, radial=(.72, .58, .42, .47), match=.35, detail=90)
place(load(D+'store3.png'), 2150, 1560, 1260, 840, radial=(.27, .55, .4, .47), match=.35, detail=90)
out = np.clip(base, 0, 255).astype(np.uint8)
cv2.imwrite('/home/claude/lightward/assets/board/BOARD_BG.webp', out, [cv2.IMWRITE_WEBP_QUALITY, 80])
cv2.imwrite('/home/claude/art/preview.jpg', cv2.resize(out, (1350, 900)), [cv2.IMWRITE_JPEG_QUALITY, 85])
