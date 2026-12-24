"""The swamp hut and everything in it. Build (from portfolio/):
  python <second brain>/scripts/blender_gen.py build models/hut.py --out public/models/hut.glb --origin keep --force --param bake=true --param bakedir=<a temp folder>
Writes hut.glb plus ao.png and light.png (baked onto the second UV set of every Static_* mesh).
Blender axes: x right, y back, z up, water at z 0, deck at 0.6. Material names are what src/scene/materials.ts dresses.
furniture.py (boards, run before the board meshes are closed) and props.py (everything loose) are parts of this script.
"""
import math
import random
import bmesh
import bpy
from mathutils import Matrix, Vector

R = random.Random(7)
V = Vector
DECK = 0.6
roof_z = lambda x: 4.7 - (1.85 / 3.2) * abs(x)

M = {n: kit.mat(n, c, metallic=m, roughness=r) for n, c, m, r in [
    ("WoodOut", "#5b4632", 0, .8), ("WoodIn", "#76573a", 0, .7), ("WoodDark", "#3b2b1e", 0, .75), ("Shingle", "#4a4236", 0, .9),
    ("WoodTable", "#80593a", 0, .55), ("Veneer", "#6b4326", 0, .4), ("PlasticBlack", "#17171a", 0, .45), ("PlasticWhite", "#eef1f3", 0, .22),
    ("PlasticGrey", "#8d979c", 0, .5), ("Chrome", "#c9ccd1", .9, .25), ("Silver", "#a9adb3", .5, .38), ("PhoneRed", "#a3201b", 0, .25),
    ("PhoneDark", "#5e1512", 0, .3), ("Cream", "#efe2c8", 0, .5), ("Paper", "#f2ead8", 0, .9), ("CVPaper", "#f7f3ea", 0, .9),
    ("MapPaper", "#d9c594", 0, .9), ("ScreenRed", "#6f2626", 0, .7), ("DiceRed", "#c0392f", 0, .2), ("DiceBlue", "#2f58b0", 0, .2),
    ("MiniRed", "#a83a36", 0, .6), ("MiniBlue", "#3a5da8", 0, .6), ("MiniGreen", "#478a4b", 0, .6), ("MiniDark", "#44355f", 0, .6),
    ("Steel", "#9aa0a6", .9, .35), ("Iron", "#24221f", .7, .55), ("Stone", "#7d8386", 0, .8), ("Speaker", "#1b1b1e", .1, .6),
    ("Mesh", "#2a2a2e", .4, .6), ("WoodFurn", "#7d5632", 0, .6), ("WoodLoose", "#6d4c30", 0, .65), ("WoodWorn", "#6b5a47", 0, .8), ("Bakelite", "#2a1a12", 0, .4), ("Brass", "#8a6a34", .9, .4),
    ("Copper", "#8a4a2c", .9, .35), ("Tin", "#7d8078", .9, .5), ("Ivory", "#d8cba8", 0, .4), ("Ceramic", "#cdbfa2", 0, .35), ("Rope", "#8f7a55", 0, .95), ("Leather", "#5a3520", 0, .6), ("Linen", "#d8ccb4", 0, .95),
    ("Wool", "#4a5340", 0, .95), ("Curtain", "#6d2a22", 0, .95), ("Rug", "#7c2a20", 0, .95), ("Quilt", "#8a6a34", 0, .95), ("Pages", "#ecdcb8", 0, .9), ("Canvas", "#888888", 0, .8), ("Glass", "#c8dcd8", 0, .05),
    ("GlassGreen", "#4d6b4a", 0, .08), ("Dough", "#b87a3c", 0, .7), ("IcingPink", "#d98a9a", 0, .3), ("IcingDark", "#3c2014", 0, .25), ("Herb", "#4c5a34", 0, .9), ("Wax", "#e8d9b0", 0, .5), ("Ash", "#77736c", 0, 1),
    ("BookRed", "#6b2620", 0, .7), ("BookBlue", "#2a3b50", 0, .7), ("BookGreen", "#39482f", 0, .7), ("BookTan", "#94713f", 0, .7), ("CanalBlue", "#3a7590", 0, .15), ("PaintGreen", "#3c5a4c", 0, .7), ("Fish", "#7c8a86", .3, .4)]}
for n, c, e in [("TVGlass", "#bfe6f5", 1), ("WiiSlot", "#58c6f0", 6), ("Ember", "#ff6a22", 5), ("Flame", "#ffb45c", 12), ("Led", "#ff4a2a", 4), ("Dial", "#f0b45a", 1.5)]:
    M[n] = kit.mat(n, c, emit=e)


# ------------------------------------------------------------ boards: many prisms in one mesh, each with its own grain
_join = kit.join
def join(name, *parts):
    """kit.join, but every part first gets exactly one texture layout with one name: otherwise each part's ends up in a layer of its own."""
    flat = []
    for q in parts: flat += q if isinstance(q, (list, tuple)) else [q]
    for o in flat:
        u = o.data.uv_layers
        while len(u) > 1: u.remove(u[-1])
        if len(u): u[0].name = "UVMap"
    return _join(name, flat)
kit.join = join

