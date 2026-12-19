#!/usr/bin/env python3
"""Builds theme/logo.svg: logo-full, logo-hud, logo-mark.
Letterforms are outlined from Shrikhand and Jost (both SIL OFL), so the logo needs no font at runtime.
Each display letter is placed by hand (rotation / lift) for the off-kilter cut-paper look.
"""
import math, pathlib
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
INK, PAPER, CHERRY, PEACOCK, LEMON, MUSTARD = '#24272C', '#FBF6E8', '#D9363A', '#01709D', '#FEE547', '#D9A520'

shrik = TTFont(ROOT / 'fonts/Shrikhand-Regular.woff2')
jost7 = instantiateVariableFont(TTFont(ROOT / 'fonts/Jost-Variable.woff2'), {'wght': 700})
jost5 = instantiateVariableFont(TTFont(ROOT / 'fonts/Jost-Variable.woff2'), {'wght': 500})

def f(n): return f'{n:.1f}'.rstrip('0').rstrip('.')

def glyph(font, ch, size, x, base):
    gs = font.getGlyphSet(); name = font.getBestCmap()[ord(ch)]
    s = size / font['head'].unitsPerEm
    pen = SVGPathPen(gs, ntos=lambda v: f(v))
    gs[name].draw(TransformPen(pen, (s, 0, 0, -s, x, base)))
    return pen.getCommands(), gs[name].width * s

def word(font, text, size, x, base, track=0.0):
    """Returns [(char, path, x, advance)] laid out left to right."""
    out = []
    for ch in text:
        if ch == ' ':
            x += size * 0.28 + size * track; continue
        d, adv = glyph(font, ch, size, x, base)
        out.append((ch, d, x, adv)); x += adv + size * track
    return out, x

def width(font, text, size, track=0.0):
    return word(font, text, size, 0, 0, track)[1] - size * track

def star(cx, cy, ro, ri, n, rot=-90):
    return ' '.join(f'{f(cx + (ro if i % 2 == 0 else ri)*math.cos(math.radians(rot + i*180/n)))},'
                    f'{f(cy + (ro if i % 2 == 0 else ri)*math.sin(math.radians(rot + i*180/n)))}' for i in range(2*n))

def burst(cx, cy, r):
    """Atomic-age starburst: long and short spikes, two inks."""
    return (f'<polygon points="{star(cx, cy, r, r*.42, 12, -90)}" fill="{MUSTARD}"/>'
            f'<polygon points="{star(cx, cy, r*.78, r*.4, 12, -75)}" fill="{LEMON}"/>'
            f'<circle cx="{f(cx)}" cy="{f(cy)}" r="{f(r*.3)}" fill="{PAPER}"/>')

def c9(x, y, s, fill, ang=0, lit=False, hang=False, glow=20):
    """C9 bulb. hang=True: (x, y) is the point on the wire; brass socket on top, glass points down."""
    t = f'translate({f(x)} {f(y)}) rotate({ang}) scale({s})'
    if hang:
        gy = 19
        body = (f'<path d="M-4 7 L-6.5 10 C-9.5 16 -8 24.5 0 33 C8 24.5 9.5 16 6.5 10 L4 7Z" fill="{fill}" stroke="{INK}" stroke-width="1.6"/>'
                f'<rect x="-4.6" y="0" width="9.2" height="7.5" rx="1.4" fill="{MUSTARD}" stroke="{INK}" stroke-width="1.6"/>'
                f'<path d="M-3.6 13 C-4.6 16.5 -4.2 20 -2.8 23" stroke="#fff" stroke-opacity=".6" stroke-width="2" fill="none" stroke-linecap="round"/>')
    else:
        gy = 12
        body = (f'<path d="M0 -2 C8 5 9.5 14 6.5 20 L4 23 H-4 L-6.5 20 C-9.5 14 -8 5 0 -2Z" fill="{fill}" stroke="{INK}" stroke-width="1.6"/>'
                f'<rect x="-4.6" y="22.6" width="9.2" height="7.5" rx="1.4" fill="{MUSTARD}" stroke="{INK}" stroke-width="1.6"/>'
                f'<path d="M-2.8 5.5 C-4.6 9 -4.8 12.5 -3.8 15.5" stroke="#fff" stroke-opacity=".6" stroke-width="2" fill="none" stroke-linecap="round"/>')
    halo = (f'<circle cx="0" cy="{gy}" r="{glow}" fill="{LEMON}" opacity=".45"/>'
            f'<circle cx="0" cy="{gy}" r="{glow*.65:.1f}" fill="{LEMON}" opacity=".5"/>') if lit else ''
    return f'<g transform="{t}">{halo}{body}</g>'

