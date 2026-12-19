#!/usr/bin/env python3
"""Builds theme/icons.svg: 58 hand-placed symbols on a 32x32 grid.

Colour hooks (all CSS custom properties, inherited through <use>):
  .b  body     fill var(--ic-b, currentColor)   keyline var(--ic-k, none)
  .a  accent   fill var(--ic-a, currentColor)   keyline var(--ic-k, none)
  .h  detail   fill var(--ic-h, paper-hi)
  .ho face     paper fill + outline var(--ic-o, currentColor)
  .l  line     stroke var(--ic-l, paper-hi)       (details drawn over a body)
  .k  stroke   stroke var(--ic-s, currentColor)   (arrows, strings)   .kh = its arrowheads
  .q1-.q4      wild-ornament quadrants (--q1..--q4)
Mono (default): everything ink with paper details, readable at 16 px.
Colour: set --ic-b/--ic-a to swatches and --ic-k/--ic-l/--ic-s/--ic-o to ink.
Symbol ids for the 35 legacy icons are the a/ic file stems, unchanged.
"""
import math, pathlib, re

PAPER = '#FBF6E8'

def f(n): return f'{n:.2f}'.rstrip('0').rstrip('.')

def star(cx, cy, ro, ri, n, rot=-90):
    pts = []
    for i in range(n * 2):
        r = ro if i % 2 == 0 else ri
        a = math.radians(rot + i * 180 / n)
        pts.append(f'{f(cx + r*math.cos(a))},{f(cy + r*math.sin(a))}')
    return ' '.join(pts)

def bite(cx, cy, r, bx, by, br):
    """Circle (cx,cy,r) with a bite of radius br centred at (bx,by)."""
    d = math.hypot(bx - cx, by - cy)
    a = (r*r - br*br + d*d) / (2*d)
    h = math.sqrt(r*r - a*a)
    ux, uy = (bx - cx)/d, (by - cy)/d
    px, py = cx + a*ux, cy + a*uy
    p1 = (px + h*uy, py - h*ux); p2 = (px - h*uy, py + h*ux)
    return (f'M{f(p1[0])} {f(p1[1])} A{r} {r} 0 1 0 {f(p2[0])} {f(p2[1])} '
            f'A{br} {br} 0 0 1 {f(p1[0])} {f(p1[1])}Z')

def C(cx, cy, r, c='b'): return f'<circle class="{c}" cx="{f(cx)}" cy="{f(cy)}" r="{f(r)}"/>'
def E(cx, cy, rx, ry, c='b', t=''): return f'<ellipse class="{c}" cx="{f(cx)}" cy="{f(cy)}" rx="{f(rx)}" ry="{f(ry)}"{t}/>'
def R(x, y, w, h, rx=0, c='b', t=''): return f'<rect class="{c}" x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" rx="{f(rx)}"{t}/>'
def P(d, c='b', t=''): return f'<path class="{c}" d="{d}"{t}/>'
def G(pts, c='b', t=''): return f'<polygon class="{c}" points="{pts}"{t}/>'
def U(i, t=''): return f'<use href="#{i}"{t}/>'
def rot(a, x, y): return f' transform="rotate({a} {x} {y})"'

# ---- shared parts ---------------------------------------------------------
def present(x, y, s, c='a'):
    return (R(x, y, s, s, s*.12, c) + P(f'M{f(x+s/2)} {f(y)} V{f(y+s)} M{f(x)} {f(y+s/2)} H{f(x+s)}', 'l'))

def bell(cx=16, cy=17, s=1.0):
    def p(x, y): return f'{f(cx + x*s)} {f(cy + y*s)}'
    return (C(cx, cy - 11*s, 2.2*s, 'k') +
            C(cx, cy, 10.5*s) +
            P(f'M{p(-10,0)} Q{p(0,3.5)} {p(10,0)}', 'l') +
            C(cx, cy + 4.5*s, 2.2*s, 'h') + R(cx - .9*s, cy + 4.5*s, 1.8*s, 5*s, 0, 'h'))

def envelope(x, y, w, h):
    return (R(x, y, w, h, 2) + P(f'M{f(x+1)} {f(y+1.5)} L{f(x+w/2)} {f(y+h*.55)} L{f(x+w-1)} {f(y+1.5)}', 'l'))

