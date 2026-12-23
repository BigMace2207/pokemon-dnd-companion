"""The swamp's plants and ground, one of each; src/scene/nature.ts scatters them. Same axes as hut.py."""
import math, random
import bmesh, bpy
from mathutils import Vector as V, noise
M = {n: kit.mat(n, c, roughness=r) for n, c, r in [("Bark", "#5a4a3a", .9), ("Leaf", "#56663a", .8), ("HangingMoss", "#6c7558", .9), ("Reed", "#5f7a3c", .7), ("Cattail", "#4b2e1a", .9), ("Lily", "#3f7a3f", .4), ("Ground", "#2d3818", .9)]}
R = random.Random(11)

def obj(name, bm, mats, smooth=True):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(M[m])
    if smooth: me.shade_smooth()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o

def tube(bm, uv, path, rad, sides, slot, rep, flare=None):
    rings, dist = [], 0
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized(); a = t.cross(V((0, 1, .13))).normalized(); b = a.cross(t)
        if i: dist += (p - path[i - 1]).length
        rings.append(([bm.verts.new(p + (a * math.cos(k) + b * math.sin(k)) * rad[i] * (flare(k, p.z) if flare else 1)) for k in (2 * math.pi * j / sides for j in range(sides))], dist))
    for (r0, d0), (r1, d1) in zip(rings, rings[1:]):
        for j in range(sides):
            k = (j + 1) % sides; f = bm.faces.new((r0[j], r0[k], r1[k], r1[j])); f.material_index = slot; f.smooth = True
            for l, u in zip(f.loops, ((j, d0), (j + 1, d0), (j + 1, d1), (j, d1))): l[uv].uv = (u[0] / sides * rep, u[1] / 1.6)

def card(bm, uv, base, up, side, w, h, slot):
    vs = [bm.verts.new(p) for p in (base - side * w / 2, base + side * w / 2, base + side * w / 2 + up * h, base - side * w / 2 + up * h)]
    f = bm.faces.new(vs); f.material_index = slot
    for l, u in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): l[uv].uv = (u[0], 1 - u[1]) if slot == 2 else u   # moss hangs from the top of its picture

def tree(name, seed, H, base, sides=22, limbs=9):
    r = random.Random(seed); bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); lobes = r.choice((5, 6, 7)); ph = r.random() * 6; lean = V((r.uniform(-.07, .07), r.uniform(-.07, .07), 0))
    zs = [-.7, -.2, .15, .45, .8, 1.25, 1.9, 2.8, 4, 5.5, 7.2, 9, H]; at = lambda z: V((0, 0, z)) + lean * max(z, 0) + V((noise.noise(V((seed, z * .3, 0))), noise.noise(V((seed, 9, z * .3))), 0)) * .28 * min(1, max(z, 0) / 3)
    rad = [base * (.36 * (1 - .06 * max(z, 0) / 1.2 * .8) + .64 * math.exp(-max(z, 0) * 1.05)) for z in zs]
    flare = lambda k, z: 1 + .75 * math.exp(-max(z, 0) * .85) * (max(0, math.cos(k * lobes / 1 + ph + .4 * math.sin(k * 2 + ph))) ** 1.4 - .28) + .06 * noise.noise(V((math.cos(k) * 2, math.sin(k) * 2, z + seed)))
    tube(bm, uv, [at(z) for z in zs], [max(.05, x) for x in rad], sides, 0, 3, flare)
    for i in range(limbs):
        z = r.uniform(3.6, H - .8); a = i * 2.4 + r.uniform(-.4, .4); L = r.uniform(1.5, 3.3) * (1.15 - z / H * .5); d = V((math.cos(a), math.sin(a), 0)); p0 = at(z)
        path = [p0, p0 + d * L * .35 + V((0, 0, .25)), p0 + d * L * .7 + V((0, 0, .32 + r.uniform(-.1, .15))), p0 + d * L + V((0, 0, .1))]
        tube(bm, uv, path, [.085, .06, .038, .012], 6, 0, 1)
        for q in range(6):
            b = path[1].lerp(path[3], r.random()); y = r.uniform(0, 6.28); s = V((math.cos(y), math.sin(y), 0)); up = (V((0, 0, .5)) + V((-s.y, s.x, 0)) * r.uniform(-1, 1) + d * .5).normalized(); w = r.uniform(1.0, 1.7); card(bm, uv, b - up * .12, up, s, w, w, 1)
        for q in range(4):
            b = path[0].lerp(path[3], r.uniform(.25, 1)) + V((0, 0, .12)); y = r.uniform(0, 3.14); l = r.uniform(.9, 2.3); card(bm, uv, b, V((0, 0, -1)), V((math.cos(y), math.sin(y), 0)), l * .42, l, 2)
    return obj(name, bm, ["Bark", "Leaf", "HangingMoss"], False)

