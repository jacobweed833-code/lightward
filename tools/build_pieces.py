#!/usr/bin/env python3
"""Builds theme/pieces.svg: recolourable board pieces.

Colour comes only from custom properties set on the <use> (or an ancestor):
  --pc   player colour (pieces)        --toy / --toy-ink   toy colour (discs)
  --pk   keyline colour (default ink; the Ink player can set it to paper on dark ground)
Every solid shape carries the 1.5 px ink keyline (non-scaling), per DESIGN_TOKENS rule 3.
Toy discs reference toy icons by id, so icons.svg must be in the same document.
"""
import math, pathlib, re

INK, PAPER = '#24272C', '#FBF6E8'

def f(n): return f'{n:.2f}'.rstrip('0').rstrip('.')
def star(cx, cy, ro, ri, n, rot=-90):
    return ' '.join(f'{f(cx + (ro if i % 2 == 0 else ri)*math.cos(math.radians(rot + i*180/n)))},'
                    f'{f(cy + (ro if i % 2 == 0 else ri)*math.sin(math.radians(rot + i*180/n)))}' for i in range(2*n))
def C(cx, cy, r, c='f', t=''): return f'<circle class="{c}" cx="{f(cx)}" cy="{f(cy)}" r="{f(r)}"{t}/>'
def E(cx, cy, rx, ry, c='f', t=''): return f'<ellipse class="{c}" cx="{f(cx)}" cy="{f(cy)}" rx="{f(rx)}" ry="{f(ry)}"{t}/>'
def R(x, y, w, h, rx=0, c='f', t=''): return f'<rect class="{c}" x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" rx="{f(rx)}"{t}/>'
def P(d, c='f', t=''): return f'<path class="{c}" d="{d}"{t}/>'
def G(pts, c='f', t=''): return f'<polygon class="{c}" points="{pts}"{t}/>'

S = {}   # id -> (viewBox, body)

# ---- PLAYER PIECES: painted wooden tokens with silkscreened features (18 Dec) ----
# Each piece = one wooden silhouette (union of plain shapes, no classes, so it takes its fill from the <use>)
# drawn as: darker side edge (thickness) -> face in the player colour -> faint grain -> soft bevel,
# then flat one-ink silkscreen detail in var(--pc-print) (cream on dark pieces, ink on light ones; set in tokens.css).
SIL = {}       # silhouette id -> shapes; emitted once into the sprite's <defs>