class Batch:
    def __init__(self, name, mat, edge=0):
        self.name, self.mat, self.bm, self.edge = name, mat, bmesh.new(), edge   # edge: how far the corners are rubbed off
        self.uv = self.bm.loops.layers.uv.new("UVMap"); self.bm.loops.layers.uv.new("Bake"); self.tint = self.bm.loops.layers.uv.new("Tint")

    def prism(self, poly, ext, grain):
        """Extrude a 3D polygon by ext. The texture's U axis follows grain, shifted at random so no two boards match."""
        poly, ext, grain = [V(p) for p in poly], V(ext), V(grain).normalized()
        a = [self.bm.verts.new(p) for p in poly]
        b = [self.bm.verts.new(p + ext) for p in poly]
        n = len(a)
        faces = [self.bm.faces.new(a), self.bm.faces.new(b[::-1])] + [self.bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])) for i in range(n)]
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        ou, ov, c = R.random() * 9, R.random() * 9, sum(poly, V()) / n; shade = (R.uniform(-1, 1), R.uniform(-1, 1))   # every board a slightly different piece of timber
        for f in faces:
            f.normal_update()
            u = grain - f.normal * grain.dot(f.normal)
            u = u.normalized() if u.length > .2 else f.normal.orthogonal().normalized()
            v = f.normal.cross(u)
            for l in f.loops:
                d = l.vert.co - c
                l[self.uv].uv = (d.dot(u) + ou, d.dot(v) + ov); l[self.tint].uv = shade

    def box(self, size, loc, rot=(0, 0, 0), grain=None):
        s = V(size) / 2
        m = Matrix.Translation(loc) @ (Matrix.Rotation(math.radians(rot[2]), 4, "Z") @ Matrix.Rotation(math.radians(rot[1]), 4, "Y") @ Matrix.Rotation(math.radians(rot[0]), 4, "X"))
        poly = [m @ V((x * s.x, y * s.y, -s.z)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        k = max(range(3), key=lambda i: size[i])
        g = V((0, 0, 0)); g[k] = 1
        self.prism(poly, m.to_3x3() @ V((0, 0, size[2])), m.to_3x3() @ (V(grain) if grain else g))

    def post(self, r, a, b, sides=9):
        a, b = V(a), V(b); d = (b - a).normalized(); u = d.orthogonal().normalized(); w = d.cross(u)
        self.prism([a + (u * math.cos(t) + w * math.sin(t)) * r * R.uniform(.92, 1.06) for t in (2 * math.pi * i / sides for i in range(sides))], b - a, d)

    def done(self):
        if self.edge: bmesh.ops.bevel(self.bm, geom=self.bm.edges[:], offset=self.edge, segments=1, affect="EDGES", clamp_overlap=True)
        me = bpy.data.meshes.new(self.name); self.bm.to_mesh(me); self.bm.free(); me.materials.append(M[self.mat])
        o = bpy.data.objects.new(self.name, me); bpy.context.collection.objects.link(o)
        return o


out, inn, dark, table, roof, furn = (Batch("Static_" + n, n, e) for n, e in (("WoodOut", 0), ("WoodIn", 0), ("WoodDark", 0), ("WoodTable", .004), ("Shingle", 0), ("WoodFurn", .004)))
roof.name = "Shingle"


def splits(a, b, cuts, width):
    """Board edges from a to b, about `width` apart, landing exactly on every cut."""
    pts, res = sorted({a, b, *[c for c in cuts if a < c < b]}), []
    for p, q in zip(pts, pts[1:]):
        k = max(1, round((q - p) / width))
        res += [(p + (q - p) * i / k, p + (q - p) * (i + 1) / k) for i in range(k)]
    return res


def runs(lo, hi, holes):
    """What is left of lo..hi after taking out the holes."""
    res = []
    for h0, h1 in sorted(holes):
        if h0 > lo: res.append((lo, h0))
        lo = max(lo, h1)
    return res + ([(lo, hi)] if hi > lo else [])


# walls: vertical boards outside, horizontal boards inside
FRONT = [(-.55, .55, 0, 2.65), (-1.95, -1.15, 1.65, 2.45), (1.15, 1.95, 1.65, 2.45)]
RIGHT = [(1.35, 2.45, 1.5, 2.4)]
for y, sign, holes in ((0, -1, FRONT), (4, 1, [])):
    for a, b in splits(-2.5, 2.5, [e for h in holes for e in h[:2]] + [0], .2):
        g, d = .004, R.uniform(.022, .034)
        for lo, hi in runs(DECK - .12, 9, [h[2:] for h in holes if h[0] <= a + .01 and h[1] >= b - .01]):
            top = hi > 5
            z1, z2 = (roof_z(a) - .06, roof_z(b) - .06) if top else (hi, hi)
            out.prism([(a + g, y, lo), (b - g, y, lo), (b - g, y, z2), (a + g, y, z1)], (0, sign * d, 0), (0, 0, 1))
    z = DECK
    while z < 4.5:
        h = min(.19, 4.62 - z); w = min(2.44, (4.7 - z - h - .08) * 3.2 / 1.85)
        for a, b in runs(-w, w, [x[:2] for x in holes if x[2] <= z + .02 and x[3] >= z + h - .1]):
            inn.prism([(a, y - sign * .035, z), (b, y - sign * .035, z), (b, y - sign * .035, z + h + .003), (a, y - sign * .035, z + h + .003)], (0, -sign * R.uniform(.02, .028), 0), (1, 0, 0))
        z += .19
for x, holes in ((-2.5, []), (2.5, RIGHT)):
    s = 1 if x > 0 else -1
    for a, b in splits(0, 4, [e for h in holes for e in h[:2]], .2):
        for lo, hi in runs(DECK - .12, 3.2, [h[2:] for h in holes if h[0] <= a + .01 and h[1] >= b - .01]):
            out.prism([(x, a + .004, lo), (x, b - .004, lo), (x, b - .004, hi), (x, a + .004, hi)], (s * R.uniform(.022, .034), 0, 0), (0, 0, 1))
    z = DECK
    while z < 3.15:
        for a, b in runs(.04, 3.96, [h[:2] for h in holes if h[2] <= z + .1 and h[3] >= z + .1]):
            inn.prism([(x - s * .035, a, z), (x - s * .035, b, z), (x - s * .035, b, z + .193), (x - s * .035, a, z + .193)], (-s * R.uniform(.02, .028), 0, 0), (0, 1, 0))
        z += .19

# floors, deck and jetty
for a, b in splits(-2.45, 2.45, [], .17): inn.box((b - a - .006, 3.96, .04), ((a + b) / 2, 2, DECK - .02 + R.uniform(-.002, .002)))
for a, b in splits(-2.45, 2.45, [], .17)[1:]: dark.box((.026, 3.96, .012), (a, 2, DECK - .049))   # a strip under each gap, or the night shows through the floor
y = -2.2
while y < -.02:
    w = R.uniform(.13, .17); out.box((6 + R.uniform(-.09, .09), w - .012, .045), (R.uniform(-.03, .03), y + w / 2, DECK - .022 + R.uniform(-.004, .004)), (0, 0, R.uniform(-.25, .25))); y += w
y = -4.6
while y < -2.24:
    w = R.uniform(.15, .2); out.box((1.5 + R.uniform(-.12, .1), w - .02, .045), (R.uniform(-.04, .04), y + w / 2, .47 + R.uniform(-.008, .008)), (0, R.uniform(-.6, .6), R.uniform(-1.6, 1.6))); y += w
for y in (-2.12, -1.1, -.05, 1.3, 2.7, 3.95): dark.box((5.9 if y < 0 else 5, .1, .14), (0, y, DECK - .12))
for x in (-.55, .55): dark.box((.1, 2.4, .12), (x, -3.4, .385))
for x in (-2.8, -1.2, 1.2, 2.8):
    for y in (-2.05, -.1) + ((2, 3.9) if abs(x) < 2 else ()): dark.post(.085, (x, y, -1.3), (x + R.uniform(-.02, .02), y, DECK - .05))
for x in (-2.4, 2.4):
    for y in (2, 3.9): dark.post(.085, (x, y, -1.3), (x, y, DECK - .05))
for x in (-.68, .68):
    for y in (-4.5, -3.3): dark.post(.055, (x, y, -1.3), (x + R.uniform(-.03, .03), y, .47 + R.uniform(.22, .4)))

# corner posts, frames, roof structure
for x in (-2.5, 2.5):
    for y in (0, 4): dark.box((.14, .14, 2.7), (x, y, DECK + 1.3))
def frame(axis, c, a, b, lo, hi, t=.07, d=.13):
    for p in (a, b): dark.box((t, d, hi - lo + t) if axis == "x" else (d, t, hi - lo + t), (p, c, (lo + hi) / 2) if axis == "x" else (c, p, (lo + hi) / 2))
    for z in (lo, hi):
        if z > DECK: dark.box((b - a + t * 1.8, d + .02, t) if axis == "x" else (d + .02, b - a + t * 1.8, t), ((a + b) / 2, c, z) if axis == "x" else (c, (a + b) / 2, z))
frame("x", 0, -.55, .55, DECK, 2.65, .09, .17); dark.box((1.1, .2, .03), (0, 0, DECK + .012))
for s in (-1, 1): dark.box((.045, .03, 2.0), (s * .4835, .022, DECK + 1.03))   # the strip the door shuts against
dark.box((1.0, .03, .05), (0, .022, 2.583))
for x0, x1, z0, z1 in FRONT[1:]:
    frame("x", 0, x0, x1, z0, z1)
    for i in (1, 2, 3): dark.box((.022, .03, z1 - z0), (x0 + (x1 - x0) * i / 4, -.012, (z0 + z1) / 2)); dark.box((x1 - x0, .03, .022), ((x0 + x1) / 2, -.012, z0 + (z1 - z0) * i / 4))
frame("y", 2.5, 1.35, 2.45, 1.5, 2.4); dark.box((.03, .03, .9), (2.5, 1.9, 1.95)); dark.box((.03, 1.1, .03), (2.5, 1.9, 1.95))
Y0, Y1 = -1.2, 4.35
SL = math.hypot(3.2, 1.85); ang = math.degrees(math.atan2(1.85, 3.2))
for s in (-1, 1):
    dirn, nrm = V((s * 3.2, 0, -1.85)) / SL, V((s * 1.85, 0, 3.2)) / SL
    at = lambda t, up=0: V((0, 0, 4.7)) + dirn * t + nrm * up
    for a, b in splits(0, SL, [], .28):
        p, q = at(a + .004), at(b - .004); inn.prism([(p.x, Y0, p.z), (q.x, Y0, q.z), (q.x, Y1, q.z), (p.x, Y1, p.z)], nrm * .022, (0, 1, 0))
    for y in (Y0 + .06, .1, 1.7, 3.9, Y1 - .06): p, q = at(0, -.07), at(SL - .1, -.07); dark.prism([p + V((0, -.05, 0)), p + V((0, .05, 0)), q + V((0, .05, 0)), q + V((0, -.05, 0))], nrm * -.09, dirn)
    p, q = at(-.02, .1), at(SL + .06, .1); dark.prism([(p.x, Y0 - .035, p.z), (q.x, Y0 - .035, q.z), (q.x, Y0 - .035, q.z - .24), (p.x, Y0 - .035, p.z - .24)], (0, .035, 0), dirn)
    rows = 16
    for i in range(rows):
        t0 = SL + .07 - i * (SL / rows); y = Y0 - .05 + (i % 2) * -.09
        while y < Y1 + .02:
            w = R.uniform(.14, .25); l = .4 + R.uniform(-.03, .05); th = R.uniform(.014, .024)
            if R.random() > .015:
                lo, hi = at(t0 + R.uniform(-.03, .03), .062 + R.uniform(0, .012)), at(t0 - l, .026)
                roof.prism([(lo.x, y + .004, lo.z), (lo.x, y + w - .006, lo.z), (hi.x, y + w - .006, hi.z), (hi.x, y + .004, hi.z)], nrm * th, dirn)
            y += w
for s in (-1, 1): dark.box((.26, Y1 - Y0 + .1, .03), (s * .105, (Y0 + Y1) / 2, 4.785), (0, s * ang, 0))
dark.box((.3, .05, .2), (0, Y0 - .03, 4.7))
for y in (1.7, 3.4): dark.box((5, .13, .15), (0, y, 3.02))

# furniture that stays put
def legs(cx, cy, w, d, h, t=.06, mat=table):
    for sx in (-1, 1):
        for sy in (-1, 1): mat.box((t, t, h), (cx + sx * (w / 2 - t), cy + sy * (d / 2 - t), DECK + h / 2))
def top(cx, cy, w, d, z, n, mat=table):
    for i in range(n): mat.box((w + R.uniform(-.015, .015), d / n - .005, .035), (cx, cy - d / 2 + d * (i + .5) / n, z - .0175))
legs(1.55, 1.7, 1.2, .9, .72); top(1.55, 1.7, 1.2, .9, DECK + .75, 5); table.box((1.05, .03, .09), (1.55, 1.3, DECK + .67)); table.box((1.05, .03, .09), (1.55, 2.1, DECK + .67))
legs(1.7, -1.3, 1.2, .7, .72, .06, out); top(1.7, -1.3, 1.2, .7, DECK + .75, 4, out)
top(0, 3.6, 1.8, .6, DECK + .5, 3); table.box((1.7, .56, .03), (0, 3.6, DECK + .1))
for x in (-.88, -.3, .3, .88): table.box((.035, .56, .47), (x, 3.6, DECK + .235))
table.box((1.75, .02, .45), (0, 3.87, DECK + .25))
SHELF = DECK + .85
top(-2.25, 2.25, .4, 1.0, SHELF, 2)
for y in (1.99, 2.6): dark.prism([(-2.44, y - .02, SHELF - .035), (-2.1, y - .02, SHELF - .035), (-2.44, y - .02, SHELF - .33)], (0, .04, 0), (1, 0, -1))
exec(compile((__import__("pathlib").Path(__file__).parent / "furniture.py").read_text(encoding="utf8"), "furniture.py", "exec"))   # boards for everything new
static = [b.done() for b in (out, inn, dark, table, furn)]
roof_o = roof.done()


# ------------------------------------------------------------ props
def quad(name, w, h, loc, rot, mat, bend=0, nx=1, ny=1):
    """Flat sheet facing +Z before rotation, UV 0-1. bend lifts the edges (paper) or bulges the middle (glass)."""
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); g = []
    for j in range(ny + 1):
        for i in range(nx + 1):
            u, v = i / nx, j / ny; g.append(bm.verts.new(((u - .5) * w, (v - .5) * h, bend * (1 - (2 * u - 1) ** 2) * (1 - .6 * (2 * v - 1) ** 2))))
    for j in range(ny):
        for i in range(nx):
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]; f = bm.faces.new([g[b * (nx + 1) + a] for a, b in q]); f.smooth = True
            for l, (a, b) in zip(f.loops, q): l[uv].uv = (a / nx, b / ny)
    return kit._object(name, bm, loc, rot, M[mat])