def arrow_r(x1, y, x2):   # horizontal arrow pointing right
    return P(f'M{f(x1)} {f(y)} H{f(x2-3)}', 'k') + G(f'{f(x2-4.5)},{f(y-4.5)} {f(x2+.5)},{f(y)} {f(x2-4.5)},{f(y+4.5)}', 'kh')

def plus_badge(cx, cy, r=6):
    return C(cx, cy, r, 'a') + P(f'M{f(cx-r*.5)} {f(cy)} H{f(cx+r*.5)} M{f(cx)} {f(cy-r*.5)} V{f(cy+r*.5)}', 'l')

def tree(cx=16, top=3, base=27):
    return (G(f'{cx},{top} {cx+7},{top+9} {cx-7},{top+9}') +
            G(f'{cx},{top+5} {cx+10},{top+16} {cx-10},{top+16}') +
            G(f'{cx},{top+11} {cx+12.5},{base-2} {cx-12.5},{base-2}') +
            R(cx-2.5, base-2.2, 5, 4.5, .5, 'a') +
            C(cx-4, top+13, 1.3, 'h') + C(cx+5, top+18.5, 1.3, 'h') + C(cx-2, top+20, 1.3, 'h') + C(cx+2, top+9, 1.1, 'h'))

def elf(dx=0, dy=0, s=1.0):
    """Icon elf: bold hat, big ears and head only, so it reads at 16 px. Full detail lives on #elf in pieces.svg."""
    t = f' transform="translate({f(dx)} {f(dy)}) scale({f(s)})"'
    body = (G('9.5,15 2.5,11.5 9.5,21.5') + G('22.5,15 29.5,11.5 22.5,21.5') +
            C(16, 19.5, 8, 'ho') +
            P('M7.5 13 C7.5 6.5 11.5 2 17.5 2 C23 2 26.5 4.6 29 9.8 C26.2 8.6 24 9.2 23.6 13Z') +
            R(6.5, 11.5, 19, 4.6, 2.3, 'ho') + C(28.8, 11, 2.6, 'ho'))
    return f'<g{t}>{body}</g>'

def bulb(cx=16, s=1.0, cls='b'):
    def p(x, y): return f'{f(cx + x*s)} {f(y*s + (1-s)*16)}'
    return (P(f'M{p(0,3)} C{p(6.5,9)} {p(8,16)} {p(5.5,21)} L{p(3.2,23.5)} L{p(-3.2,23.5)} L{p(-5.5,21)} C{p(-8,16)} {p(-6.5,9)} {p(0,3)}Z', cls) +
            P(f'M{p(-2.4,9)} C{p(-4.5,12)} {p(-4.6,15)} {p(-3.8,17.5)}', 'l') +
            R(cx-3.6*s, 23.2*s + (1-s)*16, 7.2*s, 5.6*s, 1*s, 'a') +
            P(f'M{p(-3.2,25)} H{f(cx + 3.2*s)} M{p(-3.2,27)} H{f(cx + 3.2*s)}', 'l'))

def ornament_ball(cx, cy, r, quads=False):
    out = R(cx-2.6, cy-r-3.2, 5.2, 3.6, .8, 'a') + P(f'M{f(cx)} {f(cy-r-3.2)} V{f(cy-r-5.5)}', 'k')
    if quads:
        out += C(cx, cy, r)
        for i, q in enumerate(['q1', 'q2', 'q3', 'q4']):
            a0, a1 = math.radians(-90 + i*90), math.radians(i*90)
            rr = r - 2.2
            out += P(f'M{f(cx)} {f(cy)} L{f(cx+rr*math.cos(a0))} {f(cy+rr*math.sin(a0))} '
                     f'A{f(rr)} {f(rr)} 0 0 1 {f(cx+rr*math.cos(a1))} {f(cy+rr*math.sin(a1))}Z', q)
    else:
        out += C(cx, cy, r) + P(f'M{f(cx-r)} {f(cy)} Q{f(cx)} {f(cy+r*.45)} {f(cx+r)} {f(cy)}', 'l')
    return out

I = {}
# ---- resources --------------------------------------------------------------
I['Glims'] = (P(bite(16, 16.5, 12.5, 27, 6, 5)) +
              C(11, 12.5, 1.7, 'h') + C(17, 20, 1.7, 'h') + C(10.5, 21.5, 1.5, 'h') + C(19.5, 12, 1.3, 'h') + C(22.5, 19.5, 1.4, 'h'))
