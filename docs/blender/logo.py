"""
The YES mark in glass: outline traced from image/logo.webp, melted into one
body, cracked into pieces along Voronoi planes, and blown apart by Blender's
rigid-body solver. The browser plays that recording backwards when the page
opens (the word assembles) and forwards as the visitor scrolls.

    Blender -b --factory-startup --python docs/blender/logo.py -- <out file>
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glasslib import *

OUT = sys.argv[sys.argv.index('--') + 1]
PIECES, FRAMES, STEP = 54, 96, 4

S = 1 / 100                      # logo pixels → Blender units
flip = lambda P: [((x - 376) * S, (120 - y) * S) for x, y in P]

Y_ = flip([(13.5, 62), (39, 62), (77.5, 137), (38, 213.5), (128, 213.5), (168, 136), (278, 62), (507, 62)]
          + catmull([(507, 62), (513, 51), (523, 38), (540, 26)], 6)[1:]
          + [(256, 26), (158.5, 90), (130, 26), (33, 26)])
bowl = catmull([(649, 213.5), (671, 209), (692, 198), (708, 183), (717, 164), (716, 144), (705, 126), (685, 109), (662, 97), (639, 87), (612, 77.5)], 5)
hook = catmull([(612, 77.5), (605.5, 70), (612, 62), (628, 61.5)], 5)
back = catmull([(629, 26), (590, 26.5), (565, 31), (548, 41), (536, 54), (527, 70), (525, 85), (528, 97), (538, 109), (553, 119.5), (605, 145), (621, 155)], 5)
tail = catmull([(621, 155), (628, 166), (620, 176.5), (603, 179.5)], 5)
ES = flip([(145.5, 213.5)] + bowl + hook[1:] + [(721, 61.5), (740, 26)] + back + tail[1:]
          + [(349, 179.5), (369, 135.5), (470, 135.5), (488, 99), (388, 99), (400, 71), (311, 71), (254, 179.5), (164, 179.5)])

sc = reset()
solid = [blow([Y_], .30, rim=.07, evenly=.031), blow([ES], .30, rim=.07, evenly=.031)]
packed = []
whole = []
for i, ob in enumerate(solid):
    md = ob.modifiers.new('r', 'REMESH'); md.mode = 'VOXEL'; md.voxel_size = .026; md.use_smooth_shade = True
    sm = ob.modifiers.new('s', 'SMOOTH'); sm.factor = .5; sm.iterations = 22
    dense = apply(ob)
    thin = link(bpy.data.objects.new('thin', dense.data.copy()))
    n = sum(len(p.vertices) - 2 for p in dense.data.polygons)
    d = thin.modifiers.new('d', 'DECIMATE'); d.ratio = 4200 / n
    thin = apply(thin)
    coarse = link(bpy.data.objects.new('coarse', thin.data.copy()))
    c = coarse.modifiers.new('d', 'DECIMATE'); c.ratio = .42
    coarse = apply(coarse); whole.append(coarse.data.copy()); bpy.data.objects.remove(coarse, do_unlink=True)
    packed.append(pack(thin, normals_from=dense))

kit = Kit()
kit.add('logo', packed, center=False, unit=3.8)

# ── cracks: every piece is the part of the word closest to its own seed ──
rng = np.random.default_rng(7)
bm = bmesh.new()
for me in whole: bm.from_mesh(me)
bmesh.ops.triangulate(bm, faces=bm.faces)
tri = np.array([[v.co[:] for v in f.verts] for f in bm.faces]); bm.free()
area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) / 2
pick = tri[rng.choice(len(tri), 6000, p=area / area.sum())]
w = rng.dirichlet((1, 1, 1), 6000)
cloud = (pick * w[:, :, None]).sum(1); cloud[:, 2] *= .35
seeds = cloud[rng.choice(len(cloud), PIECES, replace=False)]
for _ in range(14):                                   # Lloyd: even the pieces out
    near = ((cloud[:, None] - seeds[None]) ** 2).sum(2).argmin(1)
    seeds = np.array([cloud[near == k].mean(0) if (near == k).any() else seeds[k] for k in range(PIECES)])
seeds[:, 2] += rng.uniform(-.05, .05, PIECES)
seeds[:, :2] += rng.normal(0, .045, (PIECES, 2))

pieces = []
for k, s in enumerate(seeds):
    order = np.argsort(((seeds - s) ** 2).sum(1))[1:18]
    for me in whole:
        b = bmesh.new(); b.from_mesh(me)
        for j in order:
            if not b.verts: break
            no = Vector((seeds[j] - s).tolist()); mid = Vector(((seeds[j] + s) / 2).tolist())
            if min(no.dot(v.co - mid) for v in b.verts) > 0:
                bmesh.ops.delete(b, geom=b.verts[:], context='VERTS'); break
            if max(no.dot(v.co - mid) for v in b.verts) <= 0: continue
            r = bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], dist=1e-5, plane_co=mid, plane_no=no, clear_outer=True)
            cut = [e for e in b.edges if e.is_boundary]
            if cut: bmesh.ops.holes_fill(b, edges=cut, sides=0)
        if len(b.verts) < 4: b.free(); continue
        # a cut can leave separate crumbs: each becomes a piece of its own
        left = set(b.verts)
        while left:
            st = [left.pop()]; isl = set(st)
            while st:
                for e in st.pop().link_edges:
                    for v in e.verts:
                        if v in left: left.discard(v); isl.add(v); st.append(v)
            ids = {v: i for i, v in enumerate(isl)}
            fs = {f for v in isl for f in v.link_faces}
            me2 = bpy.data.meshes.new('piece')
            me2.from_pydata([v.co[:] for v in isl], [], [[ids[v] for v in f.verts] for f in fs]); me2.update()
            vol = bmesh.new(); vol.from_mesh(me2); vv = abs(vol.calc_volume()); vol.free()
            if vv > 2e-4: pieces.append((vv, me2))
        b.free()
print('pieces', len(pieces), 'volumes', sorted(round(p[0], 3) for p in pieces)[:6], '…', round(max(p[0] for p in pieces), 3))

obs = []
for vol, me in pieces:
    c = np.mean([v.co[:] for v in me.vertices], 0)
    me.transform(Matrix.Translation((-c).tolist()))
    ob = link(bpy.data.objects.new('piece', me)); ob.location = c.tolist(); ob['vol'] = vol; obs.append(ob)
obs.sort(key=lambda o: o.location.x)

# flat, sharp faces: glass edges must not be smoothed over
def hard(ob, limit=38):
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.004)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(3), verts=bm.verts, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.normal_update()
    cosl = math.cos(math.radians(limit)); V, N, F, seen = [], [], [], {}
    for f in bm.faces:
        ids = []
        for l in f.loops:
            n = Vector()
            for g in l.vert.link_faces:
                if g.normal.dot(f.normal) > cosl: n += g.normal * g.calc_area()
            n = n.normalized() if n.length > 1e-9 else f.normal
            key = (l.vert.index, round(n.x, 1), round(n.y, 1), round(n.z, 1))
            if key not in seen: seen[key] = len(V); V.append(l.vert.co[:]); N.append(n[:])
            ids.append(seen[key])
        F.append(ids)
    tree = BVHTree.FromBMesh(bm); T = []
    for p, n in zip(V, N):
        d = -Vector(n); h = tree.ray_cast(Vector(p) + d * 2e-3, d); T.append(h[3] if h[0] is not None else 0)
    bm.free()
    return dict(v=np.array(V, np.float32), n=np.array(N, np.float32), f=np.array(F, np.int32), t=np.array(T, np.float32))

kit.add('pieces', [hard(o) for o in obs], center=False, unit=1.0)

# ── the burst: every piece gets a shove away from a blow behind the word and
#    a spin of its own; the solver takes over at frame 5, with the collisions ──
sc.gravity = (0, 0, 0)
sc.frame_start, sc.frame_end = 1, FRAMES
bpy.ops.rigidbody.world_add()
col = bpy.data.collections.new('rb'); sc.collection.children.link(col); sc.rigidbody_world.collection = col
blow = np.array([.1, -.35, -1.7])
for o in obs:
    col.objects.link(o)
    b = o.rigid_body
    b.type = 'ACTIVE'; b.mass = max(.05, o['vol'] * 6); b.collision_shape = 'CONVEX_HULL'
    b.friction = .2; b.restitution = .6; b.linear_damping = .3; b.angular_damping = .1; b.collision_margin = 0
    home = np.array(o.location[:]); d = home - blow; far = np.linalg.norm(d); d /= far
    v = d * rng.uniform(2.2, 4.6) * (1.15 if far < 2.6 else .8)
    v[2] = abs(v[2]) * rng.uniform(.7, 1.9) + rng.uniform(.1, .9) - (rng.random() < .22) * 4.2
    v[:2] += rng.normal(0, .55, 2)
    axis = rng.normal(0, 1, 3); axis /= np.linalg.norm(axis); spin = rng.uniform(1.2, 4.2)
    o.rotation_mode = 'QUATERNION'
    for f, held in ((1, True), (4, True), (5, False)):
        t = min(f - 1, 3) / 24
        o.location = (home + v * t).tolist(); o.rotation_quaternion = Quaternion(axis.tolist(), spin * t)
        if held: o.keyframe_insert('location', frame=f); o.keyframe_insert('rotation_quaternion', frame=f)
        b.kinematic = held; b.keyframe_insert('kinematic', frame=f)
sc.rigidbody_world.point_cache.frame_end = FRAMES
track = []
for f in range(1, FRAMES + 1):
    sc.frame_set(f); dg = bpy.context.evaluated_depsgraph_get()
    if (f - 1) % STEP == 0:
        row = []
        for o in obs:
            m = o.evaluated_get(dg).matrix_world; q = m.to_quaternion(); row.append([*m.translation, q.x, q.y, q.z, q.w])
        track.append(row)
track = np.array(track, np.float32)
for f in range(1, len(track)):                        # keep quaternions on one side for blending
    s = np.sign((track[f, :, 3:] * track[f - 1, :, 3:]).sum(1)); s[s == 0] = 1; track[f, :, 3:] *= s[:, None]
print('burst', track.shape, 'reach', np.abs(track[-1, :, :3]).max(0).round(2), 'at 1/3', np.abs(track[8, :, :3]).max(0).round(2))
P = np.clip(track[:, :, :3] / 40 * 32767, -32767, 32767).round().astype('<i2'); Q = (track[:, :, 3:] * 32767).round().astype('<i2')
kit.extra['burst'] = np.concatenate([P, Q], 2)
kit.save(OUT)