def place(name, parts, loc, rotz=0):
    o = kit.join(name, parts); o.location = loc; o.rotation_euler = (0, 0, math.radians(rotz)); return o
B, C, T = kit.box, kit.cylinder, kit.tube

for i, (x0, x1, z0, z1) in enumerate(FRONT[1:]): quad("Glass%d" % i, x1 - x0, z1 - z0, ((x0 + x1) / 2, .008, (z0 + z1) / 2), (90, 0, 0), "Glass")
quad("Glass2", 1.1, .9, (2.49, 1.9, 1.95), (90, 0, 90), "Glass")

# television: local origin at its base centre, front faces -Y
tv = [B("c", (.76, .4, .62), (0, .02, .35), mat=M["Veneer"], bevel=.03, segments=3), B("b", (.5, .16, .42), (0, .27, .33), mat=M["Bakelite"], bevel=.05)]
hole = B("h", (.625, .2, .475), (0, -.2, .405), bevel=.05, segments=4); kit.cut(tv[0], kit.apply(hole))
bez = B("z", (.68, .03, .55), (0, -.185, .385), mat=M["Bakelite"], bevel=.012); kit.cut(bez, kit.apply(B("h", (.59, .2, .44), (0, -.2, .41), bevel=.045, segments=4)))
back = B("k", (.62, .02, .47), (0, -.13, .405), mat=M["Bakelite"]); tv += [bez, back]
tv += [C("d%d" % i, .021, .022, sides=20, loc=(x, -.208, .145), rot=(90, 0, 0), mat=M["Brass"], bevel=.004) for i, x in enumerate((-.24, -.17))]
tv += [B("s%d" % i, (.012, .012, .035), (.02 + i * .022, -.2, .145), mat=M["Brass"]) for i in range(11)]
tv += [B("f%d" % i, (.05, .05, .04), (x, y, .02), mat=M["Bakelite"]) for i, (x, y) in enumerate(((-.3, -.12), (.3, -.12), (-.3, .14), (.3, .14)))]
tv += [C("ab", .045, .035, r2=.03, sides=20, loc=(0, .08, .675), mat=M["Bakelite"])] + [T("a%d" % i, [(s * .01, .08, .69), (s * .2, .1, 1.02)], .003, sides=6, curved=False, mat=M["Brass"]) for i, s in enumerate((-1, 1))]
tv += [B("fr%d" % i, a, b, mat=M["Brass"], bevel=.003) for i, (a, b) in enumerate((((.7, .012, .012), (0, -.196, .665)), ((.7, .012, .012), (0, -.196, .108)), ((.012, .012, .56), (-.347, -.196, .387)), ((.012, .012, .56), (.347, -.196, .387))))]
place("TV", tv, (0, 3.62, DECK + .5)); quad("TVScreen", .6, .45, (0, 3.62 - .178, DECK + .5 + .41), (90, 0, 0), "TVGlass", .022, 24, 18)
led = quad("TVLed", .008, .008, (.29, 3.62 - .202, DECK + .645), (90, 0, 0), "Led")

