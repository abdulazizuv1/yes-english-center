"""
Tools shared by the scripts that model the landing page's glass objects.

Axes are those of the web page, not Blender's: x right, y up, z towards the
visitor. Every object is built from simple solids, melted into one body
(voxel remesh + smoothing, so joints get soft fillets like blown glass),
thinned out, and packed into a small binary file that src/modules/stage
draws in the browser.
"""
import bpy, bmesh, json, math, gzip, struct
import numpy as np
from mathutils import Vector, Matrix, Quaternion
from mathutils.bvhtree import BVHTree


# ─────────────────────────── scene ───────────────────────────

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def from_bmesh(bm, name='m'):
    me = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return link(bpy.data.objects.new(name, me))


def apply(ob):
    """Bakes modifiers and the object's own transform into its mesh."""
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    me.transform(ob.matrix_world)
    new = link(bpy.data.objects.new(ob.name, me))
    bpy.data.objects.remove(ob, do_unlink=True)
    return new


def move(ob, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    if isinstance(scale, (int, float)):
        scale = (scale,) * 3
    m = Matrix.Translation(loc)
    for axis, a in zip('XYZ', rot):
        m = m @ Matrix.Rotation(math.radians(a), 4, axis)
    m = m @ Matrix.Diagonal((*scale, 1))
    ob.data.transform(m)
    return ob


# ─────────────────────────── solids ───────────────────────────

def sphere(r=1, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), seg=40):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r)
    return move(from_bmesh(bm), loc, rot, scale)