I['Wax'] = (R(11, 2.5, 10, 4, 1.2, 'a') +
            P('M12.3 6.5 H19.7 V9.5 C19.7 11.6 24 12.6 24 17 V26.5 A3 3 0 0 1 21 29.5 H11 A3 3 0 0 1 8 26.5 V17 C8 12.6 12.3 11.6 12.3 9.5Z') +
            R(10.5, 17, 11, 7, 1.2, 'h') + P('M16 18.6 C14.2 20.6 14.2 22.4 16 22.6 C17.8 22.4 17.8 20.6 16 18.6Z', 'b'))
SANTA = (P('M5.5 13 C5.5 6 10.5 2 16.5 2 C22.5 2 26.5 6 28.2 13.5 L28.6 17 L24.8 16.2 C24.4 13.8 23.6 13 22.6 13Z', 'a') +
              E(16, 17, 8, 4.2, 'fc') +
              P('M6.6 16.5 C5.8 25 10 30.5 16 30.5 C22 30.5 26.2 25 25.4 16.5 C22.5 19.5 9.5 19.5 6.6 16.5Z') +
              P('M16 19.4 C13.8 17.6 10.4 17.8 9.2 20.4 C11.6 21.8 14.4 21.4 16 20.2 C17.6 21.4 20.4 21.8 22.8 20.4 C21.6 17.8 18.2 17.6 16 19.4Z', 'ho') +
              C(16, 18.2, 1.9, 'a') +
              R(4.5, 11, 23, 4.8, 2.4, 'ho') + C(28.2, 17.6, 2.8, 'ho'))
# Christmas Cheer: two carolers singing from one songbook, a note rising. Solid hats and coats, outlined faces, so it reads at 16 px in ink.
I['Favour'] = (P('M2.5 30.5 C2.5 22.5 4.8 18.6 9 18.6 C13.2 18.6 15.5 22.5 15.5 30.5Z') +
               R(5.2, 16.8, 7.6, 2.8, 1.4, 'a') +
               C(9, 13.2, 4.1, 'ho') + E(9, 14.9, 1, 1.25, 'kh') +
               P('M4.8 12.4 C4.6 7.6 13.4 7.6 13.2 12.4Z') + C(9, 7.9, 1.7, 'a') +
               P('M14.6 30.5 C14.6 20.4 17 15.8 21.2 15.8 C25.4 15.8 27.8 20.4 27.8 30.5Z') +
               R(17.2, 14.2, 8, 2.8, 1.4, 'a') +
               C(21.2, 10.4, 4.2, 'ho') + E(21.2, 12.2, 1.1, 1.35, 'kh') +
               R(17.5, 1.4, 7.4, 5.2, .8) + R(15.9, 5.8, 10.6, 1.9, .9) + R(17.5, 4.6, 7.4, 1.2, 0, 'a') +
               P('M10.6 21.2 L16 22.8 L21.4 21.2 V26.4 L16 28 L10.6 26.4Z', 'ho') + P('M16 22.8 V28', 'k', ' style="stroke-width:1.1"') +
               R(29.4, 1.2, 1.2, 6.6, .3, 'a') + E(28.1, 7.8, 1.9, 1.4, 'a', ' transform="rotate(-20 28.1 7.8)"') +
               P('M30.6 1.2 C31.6 2.4 31.6 3.6 30.6 4.6', 'k', ' style="stroke-width:1.1;stroke:var(--ic-a,currentColor)"'))
I['Tribute'] = envelope(3, 7.5, 26, 18) + C(16, 19, 5, 'a') + G(star(16, 19.2, 3.2, 1.35, 5), 'h')
I['Multiplier'] = (P('M4.5 24 A11.5 11.5 0 0 1 27.5 24', 'k', ' style="stroke-width:5.5"') +
                   P('M7.6 18.2 L9.4 19.3 M10.9 13.9 L12.3 15.5 M16 12.4 V14.5 M21.1 13.9 L19.7 15.5 M24.4 18.2 L22.6 19.3', 'l') +
                   P('M16 24 L23.5 13.5', 'k', ' style="stroke:var(--ic-a,currentColor);stroke-width:2.4"') + C(16, 24, 3.2, 'a') + C(16, 24, 1.2, 'h') +
                   R(4, 27, 24, 2.5, 1.2))