# the Wii, 44 x 157 x 215 mm, standing in its tilted grey cradle
w = [B("b", (.044, .2, .157), (0, 0, .094), mat=M["Ivory"], bevel=.0035, segments=3), B("g", (.0405, .017, .153), (0, -.1, .094), mat=M["Ivory"], bevel=.003),
     B("sl", (.0055, .002, .125), (-.0055, -.1088, .102), mat=M["Brass"]), B("ej", (.007, .003, .007), (.0115, -.109, .044), mat=M["Brass"], bevel=.001), B("pw", (.0085, .003, .0085), (.0115, -.109, .158), mat=M["Brass"], bevel=.001),
     B("dr", (.03, .0015, .022), (0, -.1088, .03), mat=M["Brass"]), B("seam", (.0445, .0012, .1575), (0, -.09, .094), mat=M["Brass"]),
     kit.prism("cr", [(-.036, 0), (.036, 0), (.027, .03), (-.027, .03)], .19, loc=(0, .1, 0), rot=(90, 0, 0), mat=M["WoodLoose"], bevel=.003), C("pl", .062, .012, sides=36, loc=(0, 0, .004), mat=M["WoodLoose"], bevel=.003)]
wii = place("Wii", w, (.62, 3.56, DECK + .5), -10); wii.rotation_euler.x = math.radians(-4)
s = B("WiiSlot", (.0024, .0012, .122), (-.0055, -.1101, .102), mat=M["WiiSlot"]); s.parent = wii
kit.tube("WiiCable", [(.6, 3.66, DECK + .54), (.59, 3.76, DECK + .52), (.45, 3.82, DECK + .52), (.3, 3.86, DECK + .6), (.16, 3.9, DECK + .72)], .0055, sides=8, mat=M["Rope"])
kit.tube("WiiPower", [(.63, 3.66, DECK + .54), (.72, 3.78, DECK + .51), (.8, 3.89, DECK + .51), (.86, 3.93, DECK + .35), (.95, 3.93, DECK + .28)], .005, sides=8, mat=M["Rope"])
B("Socket", (.09, .012, .09), (.98, 3.94, DECK + .28), mat=M["Cream"], bevel=.004)

