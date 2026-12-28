"""
The glass objects of the landing page.

quiz.glass  one object for each of the level test's twenty questions, with the
            parts that move when the question is answered, and the cap at the end
page.glass  the objects the pieces of the YES mark gather into between sections

    Blender -b --factory-startup --python docs/blender/objects.py -- <out folder> [name …]
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
from glasslib import *

ARGS = sys.argv[sys.argv.index('--') + 1:]
OUT, ONLY = ARGS[0], ARGS[1:]
reset()
quiz, page = Kit(), Kit()
TAU = 2 * math.pi


def add(kit, name, parts, pivots=None, tris=1300, voxel=.024, smooth=7, center=True, unit=None):
    if ONLY and name not in ONLY: return
    n = tris if isinstance(tris, (list, tuple)) else [max(260, int(tris / len(parts)))] * len(parts)
    kit.add(name, [melt(join(p) if isinstance(p, list) else p, voxel, smooth, t) for p, t in zip(parts, n)], center=center, pivots=pivots, unit=unit)


def soft(points, n=7, closed=False): return catmull(points, n, closed)
def shear(P, k=.24): return [(x + y * k, y) for x, y in P]
def at(a, r, c=(0, 0)): return (c[0] + r * math.cos(math.radians(a)), c[1] + r * math.sin(math.radians(a)))


# ═════════════════ the test ═════════════════

def dumbbell():
    p = [cyl(.115, 1.1, rot=(0, 0, 90))]
    for s in (-1, 1):
        p += [cyl(.56, .2, (s * .56, 0, 0), (0, 0, 90)), cyl(.42, .17, (s * .77, 0, 0), (0, 0, 90)), cyl(.27, .13, (s * .93, 0, 0), (0, 0, 90)), cyl(.12, .16, (s * 1.03, 0, 0), (0, 0, 90))]
    add(quiz, 'dumbbell', [p], tris=2000)


def hourglass():
    bulb = soft([(.02, -.86), (.42, -.84), (.55, -.62), (.47, -.34), (.2, -.11), (.085, 0), (.2, .11), (.47, .34), (.55, .62), (.42, .84), (.02, .86)], 5)
    frame = [cyl(.74, .13, (0, y, 0)) for y in (-.95, .95)] + [cyl(.62, .1, (0, y, 0)) for y in (-.85, .85)]
    frame += [cyl(.055, 1.8, (.64 * math.cos(a), 0, .64 * math.sin(a))) for a in (math.radians(d) for d in (90 + 45, 90 + 165, 90 + 285))]
    add(quiz, 'hourglass', [frame, [lathe(bulb)]], tris=[1300, 800], unit=1.02)


def note():
    a, b = (-.56, -.62), (.5, -.42)
    p = [sphere(1, (a[0], a[1], 0), (.33, .235, .2), (0, 0, 24)), sphere(1, (b[0], b[1], 0), (.33, .235, .2), (0, 0, 24))]
    sa, sb = a[0] + .28, b[0] + .28
    p += [tube([(sa, a[1] + .05, 0), (sa, .72, 0)], .07, smooth=False), tube([(sb, b[1] + .05, 0), (sb, .92, 0)], .07, smooth=False)]
    p += [plate([[(sa - .07, .5), (sb + .07, .7), (sb + .07, 1.0), (sa - .07, .8)]], .19)]
    add(quiz, 'note', [p], tris=1500)


def alarm():
    body = [cyl(.7, .36, rot=(90, 0, 0)), torus(.68, .1, (0, 0, .16)), torus(.68, .08, (0, 0, -.16)), cyl(.05, .2, (0, .76, 0))]
    body += [tube([at(-125, .7) + (0,), at(-125, 1.0) + (.05,)], .085, smooth=False), tube([at(-55, .7) + (0,), at(-55, 1.0) + (.05,)], .085, smooth=False)]
    body += [box(.045, .1 if d % 90 else .16, .06, at(d, .5) + (.19,), (0, 0, d - 90)) for d in range(0, 360, 30)]
    def bell(d):
        x, y = at(d, .93)
        return [lathe(soft([(.0, .2), (.17, .16), (.29, .02), (.32, -.1)], 4) + [(.0, -.1)], loc=(x, y, 0), rot=(0, 0, d - 90)), sphere(.06, at(d, 1.16) + (0,), seg=16)]
    ham = [tube([(0, .7, 0), (0, 1.02, 0)], .035, smooth=False), sphere(.09, (0, 1.05, 0), seg=16)]
    hour = [tube([(0, 0, .25), at(148, .28) + (.25,)], .05, smooth=False), sphere(.075, (0, 0, .25), seg=16)]
    minute = [tube([(0, 0, .29), at(60, .44) + (.29,)], .038, smooth=False)]
    c = [(at(d, .7) + (0,)) for d in (128, 52)]
    add(quiz, 'alarm', [body, bell(128), bell(52), ham, hour, minute], pivots=[(0, 0, 0), c[0], c[1], (0, .7, 0), (0, 0, .25), (0, 0, .29)], tris=[1500, 330, 330, 200, 160, 130], center=False, unit=1.18)


def stamp():
    doc = [box(1.9, .1, 1.45, (0, -.72, 0))] + [box(w, .06, .07, (-.86 + w / 2 + .12, -.655, z), ) for w, z in ((1.0, -.52), (1.45, -.34), (1.25, -.16), (.55, .02), (.5, .2))]
    st = [lathe([(0, -.6), (.44, -.6), (.44, -.44), (.36, -.4), (.16, -.28), (.11, -.02), (.13, .12), (.24, .24), (.3, .42), (.25, .6), (.12, .7), (0, .72)])]
    seal = [torus(.3, .035, (.42, -.65, .3), (90, 0, 0)), tube([(.28, -.65, .3), (.38, -.65, .41), (.58, -.65, .17)], .042, smooth=False)]
    move(st[0], (.42, .02, .3))
    add(quiz, 'stamp', [doc, st, seal], pivots=[(0, -.72, 0), (.42, -.6, .3), (.42, -.65, .3)], tris=[1000, 900, 420], center=False, unit=1.0)


def house():
    wall = [(-.62, -.8), (-.2, -.8), (-.2, -.18), (.2, -.18), (.2, -.8), (.62, -.8), (.62, .12), (0, .66), (-.62, .12)]
    front = plate([wall, circle(.13, (0, .25), 28)], .3, (0, 0, .3))
    back = plate([[(-.62, -.8), (.62, -.8), (.62, .12), (0, .66), (-.62, .12)]], .62, (0, 0, -.12))
    roof = plate([[(-.92, .02), (-.8, -.08), (0, .62), (.8, -.08), (.92, .02), (0, .84)]], 1.1, (0, 0, .02))
    door = [box(.36, .58, .07, (0, -.5, .42)), sphere(.045, (.11, -.5, .48), seg=14)]
    add(quiz, 'house', [[front, back, roof, box(.2, .46, .22, (.46, .56, -.1)), box(1.5, .1, 1.2, (0, -.84, .04))], door], pivots=[(0, 0, 0), (-.18, -.5, .42)], tris=[2100, 260], center=False, unit=1.0)


def balloons():
    prof = soft([(.0, -.56), (.05, -.55), (.24, -.36), (.42, -.02), (.4, .3), (.24, .5), (.0, .56)], 5)
    parts, piv = [], []
    for x, y, z, s, t in ((-.5, .3, -.1, .92, 9), (.52, .22, .02, .88, -11), (.02, .56, .2, 1, 0)):
        r = math.radians(t); foot = (x + .6 * s * math.sin(r), y - .6 * s * math.cos(r), z)
        string = tube([foot, (foot[0] * .6 + .04, foot[1] - .34, z * .6), (foot[0] * .25 - .03, -.86, z * .3), (0, -1.12, 0)], .017)
        parts.append([lathe(prof, loc=(x, y, z), rot=(0, 0, t)), move(from_cone(.075, .1), (foot[0], foot[1], z), (0, 0, t), s), string]); piv.append((0, -1.12, 0))
        move(parts[-1][0], (x * (1 - s), y * (1 - s), z * (1 - s)), (0, 0, 0), s)
    add(quiz, 'balloons', parts, pivots=piv, tris=2000, center=False, unit=1.16, voxel=.022, smooth=3)


def from_cone(r, h): return cyl(r, h, r2=.02, seg=20)


def magnifier():
    c = (-.26, .3)
    d = (math.cos(math.radians(-45)), math.sin(math.radians(-45)))
    p = lambda k: (c[0] + d[0] * k, c[1] + d[1] * k, 0)
    ring = [torus(.62, .1, (*c, 0)), tube([p(.66), p(.92)], .075, smooth=False), tube([p(.92), p(1.62)], .145, smooth=False), torus(.13, .05, p(.94), (0, 90, 0), 40, 14)]
    move(ring[3], (0, 0, 0))
    lens = sphere(1, (*c, 0), (.57, .57, .15))
    add(quiz, 'magnifier', [ring, [lens]], tris=[1300, 560], pivots=[(*c, 0), (*c, 0)], center=False, unit=1.05, smooth=6)


def signpost():
    def board(y, w, s, z=.1):
        o = [(-.5 * w, -.17), (.36 * w, -.17), (.36 * w + .22, 0), (.36 * w, .17), (-.5 * w, .17)]
        return plate([[(s * x + s * .14, y + v) for x, v in o]], .13, (0, 0, z))
    pole = [cyl(.07, 2.1, (0, -.02, 0)), sphere(.12, (0, 1.06, 0), seg=20), lathe([(0, -1.12), (.4, -1.12), (.38, -1.02), (.12, -.95), (0, -.95)])]
    add(quiz, 'signpost', [pole, [board(.66, 1.25, 1)], [board(.2, 1.1, -1)], [board(-.26, .95, 1)]], pivots=[(0, 0, 0), (0, .66, 0), (0, .2, 0), (0, -.26, 0)], tris=[700, 330, 330, 330], center=False, unit=1.12, smooth=4)


def leafs(w, thick, bow, lift, d=0):                       # half of an open book, seen along its height
    top = soft([(0, lift * .3), (w * .16, lift), (w * .5, lift * .82), (w, bow)], 6)
    return top + [(w + d, bow - thick), (w * .5, lift * .82 - thick - .02), (w * .16, lift - thick - .05), (0, -.06)]


def book():
    H = 1.5
    parts = []
    body = []
    for s in (1, -1):
        L = [(s * x, z) for x, z in leafs(1.02, .16, .1, .26)]
        body.append(plate([L], H - .12, rot=(90, 0, 0)))
        cover = soft([(0, -.12), (.2, .02), (.6, -.0), (1.12, -.14)], 5)
        body.append(plate([[(s * x, z) for x, z in cover + [(x, z - .075) for x, z in reversed(cover)]]], H, rot=(90, 0, 0)))
    parts.append(body)
    for k in range(3):
        top = soft([(0, .1), (.17, .3 + k * .012), (.5, .26 + k * .02), (.99 - k * .03, .15 + k * .03)], 6)
        parts.append([plate([top + [(x, z - .035) for x, z in reversed(top)]], H - .16, rot=(90, 0, 0))])
    add(quiz, 'book', parts, pivots=[(0, 0, 0)] + [(0, 0, .1)] * 3, tris=[1500, 220, 220, 220], center=False, unit=1.13, voxel=.021, smooth=3)


def sun():
    rays = []
    for i in range(12):
        a, L = 30 * i, (.98 if i % 2 == 0 else .86)
        rays.append(tube([at(a, .68) + (0,), at(a, L) + (0,)], .072 if i % 2 == 0 else .055, smooth=False))
    add(quiz, 'sun', [[sphere(.5, scale=(1, 1, .8))], rays], pivots=[(0, 0, 0)] * 2, tris=[700, 1500], center=False, unit=1.05, smooth=3)


def rings():
    add(quiz, 'rings', [[torus(.52, .125, (-.36, 0, 0), (0, 18, 0))], [torus(.52, .125, (.36, 0, 0), (64, 0, 0))]], pivots=[(-.36, 0, 0), (.36, 0, 0)], tris=1900, center=False, unit=1.0, smooth=0)


def calendar():
    body = [plate([rrect(1.7, 1.62, .2, (0, -.06))], .3, bevel=.05), plate([rrect(1.7, .42, .16, (0, .56))], .4, bevel=.05)]
    body += [torus(.12, .036, (x, .82, 0), (0, 90, 0), 32, 12) for x in (-.5, 0, .5)]
    def leaf(z):
        dots = [box(.17, .15, .07, (-.54 + .36 * i, .1 - .3 * j, z + .03)) for i in range(4) for j in range(3)]
        return [plate([rrect(1.52, 1.12, .1, (0, -.24))], .06, (0, 0, z))] + dots
    add(quiz, 'calendar', [body, leaf(.22), leaf(.25)], pivots=[(0, 0, 0), (0, .34, .22), (0, .34, .25)], tris=[1300, 900, 900], center=False, unit=1.0, smooth=3)


def umbrella():
    bm = bmesh.new(); n, m = 64, 14; skin = []
    for side, (R, t) in enumerate(((1.0, 0), (.93, .05))):
        rows = []
        for i in range(m + 1):
            u = i / m; row = []
            for j in range(n):
                a = TAU * j / n; sc = abs(math.sin(a * 4)); r = R * math.sin(u * 1.42); y = .92 * math.cos(u * 1.42) - t
                r *= 1 - .05 * u ** 2 * sc; y += .13 * u ** 4 * sc
                row.append(bm.verts.new((r * math.cos(a), y - .02, r * math.sin(a))) if i else None)
            if i == 0: v = bm.verts.new((0, .92 - t - .02, 0)); row = [v] * n
            rows.append(row)
        skin.append(rows)
    for rows in skin:
        for A, B in zip(rows, rows[1:]):
            for j in range(n):
                q = [A[j], A[(j + 1) % n], B[(j + 1) % n], B[j]]; q = [v for i, v in enumerate(q) if v not in q[:i]]
                bm.faces.new(q)
    for j in range(n): bm.faces.new((skin[0][m][j], skin[0][m][(j + 1) % n], skin[1][m][(j + 1) % n], skin[1][m][j]))
    canopy = [from_bmesh(bm), tube([(0, .86, 0), (0, 1.08, 0)], .045, smooth=False)]
    hook = [(0, .85, 0), (0, -.6, 0), (0, -.82, 0)] + [(.17 - .17 * math.cos(math.radians(a)), -.82 - .17 * math.sin(math.radians(a)), 0) for a in range(30, 181, 30)] + [(.34, -.74, 0)]
    add(quiz, 'umbrella', [canopy, [tube(hook, .05, smooth=False)]], pivots=[(0, .8, 0), (0, 0, 0)], tris=[1900, 500], center=False, unit=1.1, smooth=2)


def jigsaw():
    def edge(a, b, kind):                                   # straight, knob (1) or hollow (-1)
        ax, ay = a; dx, dy = b[0] - ax, b[1] - ay; L = math.hypot(dx, dy); ux, uy = dx / L, dy / L; nx, ny = uy, -ux
        if not kind: return [a]
        P = [(0, 0), (.36, 0), (.42, .03)] + [(.5 + .135 * math.cos(math.radians(t)), .15 + .135 * math.sin(math.radians(t))) for t in range(205, -26, -23)] + [(.58, .03), (.64, 0)]
        return [(ax + ux * L * s + nx * L * h * kind, ay + uy * L * s + ny * L * h * kind) for s, h in P]
    S, g = .86, .012
    parts, piv = [], []
    plan = {(0, 0): (0, 1, -1, 0), (1, 0): (0, 0, 1, -1), (1, 1): (-1, 0, 0, 1), (0, 1): (1, -1, 0, 0)}   # low, right, top, left
    for (i, j), k in plan.items():
        x0, y0 = (i - 1) * S + g, (j - 1) * S + g; x1, y1 = x0 + S - 2 * g, y0 + S - 2 * g
        c = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
        out = [p for e in range(4) for p in edge(c[e], c[(e + 1) % 4], k[e])]
        parts.append([plate([out], .3)]); piv.append(((x0 + x1) / 2, (y0 + y1) / 2, 0))
    add(quiz, 'puzzle', parts, pivots=piv, tris=2600, center=False, unit=1.0, voxel=.02, smooth=5)


def watch():
    body = [cyl(.7, .2, rot=(90, 0, 0)), torus(.7, .11), cyl(.1, .16, (0, .87, 0)), cyl(.14, .1, (0, .97, 0)), torus(.17, .045, (0, 1.16, 0))]
    body += [box(.05, .13 if d % 90 else .2, .07, at(d, .5) + (.11,), (0, 0, d - 90)) for d in range(0, 360, 30)]
    move(join(body[:0]) if False else body[0])
    hour = [tube([(0, 0, .17), at(125, .3) + (.17,)], .05, smooth=False), sphere(.08, (0, 0, .17), seg=16)]
    minute = [tube([(0, 0, .21), at(38, .5) + (.21,)], .036, smooth=False)]
    add(quiz, 'watch', [body, hour, minute], pivots=[(0, 0, 0), (0, 0, .17), (0, 0, .21)], tris=[2100, 170, 130], center=False, unit=1.36)


def quill():
    spine = soft([(-.5, -1.12), (-.36, -.7), (-.12, -.1), (.14, .5), (.52, 1.1)], 8)
    P = np.array(spine); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; N = np.stack([-T[:, 1], T[:, 0]], 1)
    k = np.linspace(0, 1, len(P)); w = np.interp(k, [0, .3, .38, .6, .85, 1], [0, .02, .2, .3, .22, 0])
    cut = lambda i, d: 1 - (.45 if i % 9 == d else 0)
    A = [tuple(P[i] + N[i] * w[i] * cut(i, 4)) for i in range(9, len(P))]; B = [tuple(P[i] - N[i] * w[i] * .82 * cut(i, 7)) for i in range(9, len(P))]
    vane = blow([A + B[::-1]], .1, rim=.03, cell=.016)
    shaft = tube([(*p, .02) for p in spine[:-2]], .042, smooth=False)
    nib = cyl(.045, .22, (-.555, -1.27, .02), (0, 0, -19), r2=.045)
    tip = cyl(.012, .2, (-.62, -1.46, .02), (0, 0, -19), r2=.05)
    add(quiz, 'quill', [[vane, shaft, nib, tip]], tris=1700, voxel=.02, smooth=3)


def cycle():
    parts = []
    for a0 in (20, 200):
        arcp = [at(a, .72) + (0,) for a in range(a0, a0 + 118, 8)]
        e = a0 + 120; c = at(e + 6, .72)
        parts.append([tube(arcp, .115, smooth=False), cyl(.27, .42, (*c, 0), (0, 0, e + 12), r2=.02, seg=40)])
    add(quiz, 'cycle', parts, pivots=[(0, 0, 0)] * 2, tris=1500, center=False, unit=1.0, smooth=6)


def university():
    base = [box(2.0, .13, .86, (0, -.82, 0)), box(1.8, .13, .74, (0, -.7, 0))]
    cols, piv = [], []
    for x in (-.66, -.22, .22, .66):
        cols.append([lathe(soft([(.0, -.64), (.14, -.64)], 2) + [(.14, -.57), (.1, -.53), (.092, -.1), (.085, .18), (.12, .24), (.14, .31), (0, .31)], 28, (x, 0, .16))]); piv.append((x, -.64, .16))
    roof = [box(1.86, .14, .76, (0, .38, 0)), plate([[(-1.0, .45), (1.0, .45), (0, .98)]], .76), cyl(.1, .1, (0, .66, .4), (90, 0, 0))]
    add(quiz, 'university', [base, *cols, roof], pivots=[(0, -.8, 0), *piv, (0, .38, 0)], tris=[420, 300, 300, 300, 300, 560], center=False, unit=1.0, smooth=4)


def pencil():
    p = [cyl(.19, 1.35, (0, .12, 0), seg=6), cyl(.03, .42, (0, -.76, 0), r2=.19, seg=30), cyl(.21, .16, (0, .86, 0)), cyl(.18, .2, (0, 1.0, 0))]
    p[1] = cyl(.03, .42, (0, -.76, 0), r2=.19, seg=30)
    x = [(-.95 + 1.6 * i / 40, -1.02 + .06 * math.sin(i * .8) * (1 - i / 60), 0) for i in range(41)]
    add(quiz, 'pencil', [p, [tube(x, .032, smooth=False)]], pivots=[(0, -.98, 0), (-.95, -1.02, 0)], tris=[1200, 420], center=False, unit=1.12, voxel=.021, smooth=4)


def cap(kit=quiz):
    board = plate([[(0, .98), (-.98, 0), (0, -.98), (.98, 0)]], .1, (0, .3, 0), (-90, 0, 0), bevel=.03)
    skull = lathe(soft([(.0, .24), (.52, .22), (.56, .0), (.55, -.34)], 4) + [(.47, -.38), (0, -.2)])
    cord = [tube([(0, .39, 0), (.36, .4, .36), (.62, .34, .5), (.66, .1, .52), (.66, -.12, .52)], .026), sphere(.075, (0, .4, 0), seg=16), sphere(.07, (.66, -.14, .52), seg=16), cyl(.1, .34, (.66, -.36, .52), r2=.05, seg=20)]
    add(kit, 'cap', [[board, skull], cord], pivots=[(0, .3, 0), (.62, .34, .5)], tris=[1300, 520], center=False, unit=1.02)


# ═════════════════ the page ═════════════════

def band():                                                # 8.5, drawn in the slant of the YES mark
    eight = rrect(1.16, 1.9, .42)
    eight = [(x * (1 - .07 * math.exp(-((y + .02) / .16) ** 2)), y) for x, y in resample(eight, .05)]
    h1, h2 = rrect(.44, .4, .15, (0, .42)), rrect(.46, .44, .16, (0, -.42))
    five = [(-.5, .95), (.56, .95), (.56, .6), (-.16, .6), (-.16, .28)]
    five += soft([(-.16, .28), (.12, .31), (.42, .2), (.57, -.06), (.58, -.4), (.44, -.74), (.14, -.93), (-.2, -.95)], 6)
    five += [(-.56, -.95), (-.56, -.6)] + soft([(-.56, -.6), (-.16, -.6), (.1, -.55), (.21, -.38), (.2, -.17), (.07, -.05), (-.16, -.04)], 6) + [(-.5, -.04)]
    dot = rrect(.38, .36, .12, (0, -.77))
    P = lambda loops, dx: blow([[(x + dx + y * .2, y) for x, y in l] for l in loops], .3, rim=.07, evenly=.036, cell=.014)
    add(page, 'band', [P([eight, h1, h2], -.92), P([dot], .02), P([five], .86)], pivots=[(-.92, 0, 0), (0, -.77, 0), (.86, 0, 0)], tris=[2400, 420, 2100], voxel=.024, smooth=11)


def resample(P, d):
    out = []
    for a, b in zip(P, P[1:] + P[:1]):
        n = max(1, int(math.dist(a, b) / d))
        out += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
    return out


def steps():                                               # the CEFR scale, A1 to C1
    parts, piv, w, gap = [], [], .3, .1
    for i, h in enumerate((.42, .66, .92, 1.2, 1.5)):
        x = (i - 2) * (w + gap)
        parts.append([plate([rrect(w, h, .1, (x, -.75 + h / 2))], .3, bevel=.07)]); piv.append((x, -.75, 0))
    add(page, 'steps', parts, pivots=piv, tris=2200, center=False, unit=.95, smooth=5)


def trophy():
    cup = lathe(soft([(.1, -.18), (.3, -.06), (.52, .3), (.56, .8), (.6, .9)], 5) + [(.5, .9), (.46, .3), (.0, .06)])
    stem = lathe([(0, -.96), (.46, -.96), (.46, -.78), (.36, -.74), (.34, -.62), (.14, -.54), (.09, -.36), (.14, -.18), (.2, -.12), (0, -.1)])
    hs = [tube([(s * .5, .72, 0), (s * .84, .74, 0), (s * .88, .44, 0), (s * .66, .2, 0), (s * .4, .12, 0)], .062) for s in (-1, 1)]
    add(page, 'trophy', [[cup, stem, *hs]], tris=2600)


def target():
    rings_ = [torus(.9, .1), torus(.56, .1), sphere(.2, scale=(1, 1, .7))]
    web = [cyl(.86, .07, (0, 0, -.06), (90, 0, 0))]
    arrow = [tube([(0, 0, .12), (.62, .6, .72)], .045, smooth=False)] + [plate([[(0, 0), (.26, .05), (.34, .2), (.1, .16)]], .035, (.5, .5, .62), (0, -40, a)) for a in (12, 58)]
    add(page, 'target', [rings_ + web, arrow], pivots=[(0, 0, 0), (0, 0, .12)], tris=[2200, 420], center=False, unit=1.0, smooth=5)


def bubble():
    r = rrect(1.9, 1.3, .42, (0, .16), 10)
    i = min(range(len(r)), key=lambda k: math.dist(r[k], (-.55, -.49)))
    tail = r[:i + 1] + [(-.5, -.5), (-.66, -.98), (-.12, -.49)] + r[i + 1:]
    k = [p for p in r if not (-.53 < p[0] < -.1 and p[1] < 0)]
    low = [j for j, p in enumerate(k) if p[1] < -.4 and p[0] <= -.5]
    j = low[-1]
    shape = k[:j + 1] + [(-.52, -.49), (-.7, -.96), (-.1, -.49)] + k[j + 1:]
    dots = [[sphere(.13, (x, .16, .26), (1, 1, .8), seg=20)] for x in (-.48, 0, .48)]
    add(page, 'bubble', [[blow([shape], .3, rim=.09, cell=.016)], *dots], pivots=[(0, 0, 0)] + [(x, .16, .26) for x in (-.48, 0, .48)], tris=[1500, 150, 150, 150], center=False, unit=1.0, smooth=8)


def phone():                                               # the site's own phone icon, blown up
    d = 'M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384'
    add(page, 'phone', [blow([svg(d)], .3, rim=.1, cell=.015)], tris=2000, smooth=12)


def plane():
    def fold(P, t=.035):
        a, b, c = (Vector(p) for p in P); n = (b - a).cross(c - a).normalized() * t
        bm = bmesh.new(); u = [bm.verts.new(p + n) for p in (a, b, c)]; d = [bm.verts.new(p - n) for p in (a, b, c)]
        bm.faces.new(u); bm.faces.new(d[::-1])
        for i in range(3): bm.faces.new((u[i], d[i], d[(i + 1) % 3], u[(i + 1) % 3]))
        return from_bmesh(bm)
    nose, L, R, tl, tr, keel = (1.05, 0, 0), (-.85, .06, .78), (-.85, .06, -.78), (-.78, 0, .12), (-.78, 0, -.12), (-.66, -.46, 0)
    add(page, 'plane', [[fold((nose, L, tl)), fold((nose, R, tr)), fold((nose, tl, keel)), fold((nose, tr, keel))]], tris=1000, voxel=.017, smooth=3)


def pin():
    p = lathe(soft([(.0, -1.0), (.06, -.92), (.26, -.52), (.52, -.05), (.62, .32), (.5, .72), (.24, .93), (.0, .98)], 6))
    add(page, 'pin', [[p], [torus(.27, .085, (0, .34, .5))]], tris=[1200, 500], center=False, unit=1.0, smooth=4)


for f in (dumbbell, hourglass, note, alarm, stamp, house, balloons, magnifier, signpost, book, sun, rings, calendar, umbrella, jigsaw, watch, quill, cycle, university, pencil, cap): f()
if quiz.items: quiz.save(os.path.join(OUT, 'quiz.glass'))
for f in (band, steps, trophy, target, bubble, phone, plane, pin, lambda: cap(page)): f()
if page.items: page.save(os.path.join(OUT, 'page.glass'))