I['Influence'] = (P('M9.5 4 V15.5 A6.5 6.5 0 0 0 22.5 15.5 V4', 'k', ' style="stroke-width:6.5;stroke-linecap:butt"') +
                  R(6.2, 3, 6.6, 4.4, .6, 'h') + R(19.2, 3, 6.6, 4.4, .6, 'h') +
                  P('M5 27.5 Q16 31 27 27.5', 'k', ' style="stroke-width:1.8"') + P('M9 24.6 Q16 27 23 24.6', 'k', ' style="stroke-width:1.6"'))
I['Lantern'] = tree()
I['Greywing'] = elf()
I['Preacher'] = SANTA   # crew member: the Santa head (moved from #Favour, 18 Dec)
I['Sail'] = (R(6, 13.5, 17, 4.2, 1) + R(9, 17.5, 2.6, 5.5, 0, 'a') + R(18, 17.5, 2.6, 5.5, 0, 'a') +
             P('M3 23.5 H23.5 C28.5 23.5 29.5 17 25.5 16', 'k', ' style="stroke-width:2.8"') +
             P('M6 13.5 C3 12 2.5 8.5 5 7.5', 'k', ' style="stroke-width:1.6"') +
             P('M2.5 28.5 H8 M11 28.5 H17', 'k', ' style="stroke-width:1.6"'))
I['Wild'] = ornament_ball(16, 18.5, 11.5, quads=True)
I['Wild_token'] = C(16, 16, 14) + C(16, 16, 11.6, 'h') + ornament_ball(16, 18, 7.2, quads=True)
I['Multiplier'] = I['Multiplier']

# ---- the four toys (must read in ink alone at 16 px: round / triangle / long / square) --
I['Bone-dice'] = (C(9.6, 5.8, 3.2) + C(22.4, 5.8, 3.2) + C(9.6, 5.8, 1.3, 'h') + C(22.4, 5.8, 1.3, 'h') +
                  E(16, 23.5, 7.6, 7) + C(8, 20, 2.9) + C(24, 20, 2.9) + C(10.6, 28.6, 2.8) + C(21.4, 28.6, 2.8) +
                  C(16, 11.5, 6.8) + E(16, 14, 3.1, 2.4, 'h') + E(16, 13.2, 1.3, .9) +
                  C(13.3, 10, 1.05, 'h') + C(18.7, 10, 1.05, 'h') + E(16, 24.5, 3.4, 3.4, 'h'))
I['Masks'] = (P('M16 12.5 L25.5 27.5 Q26 29 24.5 29 H7.5 Q6 29 6.5 27.5Z') +
              C(12.5, 21, 1.1, 'h') + C(16.5, 18, 1.1, 'h') + C(19.5, 24, 1.1, 'h') + C(14.5, 25.5, 1.1, 'h') + C(16, 22, 1.1, 'h') +
              P('M11 15 L6.5 20 M21 15 L25.5 20', 'k', ' style="stroke-width:2"') +
              R(12.3, 28.5, 2.4, 3, .6) + R(17.3, 28.5, 2.4, 3, .6) +
              P('M10 8.5 C10 3.5 12.8 1.8 16 1.8 C19.2 1.8 22 3.5 22 8.5 C22.8 11 23 13 22.6 14.8 L9.4 14.8 C9 13 9.2 11 10 8.5Z') +
              C(16, 9, 4.6, 'ho') + P('M11.4 7.6 C13 7.6 15 6.6 16 5 C17 6.6 19 7.6 20.6 7.6 L20.4 5.5 C18.6 3.8 13.4 3.8 11.6 5.5Z') +
              C(14.3, 9.4, .8) + C(17.7, 9.4, .8))
I['Dewgems'] = (R(18, 6.5, 10, 15.5, 1) + R(20.2, 8.8, 5.6, 4.6, .6, 'h') + R(16.8, 5, 12.4, 2.6, 1) +
                R(5, 12.5, 14, 9.5, 2) + P('M7 12.5 V7.5 H5.8 V5 H12 V7.5 H10.8 V12.5Z') + C(14.5, 12.5, 2.2) +
                G('5.5,17.5 1.5,24 5.5,24') + P('M5 16.5 H19', 'l') +
                C(10, 24.6, 3.4) + C(23, 24.6, 3.4) + C(16.6, 25.6, 2.4) + C(10, 24.6, 1.2, 'h') + C(23, 24.6, 1.2, 'h') + C(16.6, 25.6, .9, 'h') +
                R(1, 29, 30, 1.6, .5, 'a'))