WIRE = [((30, 70), (160, 140), (300, 92)), ((300, 92), (430, 50), (560, 96)), ((560, 96), (680, 138), (790, 86))]
def wire_y(x):
    """y of the logo's bulb wire (three quadratic segments) at a given x."""
    for p0, p1, p2 in WIRE:
        if p0[0] <= x <= p2[0]:
            lo, hi = 0.0, 1.0
            for _ in range(40):
                m = (lo + hi) / 2
                if (1-m)**2*p0[0] + 2*(1-m)*m*p1[0] + m*m*p2[0] < x: lo = m
                else: hi = m
            return (1-m)**2*p0[1] + 2*(1-m)*m*p1[1] + m*m*p2[1]
    raise ValueError(x)

DEFS = f'''<defs>
<pattern id="logo-cane" patternUnits="userSpaceOnUse" width="26" height="26" patternTransform="rotate(38)">
  <rect width="26" height="26" fill="{CHERRY}"/><rect width="9" height="26" fill="{PAPER}"/></pattern>
<filter id="logo-rough" x="-5%" y="-5%" width="110%" height="110%">
  <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="7" result="n"/>
  <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2"/></filter>
</defs>'''

def gbox(font, ch, size, x, base):
    """Glyph ink box (x0, top, x1, bottom) in canvas units."""
    from fontTools.pens.boundsPen import BoundsPen
    gs = font.getGlyphSet(); s = size / font['head'].unitsPerEm
    bp = BoundsPen(gs); gs[font.getBestCmap()[ord(ch)]].draw(bp)
    xmin, ymin, xmax, ymax = bp.bounds
    return x + xmin * s, base - ymax * s, x + xmax * s, base - ymin * s

def chair(cx, cy, s, ang, the_paths):
    """Santa's empty armchair: tall cherry wingback, white fur trim, rolled arms, gold legs. THE sits on the backrest."""
    k = f'stroke="{INK}" stroke-width="3" stroke-linejoin="round"'
    dark = '#B32A2E'
    g = [
        # legs and seat (drawn first so the arms and cushion overlap them)
        f'<path d="M-92 66 L-86 98 H-74 L-72 66Z M72 66 L74 98 H86 L92 66Z" fill="{MUSTARD}" {k}/>',
        f'<rect x="-104" y="34" width="208" height="38" rx="10" fill="{dark}" {k}/>',
        # backrest
        f'<path d="M-96 44 V-40 C-96 -92 -56 -112 0 -112 C56 -112 96 -92 96 -40 V44Z" fill="{CHERRY}" {k}/>',
        # fur trim along the top of the back
        f'<path d="M-86 -44 C-84 -88 -50 -100 0 -100 C50 -100 84 -88 86 -44" fill="none" stroke="{INK}" stroke-width="17" stroke-linecap="round"/>',
        f'<path d="M-86 -44 C-84 -88 -50 -100 0 -100 C50 -100 84 -88 86 -44" fill="none" stroke="{PAPER}" stroke-width="12" stroke-linecap="round"/>',
        # tufting buttons
        ''.join(f'<circle cx="{x}" cy="{y}" r="3" fill="{dark}" stroke="{INK}" stroke-width="1.2"/>' for x, y in [(-54, 26), (0, 30), (54, 26)]),
        # seat cushion with fur front edge, nobody on it
        f'<rect x="-92" y="38" width="184" height="22" rx="9" fill="{CHERRY}" {k}/>',
        f'<path d="M-84 58 H84" stroke="{INK}" stroke-width="11" stroke-linecap="round"/><path d="M-84 58 H84" stroke="{PAPER}" stroke-width="6.5" stroke-linecap="round"/>',
        # rolled arms
        f'<path d="M-124 16 C-124 0 -112 -6 -100 -6 C-88 -6 -82 4 -82 16 V70 Q-82 76 -88 76 H-118 Q-124 76 -124 70Z" fill="{CHERRY}" {k}/>',
        f'<path d="M124 16 C124 0 112 -6 100 -6 C88 -6 82 4 82 16 V70 Q82 76 88 76 H118 Q124 76 124 70Z" fill="{CHERRY}" {k}/>',
        f'<ellipse cx="-103" cy="10" rx="13" ry="9" fill="{dark}" {k}/><ellipse cx="103" cy="10" rx="13" ry="9" fill="{dark}" {k}/>',
        # THE on the backrest
        f'<g>{the_paths}</g>',
    ]
    return f'<g transform="translate({f(cx)} {f(cy)}) rotate({ang}) scale({s})">{"".join(g)}</g>'