def hollow(o):
    """A lathed ring without the discs kit.lathe closes its ends with, so there is a hole through the middle."""
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if len(f.verts) > 4], context="FACES_ONLY"); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(o.data); bm.free(); return o

# boombox, front -Y
bb = [B("b", (.62, .15, .27), (0, 0, .15), mat=M["Veneer"], bevel=.018, segments=3), B("fp", (.585, .012, .2), (0, -.073, .135), mat=M["Bakelite"], bevel=.005), B("tp", (.56, .1, .02), (0, .01, .288), mat=M["Leather"], bevel=.005),
      B("cs", (.17, .012, .1), (0, -.081, .1), mat=M["Brass"], bevel=.004), B("cw", (.125, .006, .055), (0, -.0875, .108), mat=M["Bakelite"], bevel=.003), B("tn", (.17, .008, .035), (0, -.081, .2), mat=M["Dial"], bevel=.002)]
for part in bb[:2]: kit.cut(part, *[C("hole", .0775, .06, sides=48, loc=(s * .195, -.075, .135), rot=(90, 0, 0)) for s in (-1, 1)])   # room for the speaker cones to move
bb += [hollow(kit.lathe("gk%d" % s, [(.069, .0072), (.0775, .0072), (.0775, .0084), (.069, .0084), (.069, .0072)], sides=40, loc=(s * .195, -.076, .135), rot=(90, 0, 0), mat=M["Bakelite"])) for s in (-1, 1)]
bb += [B("k%d" % i, (.024, .03, .012), (-.075 + i * .03, -.03, .302), mat=M["Brass"], bevel=.002) for i in range(6)] + [C("v%d" % i, .013, .016, sides=16, loc=(.14 + i * .045, -.03, .305), mat=M["Brass"], bevel=.002) for i in range(3)]
for s in (-1, 1): bb += [hollow(kit.lathe("ring%d" % s, [(.083, 0), (.09, .004), (.09, .012), (.081, .016), (.0775, .01), (.0775, 0), (.083, 0)], loc=(s * .195, -.074, .135), rot=(90, 0, 0), mat=M["Brass"])), B("ha%d" % s, (.014, .03, .1), (s * .27, .02, .33), mat=M["Brass"], bevel=.003)]
bb += [B("h", (.555, .03, .024), (0, .02, .385), mat=M["Leather"], bevel=.008), T("an", [(.26, .06, .29), (.34, .09, .68)], .0025, sides=6, curved=False, mat=M["Brass"])] + [C("ft%d" % i, .015, .02, sides=12, loc=(x, 0, .01), mat=M["Bakelite"]) for i, x in enumerate((-.24, .24))]
box = place("Boombox", bb, (-2.24, 2.25, SHELF), 90)
for n, x in (("SpeakerL", -.195), ("SpeakerR", .195)):
    c = kit.lathe(n, [(0, -.023), (.024, -.023), (.056, -.004), (.0725, .003), (.073, .009), (.063, .009), (.055, .002), (.025, -.018), (.023, -.008), (.011, .0), (0, .002)], rot=(90, 0, 0), mat=M["Speaker"]); c.location = (x, -.0695, .135); c.parent = box