tree("TreeA", 3, 11.5, .95); tree("TreeB", 8, 10.5, .75, limbs=8); tree("TreeC", 21, 12.5, 1.15, 26, 10); tree("TreeFar", 5, 12, .7, 9, 4)

for n, seed, cat in (("ReedsA", 1, 0), ("ReedsB", 2, 4)):
    r = random.Random(seed); bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap")
    for i in range(26):
        a = r.random() * 6.28; p = V((math.cos(a), math.sin(a), 0)) * r.random() ** .6 * .34; h = r.uniform(.6, 1.5); d = V((math.cos(a + r.uniform(-.8, .8)), math.sin(a), 0)); s = V((-d.y, d.x, 0)); w = r.uniform(.011, .019); bend = r.uniform(.1, .55); prev = None
        for k in range(6):
            t = k / 5; c = p + V((0, 0, -.25 + (h + .25) * t * (1 - .18 * bend * t))) + d * bend * h * t ** 2.4; ww = w * (1 - t ** 2.2) + .0008; row = (bm.verts.new(c - s * ww), bm.verts.new(c + s * ww))
            if prev:
                f = bm.faces.new((prev[0], prev[1], row[1], row[0])); f.smooth = True
                for l, u in zip(f.loops, ((0, t - .2), (1, t - .2), (1, t), (0, t))): l[uv].uv = u
            prev = row
    for i in range(cat):
        a = r.random() * 6.28; p = V((math.cos(a) * .2, math.sin(a) * .2, -.2)); tp = p + V((r.uniform(-.1, .1), r.uniform(-.1, .1), r.uniform(1.4, 1.8))); u = (tp - p).normalized()
        tube(bm, uv, [p, p.lerp(tp, .5), tp], [.006, .005, .003], 5, 0, 1); c = tp - u * .12; tube(bm, uv, [c - u * .115, c - u * .1, c, c + u * .085, c + u * .1], [.004, .017, .019, .016, .003], 9, 1, 1)
    obj(n, bm, ["Reed", "Cattail"], False)

for n, seed in (("LilyA", 1), ("LilyB", 2)):
    r = random.Random(seed); bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); K = 30; gap = .17; rings = []
    for t in (.03, .35, .7, .93, 1): rings.append([bm.verts.new((math.cos(a) * t * (1 + .02 * math.sin(a * 5 + seed)), math.sin(a) * t * (1 + .02 * math.sin(a * 5 + seed)), .012 + .02 * t * math.sin(a * 3 + seed) * t + (.05 if t == 1 else 0) * (.5 + .5 * math.sin(a * 2 + seed * 2)))) for a in (gap + (2 * math.pi - 2 * gap) * i / K for i in range(K + 1))])
    for r0, r1 in zip(rings, rings[1:]):
        for i in range(K):
            f = bm.faces.new((r0[i], r1[i], r1[i + 1], r0[i + 1])); f.smooth = True
            for l in f.loops: l[uv].uv = (l.vert.co.x * .5 + .5, l.vert.co.y * .5 + .5)
    obj(n, bm, ["Lily"], False)

bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); tube(bm, uv, [V((0, 0, z)) + V((z * .1, 0, 0)) for z in (-.3, 0, .15, .3, .4, .44)], [.13, .1, .07, .05, .035, .008], 10, 0, 1, lambda k, z: 1 + .18 * math.sin(k * 3 + z * 9)); obj("Knee", bm, ["Bark"], False)

bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); S, K = 64, 96; g = []
def height(x, y):
    d = math.hypot(x, (y - 1) * .95); n = noise.fractal(V((x * .13, y * .13, 4)), 1, 2, 4); rim = max(0, d - 10) * .085; front = math.exp(-(x / 5.5) ** 2) * max(0, min(1, (-y - 1) / 6)) * 3
    return min(1.6, -.75 + rim + n * 1.05 * min(1, max(0, d - 5) / 5) - front)
for j in range(K + 1): g.append([bm.verts.new((x, y, height(x, y))) for x, y in ((S * (i / K - .5), S * (j / K - .5)) for i in range(K + 1))])
for j in range(K):
    for i in range(K):
        q = (g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i])
        if max(v.co.z for v in q) < -.12: continue
        f = bm.faces.new(q); f.smooth = True
        for l in f.loops: l[uv].uv = (l.vert.co.x / 2.2, l.vert.co.y / 2.2)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS"); obj("Banks", bm, ["Ground"], False)
if params.get("spread"):   # for the preview only: stand them side by side
    for i, n in enumerate(("TreeA", "TreeB", "TreeC", "TreeFar", "ReedsA", "ReedsB", "LilyA", "LilyB", "Knee")): bpy.data.objects[n].location = (i * 4 - 14, 0, 0)
    bpy.data.objects.remove(bpy.data.objects["Banks"])