I['Glowmurals'] = (R(15.2, 2.5, 1.6, 3.5) + C(16, 2.4, 1.9, 'a') +
                   R(10, 5.5, 12, 9, 1.6) + R(7.8, 8, 2.4, 4, .6) + R(21.8, 8, 2.4, 4, .6) +
                   C(13.4, 9.2, 1.8, 'h') + C(18.6, 9.2, 1.8, 'h') + R(12.6, 11.8, 6.8, 1.4, .4, 'h') +
                   R(8.5, 15.5, 15, 10.5, 1.6) + R(3.8, 16.5, 3.8, 8.5, 1.5) + R(24.4, 16.5, 3.8, 8.5, 1.5) +
                   C(16, 20.6, 3, 'h') + P('M16 20.6 L17.6 19.2', 'k', ' style="stroke-width:1.2"') +
                   R(10.5, 26, 4.4, 4.5, .8) + R(17.1, 26, 4.4, 4.5, .8))

# ---- board structures and actions ------------------------------------------------
I['Bonfire'] = ''.join(R(2 + c*10, 2 + r*10, 8, 8, 1.4, 'a' if (r, c) == (1, 1) else 'b') for r in range(3) for c in range(3)) + P('M16 12 V20 M12 16 H20', 'l')
I['Consumption'] = (present(11.5, 1.5, 9) + P('M16 12.8 V14.6', 'k', ' style="stroke-width:1.8;stroke-dasharray:1.5 2"') +
                    R(5.5, 14.5, 21, 4.4, 1) + R(8, 18.5, 16, 11.5, 0) +
                    P('M8 24 H24 M16 18.5 V24 M12 24 V30', 'l', ' style="stroke-width:2.2"'))
I['Clean_Ash_Pit'] = (f'<g{rot(-18, 16, 8)}>{present(11.5, 2, 9)}</g>' + R(4, 11.5, 24, 3.6, 1) + P('M6 15 H26 L24 29.5 H8Z') +
                      P('M12 18 L12.6 26.5 M16 18 V26.5 M20 18 L19.4 26.5', 'l'))
I['Exchanges'] = P('M5 11 H22', 'k') + G('20.5,5.5 28,11 20.5,16.5', 'kh') + P('M27 21 H10', 'k') + G('11.5,15.5 4,21 11.5,26.5', 'kh')
I['Move_Vanities'] = R(7.6, 5.6, 4.8, 3.6, .8, 'a') + C(10, 17, 7.5) + C(10, 17, 5, 'h') + C(10, 17, 2.4) + arrow_r(19, 17, 29)
I['Replenish'] = (P('M26.5 12 A11 11 0 1 0 27 19.5', 'k') + G('22,11.5 28,13.5 29,7', 'kh') + present(11, 11, 10))
I['First_Player_token'] = bell() + P('M13 5 C11 2.5 9 3 9.5 5 C10 7 12.5 6.5 13 5Z M19 5 C21 2.5 23 3 22.5 5 C22 7 19.5 6.5 19 5Z', 'a')
I['Take_First_Player_token'] = f'<g transform="translate(-3 -2) scale(.78)">{bell()}</g>' + P('M20.5 18 C25 18 27 21 27 25', 'k') + G('22.5,24 27,30.5 31,24', 'kh')
I['Any'] = (C(16, 16, 13, 'k', ) .replace('class="k"', 'class="k" style="stroke-width:2;stroke-dasharray:3 2.6"') +
            P('M16 7.5 V20', 'k') + G('10.5,18 16,25 21.5,18', 'kh'))
I['Gain_Greywings'] = elf(-2.5, 1.5, .92) + plus_badge(25, 25, 6)
I['Deploy_Greywings'] = elf(-4.5, 1.5, .92) + C(25, 25, 6, 'a') + P('M22 25 H27.5 M25 22.5 L27.8 25 L25 27.5', 'l')
I['Flight_placement'] = elf(4.5, -1, .72) + R(1.5, 21.5, 29, 3.6, 1, 'a') + P('M5 25 V30 L9.5 25 M27 25 V30 L22.5 25', 'k', ' style="stroke-width:2"')
I['Foresee'] = (R(3.5, 3.5, 25, 25, 2) + R(6.5, 6.5, 19, 19, .8, 'h') +
                P('M8.5 16 Q16 8.2 23.5 16 Q16 23.8 8.5 16Z') + C(16, 16, 3.3, 'h') + C(16, 16, 1.5))