for n, x in (("ReelL", -.031), ("ReelR", .031)):   # the cassette's reels, each round its own middle
    c = kit.join(n, [C("r", .0145, .006, sides=20, loc=(0, 0, 0), rot=(90, 0, 0), mat=M["Ivory"])] + [B("t", (.0022, .002, .009), (.0075 * math.sin(a), -.0036, .0075 * math.cos(a)), (0, math.degrees(a), 0), mat=M["Bakelite"]) for a in (0, 2 * math.pi / 3, 4 * math.pi / 3)]); c.location = (x, -.0942, .108); c.parent = box
c = kit.join("Needle", [B("nd", (.003, .003, .03), (0, 0, 0), mat=M["DiceRed"])]); c.location = (.02, -.0868, .2); c.parent = box
quad("Led", .007, .007, (-2.24 + .0885, 2.25 + .11, SHELF + .2), (90, 0, 90), "Led")

# wall phone, front -Y, back at y 0
ph = [B("p", (.16, .05, .235), (0, -.03, 0), mat=M["PhoneRed"], bevel=.016, segments=4), B("q", (.13, .03, .16), (0, -.062, -.022), mat=M["PhoneRed"], bevel=.012, segments=3),
      kit.lathe("dr", [(.057, 0), (.058, .004), (.05, .008), (0, .008)], sides=40, loc=(0, -.077, -.025), rot=(90, 0, 0), mat=M["Cream"]), C("dc", .02, .006, sides=28, loc=(0, -.088, -.025), rot=(90, 0, 0), mat=M["PhoneRed"], bevel=.002)]
for i in range(10): a = math.radians(-60 + 30 * i); ph.append(C("n%d" % i, .0072, .004, sides=14, loc=(math.cos(a) * .038, -.0855, -.025 + math.sin(a) * .038), rot=(90, 0, 0), mat=M["PhoneDark"]))
ph += [B("ck%d" % s, (.022, .045, .018), (s * .042, -.07, .083), mat=M["Brass"], bevel=.005) for s in (-1, 1)] + [B("stop", (.004, .006, .016), (.048, -.088, -.052), mat=M["Brass"])]
ph += [B("bx", (.25, .035, .44), (0, .004, .035), mat=M["WoodLoose"], bevel=.008), B("sh", (.27, .1, .018), (0, -.03, -.185), mat=M["WoodLoose"], bevel=.004)] + [kit.sphere("bl%d" % s, .036, 20, 10, loc=(s * .043, -.03, .2), mat=M["Brass"]) for s in (-1, 1)]
phone = place("Phone", ph, (-2.438, .78, DECK + 1.38), 90)
hs = [kit.tube("g", [(-.085, 0, .012), (-.045, 0, .028), (.045, 0, .028), (.085, 0, .012)], .0125, sides=14, mat=M["PhoneDark"])] + [kit.lathe("e%d" % s, [(.021, -.016), (.027, -.012), (.026, .006), (.013, .016)], sides=24, loc=(s * .088, 0, .006), mat=M["PhoneDark"]) for s in (-1, 1)]
h = kit.join("Handset", hs); h.location = (0, -.086, .098); h.parent = phone
pts = []
for i in range(150):
    t = i / 149; a = t * 24 * math.pi; cy = -.05 - .05 * math.sin(t * math.pi); cx = -.088 + .024 * t - .03 * math.sin(t * math.pi); cz = .09 - .4 * math.sin(t * math.pi * .93) * (1 - .1 * t) - .16 * t
    pts.append((cx + math.cos(a) * .0085, cy + math.sin(a) * .0085, cz))
cord = kit.tube("Cord", pts, .0024, sides=5, curved=False, mat=M["PhoneDark"]); cord.parent = phone

# the D&D table
TZ, tx, ty = DECK + .75, 1.55, 1.7
quad("Map", .7, .56, (tx, ty, TZ + .004), (0, 0, 3), "MapPaper", -.003, 8, 8)
def die(name, solid, r, loc, rot, mat):
    bm = bmesh.new()
    if solid == 20: bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r)
    elif solid == 8: bmesh.ops.create_uvsphere(bm, u_segments=4, v_segments=2, radius=r)
    elif solid == 4: bmesh.ops.create_cone(bm, segments=3, radius1=r, radius2=0, depth=r * 1.35, cap_ends=True)
    else: bmesh.ops.create_cube(bm, size=r * 1.3)
    kit._box_uv(bm); return kit.apply(kit.bevel(kit._object(name, bm, loc, rot, M[mat]), r * .06, 1))