def catmull(pts, n=24):
    """Centripetal-ish Catmull-Rom through pts; returns (segment index, x, y) samples."""
    P = [pts[0]] + pts + [pts[-1]]
    out = []
    for k in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[k - 1], P[k], P[k + 1], P[k + 2]
        for i in range(n):
            u = i / n; u2, u3 = u * u, u * u * u
            x = .5 * (2*p1[0] + (-p0[0] + p2[0])*u + (2*p0[0] - 5*p1[0] + 4*p2[0] - p3[0])*u2 + (-p0[0] + 3*p1[0] - 3*p2[0] + p3[0])*u3)
            y = .5 * (2*p1[1] + (-p0[1] + p2[1])*u + (2*p0[1] - 5*p1[1] + 4*p2[1] - p3[1])*u2 + (-p0[1] + 3*p1[1] - 3*p2[1] + p3[1])*u3)
            out.append((k - 1, x, y))
    out.append((len(pts) - 2, *pts[-1]))
    return out

def full():
    W, H, Y0 = 1000, 600, 40          # viewBox starts at y=40: the top band is no longer needed
    back, front = [], []
    # ---- CLAUS geometry first, so the chair and the lights can be placed against the letters
    size = 238
    cw = width(shrik, 'CLAUS', size, .02)
    x0 = (W - cw) / 2 + 4
    letters, _ = word(shrik, 'CLAUS', size, x0, 0, .02)
    jit = {'C': (-5, 6), 'L': (3, -10), 'A': (-2, 4), 'U': (4, -6), 'S': (-3, 0)}
    boxes = [gbox(shrik, ch, size, x, 398 + jit[ch][1]) for ch, _, x, _ in letters]
    def Lp(i, fx, fy):
        bx0, top, bx1, bot = boxes[i]
        return (bx0 + fx * (bx1 - bx0), top + fy * (bot - top))
    # ---- Santa's empty chair carries THE, sitting up behind the C and L
    the, _ = word(jost7, 'THE', 50, 0, 0, .14)
    tw = width(jost7, 'THE', 50, .14)
    the_paths = ''.join(f'<path d="{d}" fill="{PAPER}" transform="translate({f(-tw/2)} -18)"/>' for _, d, _, _ in the)
    cs = .7   # small enough to sit clear above the C
    chair_svg = chair(boxes[0][0] + 30, boxes[0][1] - 100 * cs - 14, cs, -7, the_paths)
    # ---- the light string: one clumsy wire that goes over, under and around the letters.
    # (point, layer of the segment that ends at this point)
    route = [
        # left end: starts tucked behind the C's bowl, wraps out round its back and under it, then sets off
        (Lp(0, 0.16, 0.48), 'b'), (Lp(0, 0.42, -0.05), 'b'), (Lp(0, -0.07, 0.18), 'f'), (Lp(0, -0.11, 0.70), 'f'),
        (Lp(0, 0.30, 1.05), 'f'), (Lp(0, 0.62, 0.62), 'b'), (Lp(0, 0.70, 0.06), 'f'),
        (Lp(1, 0.25, -0.08), 'b'), (Lp(1, 0.75, 0.55), 'f'), (Lp(2, 0.18, 0.88), 'b'),
        (Lp(2, 0.50, -0.06), 'f'), (Lp(2, 0.88, 0.48), 'f'), (Lp(3, 0.30, 0.98), 'b'),
        (Lp(3, 0.55, 0.42), 'f'), (Lp(3, 0.96, -0.08), 'f'), (Lp(4, 0.45, -0.02), 'b'),
        (Lp(4, 1.04, 0.40), 'b'), (Lp(4, 0.55, 0.78), 'f'), (Lp(4, 1.0, 1.1), 'f'),
    ]
    pts = [p for p, _ in route]; layer = [l for _, l in route]
    samples = catmull(pts)
    # wire, split into runs by layer
    runs, cur, cur_l = [], [], None
    for seg, x, y in samples:
        l = layer[min(seg + 1, len(layer) - 1)]
        if l != cur_l and cur:
            runs.append((cur_l, cur + [(x, y)])); cur = []
        cur_l = l; cur.append((x, y))
    runs.append((cur_l, cur))
    for l, run in runs:
        d = 'M' + ' L'.join(f'{f(x)} {f(y)}' for x, y in run)
        (front if l == 'f' else back).append(
            f'<path d="{d}" fill="none" stroke="{INK}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>')
    # bulbs every ~78 units of wire; they hang from the wire (socket up, glass down) with a little swing
    cols = [CHERRY, '#1F8A4C', '#F2B51C', PEACOCK, '#E86FA0', LEMON]
    acc, nxt, nb = 0.0, 40.0, 0
    for (s0, x0_, y0_), (s1, x1_, y1_) in zip(samples, samples[1:]):
        acc += math.hypot(x1_ - x0_, y1_ - y0_)
        if acc >= nxt:
            l = layer[min(s1 + 1, len(layer) - 1)]
            swing = (-14, 9, -5, 13, -9, 6, -12, 4)[nb % 8]
            b = c9(x1_, y1_ - 1.5, 1.2, cols[nb % len(cols)], swing, lit=(nb == 7), hang=True, glow=18)
            (front if l == 'f' else back).append(b)
            nb += 1; nxt += 78
    # loose plug dangling off the end of the S
    ex, ey = pts[-1]
    front.append(f'<g transform="translate({f(ex)} {f(ey)}) rotate(28)">'
                 f'<rect x="-7" y="0" width="14" height="18" rx="3" fill="{INK}"/>'
                 f'<rect x="-4.5" y="17" width="2.6" height="8" fill="{MUSTARD}" stroke="{INK}" stroke-width="1"/>'
                 f'<rect x="1.9" y="17" width="2.6" height="8" fill="{MUSTARD}" stroke="{INK}" stroke-width="1"/></g>')
    # ---- assemble: chair, wire behind, CLAUS, wire in front
    tilt = f'rotate(-3.5 {f(boxes[0][0] + 60)} 330)'   # word rises to the right; pivot near the C
    out = [chair_svg, f'<g transform="{tilt}">'] + back
    for ch, d, x, adv in letters:
        a, dy = jit[ch]; cx = x + adv / 2
        tr = f'translate(0 {f(398 + dy)}) rotate({a} {f(cx)} -110)'
        fill = 'url(#logo-cane)' if ch == 'C' else CHERRY
        out.append(f'<g transform="{tr}">'
                   f'<path d="{d}" fill="{PEACOCK}" transform="translate(9 8)"/>'
                   f'<path d="{d}" fill="{fill}" stroke="{INK}" stroke-width="3" stroke-linejoin="round" paint-order="stroke"/></g>')
    out += front + ['</g>']
    # CONTINGENCY: cream Jost caps on a peacock cut-paper band
    s2, tr = 66, .12
    w2 = width(jost7, 'CONTINGENCY', s2, tr)
    bx = (W - w2) / 2
    # the banner is a flat vintage sled: peacock cut-paper deck, two struts, runner curling up at the front (right), as #sled
    L, Rr = bx - 34, bx + w2 + 40
    run_y = 548
    runner = (f'M{f(L - 10)} {run_y} H{f(Rr - 10)} C{f(Rr + 30)} {run_y} {f(Rr + 46)} {run_y - 22} {f(Rr + 36)} {run_y - 44} '
              f'C{f(Rr + 30)} {run_y - 56} {f(Rr + 14)} {run_y - 54} {f(Rr + 12)} {run_y - 44}')
    out.append(f'<g transform="rotate(-2 500 480)">'
               + ''.join(f'<rect x="{f(x)}" y="506" width="16" height="{run_y - 506}" rx="2" fill="{CHERRY}" stroke="{INK}" stroke-width="2.5"/>'
                         for x in (L + 70, Rr - 110))
               + f'<path d="{runner}" fill="none" stroke="{INK}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>'
               f'<path d="{runner}" fill="none" stroke="{CHERRY}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>'
               f'<polygon points="{f(L)},424 {f(Rr)},416 {f(Rr - 10)},506 {f(L + 8)},512" fill="none" stroke="{INK}" stroke-width="2.5" transform="translate(5 5)" opacity=".55"/>'
               f'<polygon points="{f(L)},424 {f(Rr)},416 {f(Rr - 10)},506 {f(L + 8)},512" fill="{PEACOCK}" filter="url(#logo-rough)"/>')
    cont, _ = word(jost7, 'CONTINGENCY', s2, bx, 488, tr)
    for i, (ch, d, x, adv) in enumerate(cont):
        out.append(f'<path d="{d}" fill="{PAPER}" transform="rotate({(-1.5, 1, -.5, 1.5, -1)[i % 5]} {f(x+adv/2)} 466)"/>')
    out.append('</g>')
    # tagline
    tag = "SANTA'S MISSING. CHRISTMAS IS STILL ON."
    s3, t3 = 25, .2
    w3 = width(jost5, tag, s3, t3)
    tl, _ = word(jost5, tag, s3, (W - w3) / 2, 616, t3)
    out.append(''.join(f'<path d="{d}" fill="{INK}"/>' for _, d, _, _ in tl))
    return f'<symbol id="logo-full" viewBox="0 {Y0} {W} {H}">{"".join(out)}</symbol>'