I['Vision'] = (P('M8.5 3 H23.5 A2.5 2.5 0 0 1 26 5.5 V18 H6 V5.5 A2.5 2.5 0 0 1 8.5 3Z') + G(star(16, 10.5, 4.6, 1.9, 5), 'h') +
               R(3.5, 16.5, 25, 5.5, 2, 'a') + R(5.5, 21.5, 3.2, 8, .6) + R(23.3, 21.5, 3.2, 8, .6) +
               C(4.2, 15.5, 2.4) + C(27.8, 15.5, 2.4))
I['Patronage'] = (G('10,17 6,30 10,27.5 13,30 15,19', 'b') + G('22,17 26,30 22,27.5 19,30 17,19', 'b') +
                  G(star(16, 12.5, 11, 8.6, 14), 'a') + C(16, 12.5, 6.2, 'h') + G(star(16, 12.8, 3.8, 1.6, 5), 'b'))
I['Draw_Tribute_card'] = (G('4,16 16,6.5 28,16', 'a') + R(8.5, 3.5, 15, 16, 1, 'ho') + P('M11.5 8 H20.5 M11.5 11 H20.5 M11.5 14 H17.5', 'k', ' style="stroke-width:1.4"') +
                          P('M4 15.5 L16 23.5 L28 15.5 V26.5 A2 2 0 0 1 26 28.5 H6 A2 2 0 0 1 4 26.5Z'))
I['Fulfil_Tribute_card'] = (R(4, 2.5, 18, 24, 1.6, 'ho') + P('M7.5 8 H18.5 M7.5 11.5 H18.5 M7.5 15 H15', 'k', ' style="stroke-width:1.5"') +
                            C(23, 22.5, 7.5, 'a') + P('M19.4 22.6 L22 25.2 L26.8 19.6', 'l', ' style="stroke-width:2.2"'))
I['Reset_Tribute_row'] = (envelope(12, 2.5, 17, 12) + envelope(8, 8, 17, 12) +
                          P('M11.5 27.5 A6.5 6.5 0 1 1 9.3 15.6', 'k', ' style="stroke-width:2.4"') + G('5.6,14.2 11.8,13.2 9.6,19.2', 'kh'))
I['Take_tiles_from_draft_row'] = (R(1.5, 20, 29, 3.2, 1) + R(4, 23, 2.6, 7, .5) + R(25.4, 23, 2.6, 7, .5) +
                                  present(4.5, 10.5, 9.5, 'b') + f'<g{rot(-12, 22, 8)}>{present(17, 2.5, 10)}</g>')
I['Replenish'] = I['Replenish']

# ---- new symbols (no legacy stem) ----------------------------------------------------
I['bow'] = (P('M16 15 C11 7 4 6 4.5 11.5 C5 16 11 17 16 15Z') + P('M16 15 C21 7 28 6 27.5 11.5 C27 16 21 17 16 15Z') +
            P('M15 16.5 L9 28 L12.5 26.5 L14 29.5 L16 18Z') + P('M17 16.5 L23 28 L19.5 26.5 L18 29.5 L16 18Z') +
            C(16, 15.2, 3.2, 'a') + P('M7.5 11 C9 10.5 12 12 14 14 M24.5 11 C23 10.5 20 12 18 14', 'l', ' style="stroke-width:1.2"'))
I['advent-star'] = (R(3.5, 3.5, 25, 25, 2) + R(6.5, 6.5, 19, 19, .8, 'h') + G(star(16, 16.8, 7.8, 3.3, 5), 'a') +
                    P('M28.5 6 L22 9 V27 L28.5 30Z', 'b'))
I['ornament'] = ornament_ball(16, 18.5, 11.5) + G(star(16, 21.5, 3.4, 1.4, 5), 'h')
I['peek'] = C(16, 16, 13.5) + C(16, 16, 10.8, 'h') + P('M8 16 Q16 8.8 24 16 Q16 23.2 8 16Z') + C(16, 16, 3, 'h') + C(16, 16, 1.4)
I['star'] = (P('M16 1 V5 M16 27 V31 M1 16 H5 M27 16 H31 M5.4 5.4 L8.2 8.2 M23.8 23.8 L26.6 26.6 M26.6 5.4 L23.8 8.2 M8.2 23.8 L5.4 26.6', 'k', ' style="stroke-width:1.8"') +
             G(star(16, 16.6, 10.5, 4.3, 5), 'a') + G(star(16, 16.6, 4.6, 1.9, 5), 'h'))