dice = [die("d20", 20, .019, (-.44, -.24, .0155), (12, 20, 30), "DiceRed"), die("d6", 6, .014, (-.4, -.32, .0092), (0, 0, 25), "DiceBlue"), die("d8", 8, .015, (-.49, -.33, .0095), (55, 0, 40), "DiceRed"), die("d4", 4, .016, (.45, -.3, .0108), (0, 0, 12), "DiceBlue"), die("d20b", 20, .017, (.42, -.36, .014), (40, 10, 0), "DiceBlue")]
def mini(x, y, mat, rz, staff):
    p = [kit.lathe("b", [(.0165, 0), (.0165, .003), (.014, .005)], sides=20, mat=M["PlasticBlack"]), kit.lathe("r", [(.0125, .005), (.0095, .018), (.0075, .031), (.009, .037), (.004, .042)], sides=12, mat=M[mat]), kit.sphere("h", .0062, 12, 8, loc=(0, -.001, .046), mat=M["Cream"]),
         kit.cylinder("c", .0075, .014, r2=.0005, sides=12, loc=(0, .0008, .052), rot=(-12, 0, 0), mat=M[mat]), B("a", (.004, .016, .0045), (.0095, -.006, .032), (20, 0, 0), mat=M[mat])]
    p.append(C("s", .0009, .06, sides=6, loc=(.0105, -.0135, .035), mat=M["WoodDark"]) if staff else B("s", (.0028, .0012, .036), (.0105, -.0135, .047), mat=M["Steel"]))
    if not staff: p.append(kit.prism("sh", [(-.007, .008), (.007, .008), (.006, -.003), (0, -.01), (-.006, -.003)], .002, loc=(-.0095, -.008, .028), rot=(90, 0, -20), mat=M["Steel"]))
    o = kit.join("m", p); o.scale = (1.5,) * 3; o.location = (x, y, .004); o.rotation_euler = (0, 0, math.radians(rz)); return o
minis = [mini(-.2, -.05, "MiniRed", 60, False), mini(-.1, .1, "MiniBlue", 100, True), mini(.05, -.09, "MiniGreen", 200, False), mini(.2, .06, "MiniDark", -70, True)]
panels = [B("p0", (.24, .004, .2), (0, .37, .1), mat=M["ScreenRed"])] + [B("p%d" % s, (.2, .004, .2), (s * .212, .342, .1), (0, 0, s * -17), mat=M["ScreenRed"]) for s in (-1, 1)]
place("DnD", dice[1:4] + minis + panels, (tx, ty, TZ), 0)
for n, o in (("D20", dice[0]), ("D20b", dice[4])):
    at = o.location.copy(); o = kit.join(n, [o]); o.data.transform(Matrix.Translation(-at)); o.location = at + V((tx, ty, TZ))
quad("CharSheet", .15, .21, (tx + .46, ty + .0, TZ + .0022), (0, 0, -9), "Paper", .003, 6, 6)

# the CV on the porch table
CZ = DECK + .752
for i, (dx, dy, r) in enumerate(((.05, .02, -14), (-.03, .015, 9))): quad("CVUnder%d" % i, .21, .297, (1.62 + dx, -1.34 + dy, CZ + i * .0015), (0, 0, r), "Paper", .002, 6, 6)
quad("CV", .21, .297, (1.62, -1.34, CZ + .004), (0, 0, -3), "CVPaper", -.003, 8, 8)
st = kit.rock("CVStone", .034, 3, .35, 4, (1.695, -1.235, CZ + .021), scale=(1.15, .9, .62), mat=M["Stone"]); kit.smooth(st, 60)

# lanterns: origin at the flame
def lantern(name, loc, drop):
    p = [C("b", .062, .02, sides=20, loc=(0, 0, -.075), mat=M["Iron"], bevel=.004), C("t", .066, .05, r2=.02, sides=20, loc=(0, 0, .115), mat=M["Iron"]), C("w", .02, .03, sides=14, loc=(0, 0, -.052), mat=M["Iron"])]
    p += [kit.tube("w%d" % i, [(math.cos(a) * .056, math.sin(a) * .056, -.07), (math.cos(a) * .06, math.sin(a) * .06, .02), (math.cos(a) * .054, math.sin(a) * .054, .1)], .003, sides=6, mat=M["Iron"]) for i, a in enumerate(math.pi / 4 + i * math.pi / 2 for i in range(4))]
    p += [kit.tube("h", [(-.04, 0, .12), (-.035, 0, .17), (0, 0, .195), (.035, 0, .17), (.04, 0, .12)], .003, sides=6, mat=M["Iron"]), T("ch", [(0, 0, .195), (0, 0, drop)], .003, sides=5, curved=False, mat=M["Iron"])]
    place(name, p, loc); f = kit.lathe("Flame_" + name, [(.004, -.036), (.0115, -.018), (.009, .004), (.003, .03), (0, .042)], sides=12, loc=loc, mat=M["Flame"])