def hud():
    """One-line lockup for the 44 px header. viewBox is trimmed to the ink so it stays crisp at 30 px tall."""
    out = [c9(18, 6, 1.0, CHERRY, -8, lit=True, glow=12)]
    x = 38
    w1, x = word(jost7, 'THE', 25, x, 37, .1)
    out += [f'<path d="{d}" fill="{INK}"/>' for _, d, _, _ in w1]
    x += 9
    w2, x = word(shrik, 'CLAUS', 42, x, 40, .02)
    out += [f'<path d="{d}" fill="{PEACOCK}" transform="translate(2 2)"/><path d="{d}" fill="{CHERRY}"/>' for _, d, _, _ in w2]
    x += 10
    w3, x = word(jost7, 'CONTINGENCY', 25, x, 37, .1)
    out += [f'<path d="{d}" fill="{INK}"/>' for _, d, _, _ in w3]
    return f'<symbol id="logo-hud" viewBox="0 2 {f(x+4)} 42">{"".join(out)}</symbol>'

def mark():
    b = (f'<polygon points="{star(50, 50, 49, 26, 8, -90)}" fill="{MUSTARD}" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>'
         f'<polygon points="{star(50, 50, 37, 21, 8, -90)}" fill="{LEMON}"/>')
    return f'<symbol id="logo-mark" viewBox="0 0 100 100">{b}{c9(50, 24, 1.75, CHERRY, 0)}</symbol>'

if __name__ == '__main__':
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">\n'
           '<!-- The Claus Contingency · logotype · generated by tools/build_logo.py (Shrikhand + Jost outlines, SIL OFL) -->\n'
           f'{DEFS}\n{full()}\n{hud()}\n{mark()}\n</svg>')
    (ROOT / 'theme/logo.svg').write_text(svg)
    print('logo.svg', len(svg) // 1024, 'KB')