I['kids'] = (C(10.5, 10, 4.6) + P('M2.5 29.5 C2.5 20.5 6 17 10.5 17 C15 17 18.5 20.5 18.5 29.5Z') +
             C(22, 12, 4) + P('M15.5 29.5 C15.5 22 18.5 18.8 22 18.8 C25.5 18.8 28.5 22 28.5 29.5Z', 'a') +
             C(22, 12, 4, 'ho') + C(10.5, 10, 4.6, 'ho') + P('M6 9 C6.5 4.8 14.5 4.8 15 9 C12.5 7.6 8.5 7.6 6 9Z') +
             P('M18 11 C18.5 7.4 25.5 7.4 26 11 C24.5 9.8 22.5 9.4 21 10Z', 'a') + G(star(22, 3.2, 2.6, 1.1, 5), 'a'))
I['tailwind'] = (P('M3 11 H18 C22 11 23 6 19.5 5.5 C17 5.2 16.2 8 18 8.8', 'k') + P('M3 17 H25 C29.5 17 30 23.5 26 23.8 C23.4 24 22.8 21 24.6 20.5', 'k') +
                 P('M3 23 H13', 'k'))
I['nice'] = G(star(16, 17, 14.5, 6.4, 5), 'a') + C(12.6, 15.6, 1.3) + C(19.4, 15.6, 1.3) + P('M12.2 19.6 Q16 23.2 19.8 19.6', 'k', ' style="stroke-width:1.6"')
I['naughty'] = (P('M5 22 L4 15 L9 8.5 L17 6 L25 9 L28.5 16 L26.5 24 L19 27.5 L10 27Z') +
                P('M9.5 15.6 L14 17 M22.5 15.6 L18 17', 'l', ' style="stroke-width:1.8"') + C(12.4, 18.6, 1.2, 'h') + C(19.6, 18.6, 1.2, 'h') +
                P('M12.8 23.4 Q16 21 19.2 23.4', 'l', ' style="stroke-width:1.6"'))
I['regift-bin'] = R(3.5, 8, 25, 4, 1) + P('M5.5 11.5 H26.5 L24.5 29 H7.5Z') + R(12.5, 4.8, 7, 3.6, 1) + P('M11.5 15 L12 26 M16 15 V26 M20.5 15 L20 26', 'l')
I['clock'] = (P('M12.5 5.5 C10 2 7 3 8 5.2 C9 7 11.5 6.5 12.5 5.5Z M19.5 5.5 C22 2 25 3 24 5.2 C23 7 20.5 6.5 19.5 5.5Z', 'a') +
              C(16, 18, 12) + C(16, 18, 9.4, 'h') + P('M16 18 V11.5 M16 18 L20.6 20.4', 'k', ' style="stroke-width:2.2"') +
              P('M16 9.6 V10.8 M24.4 18 H23.2 M16 26.4 V25.2 M7.6 18 H8.8', 'k', ' style="stroke-width:1.4"') + C(16, 5.6, 2.4, 'a'))
I['bulb'] = bulb()

# ---- UI controls (replace the 10 lacquer seals) ------------------------------------------
I['ui-fit'] = P('M4 11 V4 H11 M21 4 H28 V11 M28 21 V28 H21 M11 28 H4 V21', 'k') + R(10, 10, 12, 12, 1.5)
I['ui-follow'] = C(16, 16, 10, 'k') + C(16, 16, 4) + P('M16 2 V7 M16 25 V30 M2 16 H7 M25 16 H30', 'k')
I['ui-mine'] = (R(9, 3, 13, 5, 1.5, 'a') + P('M10 8 H21 V17 L26.5 22 C29 24.5 27 30 23 28.5 L13 24 C10.5 23 10 21 10 19Z') +
                P('M10.5 12 H20.5 M10.5 15.5 H20.5', 'l'))