def thick(pts, w):
    """Polyline -> filled polygon of width w (for antlers, runners): offsets along averaged normals."""
    L, Rr = [], []
    for k, (x, y) in enumerate(pts):
        a = pts[max(k - 1, 0)]; b = pts[min(k + 1, len(pts) - 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]; n = math.hypot(dx, dy) or 1
        nx, ny = -dy / n * w / 2, dx / n * w / 2
        L.append((x + nx, y + ny)); Rr.append((x - nx, y - ny))
    return ' '.join(f'{f(x)},{f(y)}' for x, y in L + Rr[::-1])

def s_(shape):   # strip the class so the shape inherits its fill from the <use>
    return re.sub(r' class="[^"]*"', '', shape)

def wood(key, vb, sil, prints, dx=1.1, dy=1.9):
    SIL[f'sil-{key}'] = s_(sil)
    h = f'#sil-{key}'
    body = (f'<use href="{h}" class="edgeK" transform="translate({dx} {dy})"/>'
            f'<use href="{h}" class="edge" transform="translate({dx} {dy})"/>'
            f'<use href="{h}" class="faceK"/><use href="{h}" class="face"/>'
            f'<rect class="grain" x="-2" y="-2" width="60" height="60" mask="url(#m-{key})"/>'
            f'<g class="print">{prints}</g>')
    S[key] = (vb, body)

# crew meeples (viewBox 42 x 50; base at y 46)
wood('meeple-isvane', '0 0 42 50',                 # Mrs. Claus: bun + apron
    C(20, 4.6, 3.6) + C(20, 12, 6.4) +
    P('M20 17.5 C27.5 17.5 29.5 22 31.5 28 L35.5 43.5 Q36 46 33.5 46 H6.5 Q4 46 4.5 43.5 L8.5 28 C10.5 22 12.5 17.5 20 17.5Z'),
    P('M14.5 25 H25.5 L27.5 42 Q27.6 43.2 26.4 43.2 H13.6 Q12.4 43.2 12.5 42Z', 'pp') +
    P('M13.6 26.5 L9.5 29 M26.4 26.5 L30.5 29', 'pl') +
    C(17.7, 12.2, 1.9, 'pl', ' style="stroke-width:.85"') + C(22.3, 12.2, 1.9, 'pl', ' style="stroke-width:.85"') + P('M19.6 12 H20.4', 'pl', ' style="stroke-width:.85"') +
    C(17.7, 12.2, .75, 'pp') + C(22.3, 12.2, .75, 'pp') + P('M18 15.6 Q20 16.8 22 15.6', 'pl', ' style="stroke-width:.8"'))
wood('meeple-gorrund', '0 0 42 50',                # The Snowman: three balls + top hat
    C(20, 36.5, 9.5) + C(20, 22.5, 7.2) + C(20, 12.6, 5.6) + R(12.2, 6.2, 15.6, 2.8, 1.2) + R(14.8, 2.2, 10.4, 4.6, 1),
    R(12.2, 6.2, 15.6, 2.8, 1.2, 'pp') + R(14.8, 2.2, 10.4, 3.4, 1, 'pp') +
    C(17.8, 11.8, .9, 'pp') + C(22.2, 11.8, .9, 'pp') + P('M20 13.4 L25.2 14.6 L20 15.2Z', 'pp') +
    P('M13.5 19.6 Q20 22.4 26.5 19.6', 'pl', ' style="stroke-width:1.3"') + P('M23.5 21 L25.5 26', 'pl', ' style="stroke-width:1.3"') +
    C(20, 24.6, 1.1, 'pp') + C(20, 32.6, 1.2, 'pp') + C(20, 37.6, 1.2, 'pp'))
AL = [(16, 13.6), (13.4, 9.6), (10.8, 6.6), (8.2, 3.8)]
wood('meeple-wennick', '0 0 42 50',                # The Reindeer: antlers
    G(thick(AL, 2.6)) + G(thick([(12.4, 8.2), (8, 8.9)], 2.2)) + G(thick([(10.4, 6.2), (11.6, 3.4)], 2.2)) +
    G(thick([(40 - x, y) for x, y in AL], 2.6)) + G(thick([(27.6, 8.2), (32, 8.9)], 2.2)) + G(thick([(29.6, 6.2), (28.4, 3.4)], 2.2)) +
    P('M20 20 C26.5 20 28 23 32 24.5 C35.5 25.8 34.5 30.5 31 30 L27.5 29.4 L30 44 Q30.4 46 28.4 46 H22.4 L20 39.5 L17.6 46 H11.6 Q9.6 46 10 44 L12.5 29.4 L9 30 C5.5 30.5 4.5 25.8 8 24.5 C12 23 13.5 20 20 20Z') +
    G('13,12.5 7.5,10 12.8,15.8') + G('27,12.5 32.5,10 27.2,15.8') + E(20, 14.5, 6.8, 6.6) + E(20, 19, 4.4, 3.2),
    C(17.2, 13.4, .95, 'pp') + C(22.8, 13.4, .95, 'pp') + C(20, 20.6, 1.7, 'pp') + P('M18.2 22.6 Q20 23.6 21.8 22.6', 'pl', ' style="stroke-width:.8"') +
    C(20, 26.4, 1.9, 'pl') + P('M18.5 24.6 Q20 25.6 21.5 24.6', 'pl', ' style="stroke-width:.9"'))
wood('meeple-ezrun', '0 0 42 50',                  # The Penguin: flippers + bow tie
    E(8, 30, 3, 8.5, 'f', ' transform="rotate(25 8 30)"') + E(32, 30, 3, 8.5, 'f', ' transform="rotate(-25 32 30)"') +
    E(14.5, 45, 4.2, 1.8) + E(25.5, 45, 4.2, 1.8) +
    P('M20 2 C28.5 2 31 10 31 19 C31 30 32 36 30 41.5 C28.5 45.2 24.5 46 20 46 C15.5 46 11.5 45.2 10 41.5 C8 36 9 30 9 19 C9 10 11.5 2 20 2Z'),
    P('M20 16.5 C26 16.5 27 22 27 29 C27 37 25.5 43 20 43 C14.5 43 13 37 13 29 C13 22 14 16.5 20 16.5Z', 'pp', ' style="opacity:.92"') +
    C(17, 10.5, 2.2, 'pl', ' style="stroke-width:1"') + C(23, 10.5, 2.2, 'pl', ' style="stroke-width:1"') + C(17.3, 10.8, .9, 'pp') + C(22.7, 10.8, .9, 'pp') +
    P('M17.8 14 L20 16.6 L22.2 14Z', 'pp') +
    P('M20 19.8 L14.8 17.2 V22.4Z M20 19.8 L25.2 17.2 V22.4Z', 'pk') + C(20, 19.8, 1.5, 'pk'))
wood('meeple-sallow', '0 0 42 50',                 # Gareth: slouch + stocking cap
    P('M17.5 21 C24 21 27.5 23 28.8 28 L31 43.5 Q31.4 46 29 46 H7.4 Q5 46 5.4 43.5 L7.6 28.5 C8.6 23.5 11.5 21 17.5 21Z') +
    C(17.5, 15, 6.2) +
    P('M11 13.5 C10.6 7 15 4.2 20.5 4.4 C26.5 4.6 31 9 33.4 18.2 L30.2 19.2 C28.6 13.2 26 11 23 11 C19.5 11 15.5 11.6 11 13.5Z') +
    C(32.2, 20.6, 2.9),
    P('M10.8 14.4 C15 12.2 19.6 11.4 23.8 11.8', 'pl', ' style="stroke-width:2.2"') + C(32.2, 20.6, 1.4, 'pl', ' style="stroke-width:.9"') +
    P('M17.5 23.5 V44 M12.4 23 L17.5 31 L22.8 23.2', 'pl') + C(19.6, 33, .95, 'pp') + C(19.6, 37.5, .95, 'pp') + C(19.6, 42, .95, 'pp') +
    C(15.3, 15.6, .9, 'pp') + C(19.9, 15.6, .9, 'pp') + P('M15.6 18.6 Q17.5 19.6 19.4 18.6', 'pl', ' style="stroke-width:.9"'))

# classic meeple for vinyl stickers (18 Dec): plain painted wood, no print; a die-cut character sticker sits on it (HTML <img>)
wood('meeple-blank', '0 0 42 50',
    C(21, 9, 7.4) +
    P('M21 16.6 C28.4 16.6 30.4 19.4 37 20.8 C41.6 21.8 40.6 28 36.4 27.8 L31 27.1 L35.2 46 H26.4 L21 38 L15.6 46 H6.8 L11 27.1 L5.6 27.8 C1.4 28 .4 21.8 5 20.8 C11.6 19.4 13.6 16.6 21 16.6Z'), '')

# player components (viewBox 34 x 34 leaves room for the side edge)
wood('elf', '0 0 34 34',
    P('M9.5 31 L11.2 22 H18.8 L20.5 31Z') + G('9.8,14 4.5,11 10,18') + G('20.2,14 25.5,11 20,18') + C(15, 16, 5.4) +
    P('M9 13 C9.2 7 13.2 3.4 18.6 3 C23 2.7 26.4 5 28 8.8 C25.4 7.5 22.6 7.8 21.2 9.6 C21.6 10.8 21.6 12 21.4 13Z') +
    C(28.2, 9.8, 2.1) + R(8.4, 11.8, 13.2, 3, 1.5),
    P('M8.8 13.3 H21.2', 'pl', ' style="stroke-width:1.4"') + C(13, 16.2, .9, 'pp') + C(17, 16.2, .9, 'pp') +
    P('M13.4 18.6 Q15 19.6 16.6 18.6', 'pl', ' style="stroke-width:.8"') +
    P('M11.2 22 L13 24.6 L15 22 L17 24.6 L18.8 22', 'pl', ' style="stroke-width:.9"') + C(28.2, 9.8, .9, 'pp'))
wood('sled', '0 0 34 34',
    R(5.5, 13, 18, 4.6, 1.2) + R(8.5, 17.4, 2.8, 5.8, .4) + R(17.5, 17.4, 2.8, 5.8, .4) +
    G(thick([(2.5, 23.6), (12, 23.6), (21, 23.6), (25.4, 23.1), (28.2, 21.2), (28.6, 18.4), (27, 16.3), (25.4, 16)], 2.6)),
    P('M10 13.6 V17 M14.5 13.6 V17 M19 13.6 V17', 'pl', ' style="stroke-width:.9"'))
wood('tree', '0 0 34 34',
    R(13.5, 25.4, 5, 5, .6) + G('16,3.7 22.5,12.7 9.5,12.7') + G('16,8.7 25,19.7 7,19.7') + G('16,14.2 28,27.2 4,27.2') +
    G(star(16, 4.6, 3.6, 1.5, 5)),
    C(12, 17.2, 1.3, 'pp') + C(20.5, 22.7, 1.3, 'pp') + C(13.5, 24.2, 1.3, 'pp') + C(18, 12.7, 1.1, 'pp') +
    P('M10.5 21.2 Q16 23.4 22 19.6', 'pl', ' style="stroke-width:.9"') + C(16, 4.6, 1.1, 'pp'))
wood('bulb-marker', '0 0 34 34',
    P('M16 2.5 C23 9 24.5 16.5 22 21.5 L19.6 24 H12.4 L10 21.5 C7.5 16.5 9 9 16 2.5Z') + R(11.8, 23.6, 8.4, 6.4, 1.2),
    P('M12 26 H20 M12 28 H20', 'pl', ' style="stroke-width:1"') + P('M12.6 9.5 C11 12.5 10.8 15.5 11.6 18', 'pl', ' style="stroke-width:1.3"'))
wood('belief-marker', '0 0 34 34',
    R(14.6, 18, 2.8, 12, .8) + R(3.5, 4, 25, 17, 2),
    P('M4.5 5.5 L16 13.6 L27.5 5.5', 'pl', ' style="stroke-width:1.2"') + C(16, 14.2, 3.8, 'pl', ' style="stroke-width:1"') + G(star(16, 14.4, 2.5, 1, 5), 'pp'))
wood('meter-pointer', '0 0 34 34',
    P('M16 2 L24 16 L19.5 16 L19.5 29 Q19.5 30.5 18 30.5 H14 Q12.5 30.5 12.5 29 L12.5 16 L8 16Z'),
    C(16, 22, 2.2, 'pl', ' style="stroke-width:1.1"') + C(16, 22, .8, 'pp') + P('M16 5.5 L20.4 13.4 H11.6Z', 'pl', ' style="stroke-width:.8"'))
wood('peek-token', '0 0 34 34',
    C(16, 16, 14),
    C(16, 16, 11, 'pl', ' style="stroke-width:1"') + P('M8.2 16 Q16 8.6 23.8 16 Q16 23.4 8.2 16Z', 'pl', ' style="stroke-width:1.4"') + C(16, 16, 2.6, 'pp'))
wood('bow-token', '0 0 34 34',
    P('M16 15 C11 7 4 6 4.5 11.5 C5 16 11 17 16 15Z') + P('M16 15 C21 7 28 6 27.5 11.5 C27 16 21 17 16 15Z') +
    P('M15 16.5 L9 28 L12.5 26.5 L14 29.5 L16 18Z') + P('M17 16.5 L23 28 L19.5 26.5 L18 29.5 L16 18Z') + C(16, 15.2, 3.2),
    P('M7.5 11 C9 10.5 12 12 14 14 M24.5 11 C23 10.5 20 12 18 14', 'pl', ' style="stroke-width:1"') + C(16, 15.2, 1.6, 'pl', ' style="stroke-width:.9"'))

# ---- toy discs: glass ornament disc in the toy colour, paper window, ink-toy icon ----
TOYS = {'rose': 'Bone-dice', 'violet': 'Masks', 'ivory': 'Dewgems', 'teal': 'Glowmurals'}
def disc(icon):
    inner = (f'<use href="#{icon}" x="9.75" y="10.75" width="14.5" height="14.5" '
             f'style="color:var(--toy-ink);--ic-h:{PAPER};--ic-k:none"/>') if icon else ''
    return (R(13.4, 1, 7.2, 3.6, .8, 'm') + C(17, 18, 15, 't') + C(17, 18, 11, 'w') + inner +
            P('M6.6 11.5 A12 12 0 0 1 12.5 5.9', 'gl', ' style="stroke:rgba(255,255,255,.65);stroke-width:2;fill:none"'))
for k, icon in TOYS.items():
    S[f'toy-disc-{k}'] = ('0 0 34 34', disc(icon))
S['toy-disc-wild'] = ('0 0 34 34', R(13.4, 1, 7.2, 3.6, .8, 'm') + C(17, 18, 15, 'wild') + C(17, 18, 11, 'w') +
    f'<use href="#Wild" x="9.75" y="10.75" width="14.5" height="14.5" style="color:{INK};--q1:#EE93AA;--q2:#F3DC4A;--q3:#6F8A26;--q4:#0B6F98"/>')

# ---- neutral pieces ----
S['ornament-chip'] = ('0 0 40 44',                 # Lantern chip, face (live reward text sits on the band)
    R(16.5, 2, 7, 4.5, 1, 'm') + P('M20 2 V0', 'ln') +
    C(20, 25, 17.5, 'w') + P('M3.2 20 Q20 16 36.8 20 V30 Q20 34 3.2 30Z', 'y') +
    P('M7 14 A15 15 0 0 1 14 9', 'gl', ' style="stroke:rgba(255,255,255,.8);stroke-width:2;fill:none"'))
S['ornament-chip-back'] = ('0 0 40 44',
    R(16.5, 2, 7, 4.5, 1, 'm') + C(20, 25, 17.5, 'c') +
    P('M5 18 Q20 13 35 18 M3 26 Q20 21 37 26 M5 33.5 Q20 29 35 33.5', 'wk', ' style="stroke-width:2.6"') +
    G(star(20, 25, 6, 2.5, 5), 'y') +
    P('M7 14 A15 15 0 0 1 14 9', 'gl', ' style="stroke:rgba(255,255,255,.7);stroke-width:2;fill:none"'))
S['jingle-bell'] = ('0 0 32 32',
    P('M13 5.5 C11 2.5 8.5 3 9 5.2 C9.6 7.2 12.4 6.6 13 5.5Z M19 5.5 C21 2.5 23.5 3 23 5.2 C22.4 7.2 19.6 6.6 19 5.5Z', 'c') +
    C(16, 18, 11, 'y') + P('M5.4 17.5 Q16 21.5 26.6 17.5', 'ln', ' style="stroke-width:1.6"') +
    C(16, 23, 2.3, 'i') + R(15.2, 23, 1.6, 5.4, 0, 'i') + C(16, 6.5, 2, 'c') +
    P('M9 12 A9 9 0 0 1 13 8.6', 'gl', ' style="stroke:rgba(255,255,255,.7);stroke-width:1.8;fill:none"'))
S['tailwind-token'] = ('0 0 32 32',
    C(16, 16, 14, 'w') +
    P('M6 13 H17.5 C21 13 21.6 8.6 18.6 8.3 C16.6 8.1 16 10.4 17.4 11 M6 18.5 H22 C25.8 18.5 26.2 24 22.8 24.2 C20.6 24.3 20.2 21.6 21.8 21.2 M8 23.5 H15', 'ln', ' style="stroke-width:2.2"'))
S['c9'] = ('0 0 24 34',                        # one track bulb, socket up: fill var(--bulb-c), off via --bulb-off
    P('M8.6 7.6 L6.5 10.4 C4 15.4 5.5 23 12 32.5 C18.5 23 20 15.4 17.5 10.4 L15.4 7.6Z', 'bulbc') +
    R(8, 1, 8, 7, 1.2, 'm') + P('M8.2 3.4 H15.8 M8.2 5.6 H15.8', 'ln') +
    P('M8.4 13 C7.6 16 7.9 19 9.2 22', 'gl', ' style="stroke:rgba(255,255,255,.6);stroke-width:1.5;fill:none"'))
def strand():
    out = P('M2 8 Q22 22 42 10 Q62 -1 82 10 Q102 22 122 10 Q142 -1 162 10 Q182 22 202 8', 'ln', ' style="stroke-width:1.6"')
    # sockets sit on the wire: the curve passes y 15.5 at x 22/102/182 and y 4.5 at x 62/142
    for i, (x, y) in enumerate([(22, 15.5), (62, 4.5), (102, 15.5), (142, 4.5), (182, 15.5)]):
        out += f'<use href="#c9" x="{x-10}" y="{f(y-1.6)}" width="20" height="28" style="--bulb-c:var(--bulb-{i+1})"/>'
    return out
S['c9-string'] = ('0 0 204 50', strand())

# ---- Pull seal (location level badge): white disc flanked by holly leaves; number is live HTML on top ----
def holly(bx, by, length, ang, spikes=3, w=5.2):
    """Spiky holly leaf from base (bx, by) pointing along angle ang (degrees)."""
    a = math.radians(ang); ux, uy = math.cos(a), math.sin(a); nx, ny = -uy, ux
    top, bot = [], []
    for i in range(2 * spikes + 1):
        s = i / (2 * spikes)
        half = w * math.sin(math.pi * s) ** .8 * (1.25 if i % 2 else .72)
        px, py = bx + ux * length * s, by + uy * length * s
        top.append((px + nx * half, py + ny * half)); bot.append((px - nx * half, py - ny * half))
    pts = top + [(bx + ux * length * 1.04, by + uy * length * 1.04)] + bot[::-1]
    return ' '.join(f'{f(x)},{f(y)}' for x, y in pts)
S['pull-seal'] = ('0 0 64 36',
    G(holly(26, 19, 24, 192), 'holly') + G(holly(38, 19, 24, -12), 'holly') +
    P('M24 18.5 L5 15 M40 18.5 L59 15', 'ln', ' style="stroke-width:.9;opacity:.55"') +
    C(23.5, 26.5, 2.6, 'c') + C(40.5, 26.5, 2.6, 'c') +
    C(32, 18, 13.4, 'w') + C(32, 18, 10.6, 'ln', ' style="stroke-width:1;opacity:.35"'))

STYLE = f'''
.f,.t,.w,.c,.m,.y,.i,.cocoa,.fi,.skin,.holly,.wild,.bulbc{{stroke:var(--pk,{INK});stroke-width:1.5px;vector-effect:non-scaling-stroke;stroke-linejoin:round;paint-order:stroke}}
.f{{fill:var(--pc,#B9AE98)}} .t{{fill:var(--toy,#B9AE98)}} .w{{fill:{PAPER}}} .c{{fill:#D9363A}} .m{{fill:#D9A520}} .y{{fill:#FEE547}}
.i{{fill:{INK}}} .cocoa{{fill:#8D5A4B}} .holly{{fill:#3F8E58}} .skin{{fill:#F3D3B5}} .fi{{fill:var(--pc-ink,{INK})}} .bulbc{{fill:var(--bulb-c,#6B6458)}}
.wild{{fill:{INK}}}
.lp{{fill:none;stroke:var(--pc-line,{INK});stroke-width:1.3;stroke-linecap:round;stroke-linejoin:round}}
.ln{{fill:none;stroke:{INK};stroke-width:1.3;stroke-linecap:round;stroke-linejoin:round}}
.ak{{fill:none;stroke:var(--pk,{INK});stroke-width:4.6;stroke-linecap:round;stroke-linejoin:round}}
.a{{fill:none;stroke:var(--pc,#B9AE98);stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}}
.ink{{fill:none;stroke:var(--pk,{INK});stroke-linecap:round}} .fk{{fill:none;stroke:var(--pc,#B9AE98);stroke-linecap:round}}
.wk{{fill:none;stroke:{PAPER};stroke-linecap:round}}
.gl{{fill:rgba(255,255,255,.42)}}
.edgeK,.faceK{{fill:var(--pk,{INK});stroke:var(--pk,{INK});stroke-width:2.4;stroke-linejoin:round}}
.edge{{fill:color-mix(in srgb,var(--pc,#B9AE98) 60%,#2B1708)}}
.face{{fill:var(--pc,#B9AE98);filter:url(#wood-bevel)}}
.grain{{fill:url(#wood-grain)}}
.print{{opacity:.94}}
.pp{{fill:var(--pc-print,{PAPER})}}
.pl{{fill:none;stroke:var(--pc-print,{PAPER});stroke-width:1.1;stroke-linecap:round;stroke-linejoin:round}}
.pk{{fill:var(--pc-print,{PAPER});opacity:.9}}
'''
ORDER = ['meeple-blank', 'meeple-isvane', 'meeple-gorrund', 'meeple-wennick', 'meeple-ezrun', 'meeple-sallow',
         'elf', 'sled', 'tree', 'bulb-marker', 'belief-marker', 'meter-pointer', 'peek-token', 'bow-token',
         'toy-disc-rose', 'toy-disc-violet', 'toy-disc-ivory', 'toy-disc-teal', 'toy-disc-wild',
         'ornament-chip', 'ornament-chip-back', 'jingle-bell', 'tailwind-token', 'c9', 'c9-string', 'pull-seal']
assert set(ORDER) == set(S)
CLS = r'\b(edgeK|edge|faceK|face|grain|print|pp|pl|pk|f|t|w|c|m|y|i|skin|holly|cocoa|fi|wild|bulbc|ln|lp|ak|a|ink|fk|wk|gl)\b'

def build():
    out = ['<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">',
           '<!-- The Claus Contingency · pieces sprite · generated by tools/build_pieces.py; do not hand-edit -->',
           '<style>' + re.sub(r'\.' + CLS, r'.p-\1', STYLE) + '</style>']
    out.append('<defs><pattern id="wood-grain" patternUnits="userSpaceOnUse" width="16" height="7">'
               '<path d="M0 2 Q4 .8 8 2 T16 2 M0 5.4 Q5 4.4 9 5.6 T16 5.2" fill="none" stroke="rgba(60,34,14,.16)" stroke-width=".55"/></pattern>'
               # bevel: a soft light rim just inside the whole silhouette (one outline, not per shape), lit from the top left
               '<filter id="wood-bevel" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">'
               '<feMorphology in="SourceAlpha" operator="erode" radius="1.1" result="in"/>'
               '<feComposite in="SourceAlpha" in2="in" operator="out" result="rim"/>'
               '<feOffset in="in" dx=".9" dy="1.1" result="sh"/><feComposite in="rim" in2="sh" operator="out" result="lit"/>'
               '<feGaussianBlur in="lit" stdDeviation=".35" result="litb"/>'
               '<feFlood flood-color="#fff" flood-opacity=".38"/><feComposite in2="litb" operator="in" result="hl"/>'
               '<feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="hl"/></feMerge></filter>'
               + ''.join(f'<g id="{k}">{v}</g>' for k, v in SIL.items())
               + ''.join(f'<mask id="m-{k[4:]}" maskUnits="userSpaceOnUse" x="-2" y="-2" width="60" height="60"><use href="#{k}" fill="#fff"/></mask>' for k in SIL)
               + '</defs>')
    for k in ORDER:
        vb, body = S[k]
        body = re.sub(r'class="(\w+)"', r'class="p-\1"', body)
        out.append(f'<symbol id="{k}" viewBox="{vb}">{body}</symbol>')
    out.append('</svg>')
    return '\n'.join(out)

if __name__ == '__main__':
    root = pathlib.Path(__file__).resolve().parent.parent
    (root / 'theme' / 'pieces.svg').write_text(build())
    print(len(S), 'symbols')