L1, L2, L3 = (1.2, 1.7, 2.5), (.86, -.36, 2.28), (-1.95, 2.42, 2.55)
L4 = (-2.62, -.5, DECK + .955)   # stands on the barrel
lantern("LanternIn", L1, .45); lantern("LanternBed", L3, roof_z(L3[0]) - L3[2] - .05); lantern("LanternPorch", L4, .2); lantern("LanternOut", L2, .32)
place("Bracket", [T("a", [(0, 0, 0), (0, -.36, .02)], .009, sides=8, curved=False, mat=M["Iron"]), T("b", [(0, 0, -.18), (0, -.12, -.12), (0, -.26, .01)], .007, sides=8, mat=M["Iron"]), B("p", (.05, .012, .26), (0, 0, -.07), mat=M["Iron"], bevel=.003)], (.86, -.035, 2.6))

exec(compile((__import__("pathlib").Path(__file__).parent / "props.py").read_text(encoding="utf8"), "props.py", "exec"))   # everything else in and round the hut
bpy.context.view_layer.update()

# ------------------------------------------------------------ bake
def unwrap():
    bpy.ops.object.select_all(action="DESELECT")
    for o in static:
        if "Bake" not in o.data.uv_layers: o.data.uv_layers.new(name="Bake")
        o.data.uv_layers.active = o.data.uv_layers["Bake"]; o.select_set(True)
    bpy.context.view_layer.objects.active = static[0]; bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0, area_weight=0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in static:
        k = 1.7 if o.name not in ("Static_WoodOut", "Static_WoodDark") else 1.0; d = o.data.uv_layers["Bake"].uv; import numpy as np; a = np.empty(len(d) * 2, "float32"); d.foreach_get("vector", a); d.foreach_set("vector", a * k)
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT"); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=.0006, shape_method="AABB")
    bpy.ops.object.mode_set(mode="OBJECT")

def light(kind, name, loc, energy, color, **k):
    d = bpy.data.lights.new(name, kind); d.energy, d.color = energy, color
    for a, b in k.items(): setattr(d, a, b)
    o = bpy.data.objects.new(name, d); o.location = loc; bpy.context.collection.objects.link(o); return o

unwrap()
if params.get("bake"):
    from pathlib import Path
    dest = Path(params["bakedir"]); S = int(params.get("bakesize", 4096)); sc = bpy.context.scene
    sc.render.engine = "CYCLES"; pr = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try: pr.compute_device_type = kind; pr.get_devices(); break
        except TypeError: pass
    for d in pr.devices: d.use = d.type != "CPU"
    sc.cycles.device = "GPU"; sc.cycles.use_denoising = False
    world = bpy.data.worlds.new("w"); sc.world = world; world.use_nodes = True; world.light_settings.distance = .6
    world.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)
    warm = (1, .58, .26)
    tmp = [light("POINT", "l1", L1, 34, warm, shadow_soft_size=.03), light("POINT", "l2", (L2[0], L2[1], L2[2]), 34, warm, shadow_soft_size=.03), light("AREA", "tv", (0, 3.41, DECK + .91), 11, (.62, .86, 1), shape="RECTANGLE", size=.58, size_y=.43)]
    tmp[2].rotation_euler = (math.radians(90), 0, 0)
    for i, x in enumerate((-1.55, 1.55)): a = light("AREA", "wg%d" % i, (x, -.06, 2.05), 2.5, warm, shape="RECTANGLE", size=.75, size_y=.75); a.rotation_euler = (math.radians(90), 0, 0); tmp.append(a)
    a = light("AREA", "stove", (1.93, 3.0, DECK + .36), 9, (1, .42, .12), shape="RECTANGLE", size=.24, size_y=.18); a.rotation_euler = (math.radians(90), 0, 0); tmp.append(a)
    tmp += [light("POINT", "l3", L3, 24, warm, shadow_soft_size=.03), light("POINT", "l4", L4, 13, warm, shadow_soft_size=.03)] + [light("POINT", "c%d" % i, c, 2.2, warm, shadow_soft_size=.02) for i, c in enumerate(CANDLES)]
    for n in ("WiiSlot", "Ember", "Flame", "Led", "Dial", "TVGlass"): next(x for x in M[n].node_tree.nodes if x.type == "BSDF_PRINCIPLED").inputs["Emission Strength"].default_value = 0
    hide = [o for o in bpy.data.objects if o.name.startswith(("Flame", "Lantern", "Glass"))]
    for o in hide: o.visible_shadow = o.visible_diffuse = False
    for name, kind, samples, isfloat in (("ao", "AO", 96, False), ("light", "DIFFUSE", 384, True)):
        img = bpy.data.images.new(name, S, S, float_buffer=isfloat); img.colorspace_settings.name = "Non-Color" if not isfloat else img.colorspace_settings.name
        nodes = []
        for m in {s for o in static for s in o.data.materials}:
            n = m.node_tree.nodes.new("ShaderNodeTexImage"); n.image = img; m.node_tree.nodes.active = n; nodes.append((m, n))
        bpy.ops.object.select_all(action="DESELECT")
        for o in static: o.select_set(True)
        bpy.context.view_layer.objects.active = static[0]; sc.cycles.samples = samples; sc.render.bake.margin = 6
        bpy.ops.object.bake(type=kind, pass_filter={"DIRECT", "INDIRECT"} if kind == "DIFFUSE" else set(), use_clear=True)
        import numpy as np
        px = np.empty(S * S * 4, "float32"); img.pixels.foreach_get(px); np.save(dest / (name + ".npy"), px.reshape(S, S, 4)[::-1, :, :3].astype("float16"))
        for m, n in nodes: m.node_tree.nodes.remove(n)
    for o in tmp: bpy.data.objects.remove(o)