I['ui-music'] = P('M12 23 V6 L26 3 V20', 'k') + E(9, 23.5, 4, 3.2) + E(23, 20.5, 4, 3.2)
I['ui-mute'] = I['ui-music'] + P('M4 4 L28 28', 'k', ' style="stroke-width:3"')
I['ui-new'] = present(5, 9, 16, 'b') + G(star(24.5, 8, 6.5, 2.4, 4), 'a')
I['ui-sound'] = (bell(13, 16, .82) + P('M24 11 Q27 16 24 21 M27.5 7.5 Q32 16 27.5 24.5', 'k', ' style="stroke-width:2"'))
I['ui-soundx'] = bell(13, 16, .82) + P('M23 11 L30 18 M30 11 L23 18', 'k', ' style="stroke-width:2.4"')
I['ui-table'] = R(2, 9, 28, 14, 2) + R(4.5, 11.5, 10, 9, 1, 'h') + R(17.5, 11.5, 10, 9, 1, 'h') + R(5, 23, 3, 6, .5) + R(24, 23, 3, 6, .5)
I['ui-undo'] = P('M10 12 H20 C25.5 12 27.5 16 27.5 19 C27.5 23 25 26.5 19 26.5 H12', 'k') + G('11.5,5.5 4,12 11.5,18.5', 'kh')
I['ui-speed'] = G('3,7 14,16 3,25', 'b') + G('15,7 26,16 15,25', 'a') + R(27, 7, 3, 18, 1)

LEGACY = ['Any', 'Bone-dice', 'Bonfire', 'Clean_Ash_Pit', 'Consumption', 'Deploy_Greywings', 'Dewgems', 'Draw_Tribute_card',
          'Exchanges', 'Favour', 'First_Player_token', 'Flight_placement', 'Foresee', 'Fulfil_Tribute_card', 'Gain_Greywings',
          'Glims', 'Glowmurals', 'Greywing', 'Influence', 'Lantern', 'Masks', 'Move_Vanities', 'Multiplier', 'Patronage',
          'Preacher', 'Replenish', 'Reset_Tribute_row', 'Sail', 'Take_First_Player_token', 'Take_tiles_from_draft_row',
          'Tribute', 'Vision', 'Wax', 'Wild', 'Wild_token']
NEW = ['bow', 'advent-star', 'ornament', 'peek', 'star', 'kids', 'tailwind', 'nice', 'naughty', 'regift-bin', 'clock', 'bulb']
UI = ['ui-fit', 'ui-follow', 'ui-mine', 'ui-music', 'ui-mute', 'ui-new', 'ui-sound', 'ui-soundx', 'ui-table', 'ui-undo', 'ui-speed']
assert set(I) == set(LEGACY + NEW + UI), set(I) ^ set(LEGACY + NEW + UI)

STYLE = f'''
.b,.a{{stroke:var(--ic-k,none);stroke-width:var(--ic-kw,1.4px);stroke-linejoin:round;vector-effect:non-scaling-stroke;paint-order:stroke}}
.b{{fill:var(--ic-b,currentColor)}} .a{{fill:var(--ic-a,currentColor)}}
.h{{fill:var(--ic-h,{PAPER})}}
.fc{{fill:var(--ic-f,var(--ic-h,{PAPER}))}}
.ho{{fill:var(--ic-h,{PAPER});stroke:var(--ic-o,currentColor);stroke-width:1.6}}
.l{{fill:none;stroke:var(--ic-l,{PAPER});stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}}
.k{{fill:none;stroke:var(--ic-s,currentColor);stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}}
.kh{{fill:var(--ic-s,currentColor)}}
.q1{{fill:var(--q1,{PAPER})}} .q2{{fill:var(--q2,currentColor)}} .q3{{fill:var(--q3,{PAPER})}} .q4{{fill:var(--q4,currentColor)}}
'''

def build():
    out = ['<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">',
           '<!-- The Claus Contingency · icon sprite · generated by tools/build_icons.py; do not hand-edit -->',
           f'<style>{re.sub(r"\.(b|a|h|ho|l|k|kh|q[1-4]|fc)\b", r".i-\1", STYLE)}</style>']
    for k in LEGACY + NEW + UI:
        body = re.sub(r'class="(\w+)"', r'class="i-\1"', I[k])
        out.append(f'<symbol id="{k}" viewBox="0 0 32 32">{body}</symbol>')
    out.append('</svg>')
    return '\n'.join(out)

if __name__ == '__main__':
    root = pathlib.Path(__file__).resolve().parent.parent
    (root / 'theme' / 'icons.svg').write_text(build())
    print(len(I), 'symbols')