def box(w, h, d, loc=(0, 0, 0), rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    ob = from_bmesh(bm)
    move(ob, scale=(w, h, d))
    return move(ob, loc, rot)


def cyl(r, h, loc=(0, 0, 0), rot=(0, 0, 0), r2=None, seg=48):
    """Along y unless turned."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    ob = move(from_bmesh(bm), rot=(-90, 0, 0))
    return move(ob, loc, rot)


def torus(R, r, loc=(0, 0, 0), rot=(0, 0, 0), a=64, b=20):
    """In the picture plane (its axis is z) unless turned."""
    bm = bmesh.new()
    rings = []
    for i in range(a):
        u = 2 * math.pi * i / a
        rings.append([bm.verts.new(((R + r * math.cos(2 * math.pi * j / b)) * math.cos(u),
                                    (R + r * math.cos(2 * math.pi * j / b)) * math.sin(u),
                                    r * math.sin(2 * math.pi * j / b))) for j in range(b)])
    for i in range(a):
        for j in range(b):
            bm.faces.new((rings[i][j], rings[(i + 1) % a][j], rings[(i + 1) % a][(j + 1) % b], rings[i][(j + 1) % b]))
    return move(from_bmesh(bm), loc, rot)


def lathe(profile, seg=56, loc=(0, 0, 0), rot=(0, 0, 0)):
    """profile: [(radius, y)…] from bottom to top, turned around y."""
    bm = bmesh.new()
    rings = []
    for r, y in profile:
        if r < 1e-4:
            rings.append([bm.verts.new((0, y, 0))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / seg), y, r * math.sin(2 * math.pi * i / seg))) for i in range(seg)])
    for A, B in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            if len(A) == 1 and len(B) == 1:
                continue
            if len(A) == 1:
                bm.faces.new((A[0], B[j], B[i]))
            elif len(B) == 1:
                bm.faces.new((A[i], A[j], B[0]))
            else:
                bm.faces.new((A[i], A[j], B[j], B[i]))
    for R in (rings[0], rings[-1]):
        if len(R) > 1:
            bm.faces.new(R)
    return move(from_bmesh(bm), loc, rot)


def tube(points, r, loc=(0, 0, 0), rot=(0, 0, 0), smooth=True, res=10):
    cu = bpy.data.curves.new('t', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = 5
    cu.use_fill_caps = True
    pts = catmull(points, res) if smooth and len(points) > 2 else points
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts):
        p.co = (*q, 1)
    ob = apply(link(bpy.data.objects.new('t', cu)))
    # round ends
    for e in (pts[0], pts[-1]):
        ob = join([ob, sphere(r, e, seg=20)])
    return move(ob, loc, rot)


def plate(loops, depth, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0):
    """A flat shape (outer outline first, then its holes) cut out of a sheet."""
    cu = bpy.data.curves.new('p', 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = depth / 2 - bevel
    cu.bevel_depth = bevel
    cu.bevel_resolution = 5
    cu.offset = -bevel
    for l in loops:
        sp = cu.splines.new('POLY')
        sp.points.add(len(l) - 1)
        for p, q in zip(sp.points, l):
            p.co = (q[0], q[1], 0, 1)
        sp.use_cyclic_u = True
    ob = apply(link(bpy.data.objects.new('p', cu)))
    weld(ob)
    return move(ob, loc, rot)


def weld(ob, d=1e-4):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=d)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()


def join(obs):
    bm = bmesh.new()
    for o in obs:
        bm.from_mesh(o.data)
        bpy.data.objects.remove(o, do_unlink=True)
    me = bpy.data.meshes.new('j')
    bm.to_mesh(me)
    bm.free()
    return link(bpy.data.objects.new('j', me))


# ─────────────────────────── 2D outlines ───────────────────────────

def catmull(P, n=8, closed=False):
    P = [np.array(p, float) for p in P]
    ext = [P[-1], *P, P[0], P[1]] if closed else [2 * P[0] - P[1], *P, 2 * P[-1] - P[-2]]
    out = []
    for a, b, c, d in zip(ext, ext[1:], ext[2:], ext[3:]):
        for k in range(n):
            t = k / n
            out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    if not closed:
        out.append(P[-1])
    return [tuple(p) for p in out]


def ngon(n, r, start=90, center=(0, 0)):
    return [(center[0] + r * math.cos(math.radians(start + 360 * i / n)), center[1] + r * math.sin(math.radians(start + 360 * i / n))) for i in range(n)]


def circle(r, center=(0, 0), n=48):
    return ngon(n, r, 0, center)


def rrect(w, h, r, center=(0, 0), n=8):
    out = []
    for sx, sy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            out.append((center[0] + sx * (w / 2 - r) + r * math.cos(a), center[1] + sy * (h / 2 - r) + r * math.sin(a)))
    return out


def arc(r, a0, a1, center=(0, 0), n=24):
    return [(center[0] + r * math.cos(math.radians(a0 + (a1 - a0) * k / n)), center[1] + r * math.sin(math.radians(a0 + (a1 - a0) * k / n))) for k in range(n + 1)]


def svg(path, size=24, n=10):
    """The outline of a one-loop icon path (M L H V A C Z, both cases), centred, 2 units wide."""
    import re
    tok = re.findall(r'[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)', path); i = 0; p = np.zeros(2); out = []
    need = dict(m=2, l=2, h=1, v=1, a=7, c=6, z=0); cmd = ''
    while i < len(tok):
        if tok[i].isalpha(): cmd = tok[i]; i += 1
        k = need[cmd.lower()]; a = [float(x) for x in tok[i:i + k]]; i += k; rel = p if cmd.islower() else np.zeros(2); c = cmd.lower()
        if c in 'ml': p = rel + a; out.append(p); cmd = {'m': 'l', 'M': 'L'}.get(cmd, cmd)
        elif c == 'h': p = np.array([rel[0] + a[0], p[1]]); out.append(p)
        elif c == 'v': p = np.array([p[0], rel[1] + a[0]]); out.append(p)
        elif c == 'c':
            q = [p, rel + a[:2], rel + a[2:4], rel + a[4:]]
            out += [(1 - t) ** 3 * q[0] + 3 * (1 - t) ** 2 * t * q[1] + 3 * (1 - t) * t * t * q[2] + t ** 3 * q[3] for t in np.linspace(0, 1, n + 1)[1:]]; p = q[3]
        elif c == 'a':
            r, large, sweep, e = a[0], a[3], a[4], rel + a[5:]
            d = (e - p) / 2; h = np.linalg.norm(d); r = max(r, h); m = (p + e) / 2
            o = math.sqrt(max(r * r - h * h, 0)) * np.array([-d[1], d[0]]) / (h or 1) * (1 if large != sweep else -1); ctr = m + o
            t0 = math.atan2(*(p - ctr)[::-1]); t1 = math.atan2(*(e - ctr)[::-1])
            if sweep and t1 < t0: t1 += 2 * math.pi
            if not sweep and t1 > t0: t1 -= 2 * math.pi
            out += [ctr + r * np.array([math.cos(t), math.sin(t)]) for t in np.linspace(t0, t1, n + 1)[1:]]; p = e
    k = 2 / size
    return [((x - size / 2) * k, (size / 2 - y) * k) for x, y in out]


# ─────────────────────────── blown shapes ───────────────────────────

def inside(px, py, loops):
    """Even-odd test for arrays of points against closed outlines."""
    hit = np.zeros(px.shape, bool)
    for l in loops:
        P = np.array(l); Q = np.roll(P, -1, 0)
        for (x1, y1), (x2, y2) in zip(P, Q):
            if y1 == y2: continue
            c = (y1 > py) != (y2 > py)
            hit ^= c & (px < (x2 - x1) * (py - y1) / (y2 - y1) + x1)
    return hit


def blow(loops, height, rim=.1, power=.42, cell=.012, evenly=None):
    """
    A flat outline blown up like glass: the height is that of a soap film
    stretched over the outline, so wide strokes swell more than thin ones and
    no ridge appears anywhere. Returns a closed body, z on both sides of 0.
    """
    A = np.concatenate([np.array(l) for l in loops]); lo, hi = A.min(0) - cell * 4, A.max(0) + cell * 4
    nx, ny = (np.ceil((hi - lo) / cell)).astype(int) + 1
    X, Y = np.meshgrid(lo[0] + np.arange(nx) * cell, lo[1] + np.arange(ny) * cell)
    M = inside(X, Y, loops)
    f = np.zeros_like(X); w = 1.94
    red = (np.add.outer(np.arange(ny), np.arange(nx)) % 2 == 0)
    for _ in range(900):                                    # ∇²f = -1 inside, 0 on the outline
        for half in (red, ~red):
            n = np.zeros_like(f); n[1:-1, 1:-1] = (f[:-2, 1:-1] + f[2:, 1:-1] + f[1:-1, :-2] + f[1:-1, 2:]) / 4 + cell * cell / 4
            m = M & half; f[m] += w * (n[m] - f[m])
    top = evenly or f.max()
    z = np.where(M, rim + (height - rim) * np.clip(f / top, 0, 1.4) ** power, 0)
    bm = bmesh.new(); ids = {}
    inner = M.copy()
    ys, xs = np.nonzero(inner)
    for y, x in zip(ys, xs):
        ids[y, x] = (bm.verts.new((X[y, x], Y[y, x], z[y, x])), bm.verts.new((X[y, x], Y[y, x], -z[y, x])))
    cells = [(y, x) for y, x in zip(ys, xs) if all(k in ids for k in ((y, x + 1), (y + 1, x), (y + 1, x + 1)))]
    for y, x in cells:
        q = [ids[k] for k in ((y, x), (y, x + 1), (y + 1, x + 1), (y + 1, x))]
        bm.faces.new([a[0] for a in q]); bm.faces.new([a[1] for a in reversed(q)])
    bm.edges.ensure_lookup_table()
    wall = [e for e in bm.edges if e.is_boundary and e.verts[0].co.z > 0]
    under = {a[0]: a[1] for a in ids.values()}
    for e in wall:
        a, b = e.verts
        try: bm.faces.new((a, b, under[b], under[a]))
        except ValueError: pass
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    return from_bmesh(bm)


# ─────────────────────────── melting ───────────────────────────

def melt(ob, voxel=.022, smooth=10, tris=1400):
    """One body with soft joints; returns the thinned mesh with smooth normals."""
    md = ob.modifiers.new('r', 'REMESH')
    md.mode = 'VOXEL'
    md.voxel_size = voxel
    md.use_smooth_shade = True
    if smooth:
        s = ob.modifiers.new('s', 'SMOOTH')
        s.factor = .5
        s.iterations = smooth
    dense = apply(ob)
    n = sum(len(p.vertices) - 2 for p in dense.data.polygons)
    thin = link(bpy.data.objects.new('thin', dense.data.copy()))
    if n > tris:
        d = thin.modifiers.new('d', 'DECIMATE')
        d.ratio = tris / n
        thin = apply(thin)
    return pack(thin, normals_from=dense)


def pack(ob, normals_from=None):
    """numpy arrays: positions, smooth normals, triangles, glass thickness."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.ensure_lookup_table()
    bm.normal_update()
    V = np.array([v.co[:] for v in bm.verts], np.float32)
    N = np.array([v.normal[:] for v in bm.verts], np.float32)
    F = np.array([[v.index for v in f.verts] for f in bm.faces], np.int32)
    tree = BVHTree.FromBMesh(bm)
    if normals_from is not None:
        src = normals_from.data
        src_tree = BVHTree.FromPolygons([v.co[:] for v in src.vertices], [tuple(p.vertices) for p in src.polygons])
        vn = np.array([v.normal[:] for v in src.vertices], np.float32)
        for i, p in enumerate(V):
            hit, _, face, _ = src_tree.find_nearest(Vector(p.tolist()))
            if face is None:
                continue
            ids = src.polygons[face].vertices
            w = np.array([1 / (1e-6 + (src.vertices[k].co - hit).length) for k in ids])
            m = (vn[list(ids)] * w[:, None]).sum(0)
            N[i] = m / (np.linalg.norm(m) or 1)
        bpy.data.objects.remove(normals_from, do_unlink=True)
    T = np.zeros(len(V), np.float32)
    for i, (p, n) in enumerate(zip(V, N)):
        d = Vector((-n).tolist())
        hit = tree.ray_cast(Vector(p.tolist()) + d * 2e-3, d)
        T[i] = hit[3] if hit[0] is not None else 0
    bm.free()
    bpy.data.objects.remove(ob, do_unlink=True)
    return dict(v=V, n=N, f=F, t=T)


# ─────────────────────────── file ───────────────────────────

def _planes(a):
    """Differences from one value to the next, low bytes first: packs far better."""
    a = a.astype(np.int32).ravel()
    d = ((np.diff(a, prepend=0) + 32768) & 0xffff) - 32768      # wraps like the browser's int16
    return ((d << 1) ^ (d >> 31)).astype(np.uint32)

def _u16(a):
    z = _planes(a) & 0xffff
    return (z & 255).astype('u1').tobytes() + (z >> 8).astype('u1').tobytes()

def _u8(a):
    a = a.astype(np.int32).ravel()
    return (np.diff(a, prepend=0) & 255).astype('u1').tobytes()

def _tidy(p):
    """Neighbouring triangles and vertices next to each other in the file."""
    v, f = p['v'], p['f']
    c = v[f].mean(1); lo, hi = c.min(0), c.max(0)
    g = ((c - lo) / np.maximum(hi - lo, 1e-9) * 1023).astype(np.int64)
    def spread(x):
        for sh, m in ((16, 0x030000FF), (8, 0x0300F00F), (4, 0x030C30C3), (2, 0x09249249)): x = (x | (x << sh)) & m
        return x
    f = f[np.argsort(spread(g[:, 0]) | spread(g[:, 1]) << 1 | spread(g[:, 2]) << 2, kind='stable')]
    used, first = np.unique(f.ravel(), return_index=True)
    order = used[np.argsort(first)]
    back = np.full(len(v), -1); back[order] = np.arange(len(order))
    return dict(v=v[order], n=p['n'][order], t=p['t'][order], f=back[f])


class Kit:
    """
    [u32 header length][header JSON][streams], gzipped.
    Per object: x, y, z (int16 of its own box), nx, ny, nz (int8), glass
    thickness (uint8), then its triangles (uint16) part by part. All are
    stored as differences, split into byte planes (kit.js puts them back).
    """
    def __init__(self):
        self.items, self.blob, self.extra = {}, b'', {}

    def _put(self, b):
        at = len(self.blob); self.blob += b
        return at

    def add(self, name, parts, center=True, pivots=None, unit=None):
        parts = [_tidy(p) for p in parts]
        lo = np.min([p['v'].min(0) for p in parts], 0)
        hi = np.max([p['v'].max(0) for p in parts], 0)
        c = (lo + hi) / 2 if center else np.zeros(3)
        s = unit or float(np.abs(np.concatenate([(lo - c), (hi - c)])).max())
        V = np.concatenate([p['v'] for p in parts]); N = np.concatenate([p['n'] for p in parts]); T = np.concatenate([p['t'] for p in parts])
        q = np.clip(np.round((V - c) / s * 32767), -32767, 32767).astype(np.int32)
        n = np.round(np.clip(N, -1, 1) * 127).astype(np.int32)
        t = np.clip(T / s * 255, 0, 255).astype(np.int32)
        count, tris, F = 0, [], []
        for p in parts:
            F.append(p['f'] + count); tris.append(int(len(p['f']))); count += len(p['v'])
        assert count < 65536, name
        it = dict(at=self._put(b''.join([_u16(q[:, 0]), _u16(q[:, 1]), _u16(q[:, 2]), _u8(n[:, 0]), _u8(n[:, 1]), _u8(n[:, 2]), _u8(t), _u16(np.concatenate(F))])),
                  verts=count, tris=tris, pv=[len(p['v']) for p in parts], scale=round(s, 5),
                  size=[round(float(x), 4) for x in (hi - lo) / s])
        if pivots:
            it['pivots'] = [[round(float((a - b) / s), 4) for a, b in zip(p, c)] for p in pivots]
        self.items[name] = it
        print(f"  {name:12s} parts {len(parts)}  verts {count:5d}  tris {sum(tris):5d}")

    def save(self, path):
        import os
        data = {}
        for k, arr in self.extra.items():            # int16 tracks: [frame][piece][channel]
            data[k] = dict(shape=list(arr.shape), at=self._put(b''.join(_u16(arr[:, i, c]) for i in range(arr.shape[1]) for c in range(arr.shape[2]))))
        head = json.dumps(dict(items=self.items, data=data), separators=(',', ':')).encode()
        raw = struct.pack('<I', len(head)) + head + self.blob
        with open(path, 'wb') as fh:
            fh.write(gzip.compress(raw, 9, mtime=0))
        print(f"saved {os.path.basename(path)}: {len(raw) // 1024} KB, packed {os.path.getsize(path) // 1024} KB, tris {sum(sum(i['tris']) for i in self.items.values())}")
