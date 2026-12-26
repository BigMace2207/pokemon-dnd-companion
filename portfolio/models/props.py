"""Part of hut.py: every loose thing in and round the hut. What moves or can be clicked is its own object, with its origin at its hinge;
the rest is joined into PropsIn and PropsOut to keep the number of draw calls down."""
pin, pout = [], []   # parts of PropsIn / PropsOut
sin, cos, pi = math.sin, math.cos, math.pi
_T = T
def T(name, points, r=.05, sides=8, curved=True, closed=False, **k):
    """kit.tube, but a curve gets three steps per span instead of twelve, and none if it was drawn finely already."""
    p = [V(q) for q in points]; n = len(p)
    if curved and 2 < n <= 8:
        g = lambda i: p[i % n] if closed else p[max(0, min(n - 1, i))]; out = []
        for i in range(n if closed else n - 1):
            a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
            out += [.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) for t in (0, 1 / 3, 2 / 3)]
        p = out if closed else out + [p[-1]]
    return _T(name, [tuple(q) for q in p], r, sides=sides, curved=False, closed=closed, **k)

def sheet(name, nu, nv, f, mat, uvs=(1, 1), thick=0, turn=False):
    """A soft surface: f(u, v) -> point, u and v from 0 to 1."""
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); g = [[bm.verts.new(f(i / nu, j / nv)) for i in range(nu + 1)] for j in range(nv + 1)]
    for j in range(nv):
        for i in range(nu):
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)][::-1 if turn else 1]; fc = bm.faces.new([g[b][a] for a, b in q]); fc.smooth = True
            for l, (a, b) in zip(fc.loops, q): l[uv].uv = (a / nu * uvs[0], b / nv * uvs[1])
    o = kit._object(name, bm, (0, 0, 0), (0, 0, 0), M[mat])
    if thick and name not in ("c0", "c1", "c2", "c3", "c4", "c5", "cloak", "quilt"): s = o.modifiers.new("s", "SOLIDIFY"); s.thickness = thick; s.offset = -1; kit.apply(o)
    return o

def staves(name, prof, n, mat, loc=(0, 0, 0), rot=(0, 0, 0), thick=.018, lid=None):
    """Barrel or bucket: n staves with a groove between, grain running along them. prof: [(radius, z), ...]."""
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap")
    for i in range(n):
        a0, a1 = 2 * pi * (i + .035) / n, 2 * pi * (i + .965) / n; ov, ou = R.random() * 5, R.random() * 5
        for side, k in ((0, 0), (1, -thick)):
            rows = [[bm.verts.new(((r + k) * cos(a), (r + k) * sin(a), z)) for a in (a0, a1)] for r, z in prof]
            if side: rows = rows[::-1]
            for p, q in zip(rows, rows[1:]):
                fc = bm.faces.new((p[0], p[1], q[1], q[0])); fc.smooth = False
                for l in fc.loops: c = l.vert.co; l[uv].uv = (c.z + ou, (0 if l.vert in (p[0], q[0]) else 2 * pi * prof[0][0] / n) + ov)
            if not side: top_o, bot_o = rows[-1], rows[0]
            else: top_i, bot_i = rows[0], rows[-1]
        for a, b in ((top_o, top_i), (bot_i, bot_o)):
            fc = bm.faces.new((a[0], a[1], b[1], b[0]))
            for l in fc.loops: l[uv].uv = (l.vert.co.x, l.vert.co.y)
    for z in ([prof[0][1] + .02] + ([lid] if lid is not None else [])):   # ends
        r = next((p[0] + (q[0] - p[0]) * (z - p[1]) / (q[1] - p[1]) for p, q in zip(prof, prof[1:]) if p[1] <= z <= q[1]), prof[0][0]) - thick * .5; fc = bm.faces.new([bm.verts.new((r * cos(2 * pi * i / n), r * sin(2 * pi * i / n), z)) for i in range(n)])
        for l in fc.loops: l[uv].uv = (l.vert.co.x, l.vert.co.y)
    return kit._object(name, bm, loc, rot, M[mat])
def hoop(r, z, h=.025, mat="Iron", r2=None): return kit.lathe("hp", [(r, z), (r + .006, z), ((r2 or r) + .006, z + h), ((r2 or r), z + h)], sides=28, mat=M[mat])
def moved(parts, loc, rot=(0, 0, 0), name="m"):
    o = kit.join(name, parts); o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]; return o
def wood(name, mat, boards, edge=.004):
    b = Batch(name, mat, edge); [b.box(*x) if len(x) < 5 else b.box(x[0], x[1], x[2], x[3]) for x in boards]; return b.done()

# ================================================================= the door: origin at the hinge, closed at rotation 0
d = Batch("dr", "WoodLoose", .003); x = 0
for w in (.21, .19, .2, .2, .2):   # planks, with a gap for the little window
    for lo, hi in ([(.02, 1.985)] if not .2 < x + w / 2 < .8 else [(.02, 1.36), (1.76, 1.985)]): d.box((w - .006, .036, hi - lo), (x + w / 2, 0, (lo + hi) / 2))
    x += w
d.box((.99, .012, 1.33), (.5, .008, .695)); d.box((.99, .012, .215), (.5, .008, 1.8675))   # a skin behind the planks, so no light leaks between them
for x_ in (.1025, .8975): d.box((.195, .012, .42), (x_, .008, 1.56))
for z in (.24, 1.24, 1.88): d.box((.96, .024, .13), (.5, .03, z))
d.box((.1, .022, 1.16), (.5, .03, .74), (0, 41, 0))
for a in (.2, .8): d.box((.03, .05, .42), (a, 0, 1.56))
for z in (1.36, 1.76): d.box((.62, .05, .03), (.5, 0, z))
d.box((.018, .03, .4), (.5, 0, 1.56)); d.box((.6, .03, .018), (.5, 0, 1.56))
iron = [B("st%d" % i, (.62, .008, .045), (.33, -.022, z), mat=M["Iron"], bevel=.002) for i, z in enumerate((.24, 1.24))] + [C("nl%d" % i, .009, .008, sides=8, loc=(.1 + .16 * (i % 4), -.028, (.24, 1.24)[i // 4]), rot=(90, 0, 0), mat=M["Iron"]) for i in range(8)]
iron += [C("hg%d" % i, .011, .13, sides=12, loc=(.004, -.0365, z), mat=M["Iron"]) for i, z in enumerate((.24, 1.24))]
ring = [(.9 + .045 * sin(t), -.045, .98 - .05 - .05 * cos(t)) for t in (2 * pi * i / 18 for i in range(18))]
iron += [B("pl", (.07, .008, .2), (.9, -.022, .96), mat=M["Brass"], bevel=.003), T("rg", ring, .006, sides=8, closed=True, mat=M["Brass"]), C("bs", .014, .03, sides=12, loc=(.9, -.035, .985), rot=(90, 0, 0), mat=M["Brass"]), kit.sphere("kn", .024, 16, 10, loc=(.9, .055, .97), mat=M["Brass"])]
door = kit.join("Door", [d.done(), quad("dg", .6, .4, (.5, 0, 1.56), (90, 0, 0), "Glass")] + iron); door.data.transform(Matrix.Translation((-.004, .0365, 0))); door.location = (-.496, -.0815, DECK + .012)

# ================================================================= outside
OZ = DECK
# rocking chair (origin on the floor between the rockers; faces -Y before it is turned)
rc = Batch("rc", "WoodWorn", .004)
for sx in (-1, 1):
    rc.box((.045, .045, .42), (sx * .25, -.2, .27)); rc.box((.045, .04, .9), (sx * .25, .24, .56), (-12, 0, 0)); rc.box((.075, .5, .025), (sx * .25, -.0, .66)); rc.box((.04, .04, .22), (sx * .25, -.2, .56))
    pts = [(-.42 + .84 * i / 24) for i in range(25)]; zz = [.055 + .28 * t * t for t in pts]
    for (a, za), (b, zb) in zip(zip(pts, zz), list(zip(pts, zz))[1:]): rc.prism([(sx * .25 - .02, a, za - .022), (sx * .25 - .02, b, zb - .022), (sx * .25 - .02, b, zb + .022), (sx * .25 - .02, a, za + .022)], (.04, 0, 0), (0, 1, 0))
for i in range(6): rc.box((.52, .07, .022), (0, -.2 + i * .08, .435 - i * .006), (-3, 0, 0))
for i in range(5): rc.box((.055, .016, .56), (-.18 + i * .09, .29, .75), (-12, 0, 0))
rc.box((.54, .03, .11), (0, .352, 1.02), (-12, 0, 0)); rc.box((.5, .03, .05), (0, .245, .5), (-12, 0, 0)); rc.box((.5, .025, .03), (0, -.2, .2))
cush = kit.box("cu", (.46, .42, .06), (0, -.0, .475), (-3, 0, 0), mat=M["Curtain"], bevel=.025, segments=4); kit.smooth(cush, 60)
throw = sheet("th", 14, 20, lambda u, v: V((-.17 + u * .34, (.385 if v < .5 else .30) + (abs(v - .5) * -.0) + .012 * sin(u * 14 + v * 4), 1.085 - abs(v - .5) * (.9 if v < .5 else .55))) + V((0, -.21 * abs(v - .5) * (.9 if v < .5 else .55), 0)), "Wool", (1.3, 2), .008)
place("RockingChair", [rc.done(), cush, throw], (-1.82, -.98, OZ), 14)

def ashtray(x, y, z, rz):
    p = [kit.lathe("a", [(.04, 0), (.056, .004), (.062, .024), (.056, .026), (.048, .009), (0, .008)], sides=28, mat=M["Ceramic"]), C("as", .044, .004, sides=16, loc=(0, 0, .011), mat=M["Ash"])]
    for i, (a, l) in enumerate(((20, .03), (150, .022), (250, .026))): t = math.radians(a); p += [C("b%d" % i, .004, l, sides=8, loc=(cos(t) * .026, sin(t) * .026, .019), rot=(0, 72, a), mat=M["Paper"]), C("f%d" % i, .0042, .012, sides=8, loc=(cos(t) * (.026 + l * .5), sin(t) * (.026 + l * .5), .0235), rot=(0, 72, a), mat=M["Dough"])]
    return moved(p, (x, y, z), (0, 0, rz))
def tankard(x, y, z, rz=0, mat="WoodLoose", k=1.0, tilt=0):
    p = [staves("t", [(.047, 0), (.044, .06), (.041, .125)], 10, "WoodLoose", thick=.006), hoop(.0465, .012, .012, "Brass", .0455), hoop(.0425, .096, .012, "Brass", .0415)] if mat == "WoodLoose" else [kit.lathe("t", [(.047, 0), (.049, .008), (.043, .014), (.041, .115), (.044, .125), (.039, .124), (.037, .012), (0, .01)], sides=26, mat=M[mat])]
    p.append(T("h", [(.04, 0, .105), (.078, 0, .1), (.082, 0, .06), (.07, 0, .025), (.043, 0, .022)], .0065, sides=8, mat=M[mat])); o = moved(p, (x, y, z), (tilt, 0, rz)); o.scale = (k,) * 3; return o
def bucket(x, y, z, rz=0, tilt=0, lying=False):
    h = T("h", [(-.145, 0, .235), (-.12, .03, .31), (0, .05, .365), (.12, .03, .31), (.145, 0, .235)] if not lying else [(-.145, 0, .235), (-.13, .1, .25), (0, .17, .255), (.13, .1, .25), (.145, 0, .235)], .009, sides=8, mat=M["Rope"])
    return moved([staves("b", [(.105, 0), (.145, .25)], 14, "WoodWorn", thick=.014), hoop(.111, .03, .022, r2=.1145), hoop(.136, .19, .022, r2=.1395), h], (x, y, z), (tilt, 0, rz))
def coil(x, y, z, r0, turns, layers, thick=.014):
    pts = []; n = turns * layers * 24
    for i in range(n): t = i / n * layers; k = t % 1; k = k if int(t) % 2 == 0 else 1 - k; a = 2 * pi * i / 24; r = r0 + k * thick * 2.05 * turns + R.uniform(-.004, .004); pts.append((x + cos(a) * r, y + sin(a) * r, z + thick * (1 + int(t) * 1.7) + R.uniform(-.002, .003)))
    e = pts[-1]; pts += [(e[0] + .06, e[1] - .08, z + thick * 1.6), (e[0] + .05, e[1] - .2, z + thick), (e[0] - .06, e[1] - .27, z + thick)]
    return T("coil", pts, thick, sides=9, curved=False, mat=M["Rope"])
def swag(a, b, drop, r=.015, n=14): a, b = V(a), V(b); return T("sw", [tuple(a.lerp(b, i / n) - V((0, 0, drop * (1 - (2 * i / n - 1) ** 2)))) for i in range(n + 1)], r, sides=7, mat=M["Rope"])
def wraps(x, y, z, r, n=4, t=.014): return T("wr", [(x + cos(a) * r, y + sin(a) * r, z + a / (2 * pi) * t * 1.9) for a in (2 * pi * i / 14 for i in range(n * 14 + 1))], t, sides=6, curved=False, mat=M["Rope"])

pout += [ashtray(1.26, -1.12, OZ + .75, 30), ashtray(-1.0, -.84, OZ + .46, 200), tankard(-1.12, -.76, OZ + .459, 160), tankard(2.08, -1.1, OZ + .75, -40, "Tin")]
pout += [B("mb", (.055, .036, .015), (1.33, -1.3, OZ + .758), (0, 0, 24), mat=M["BookRed"], bevel=.001)] + [C("mt%d" % i, .0014, .045, sides=6, loc=(1.39 + i * .012, -1.24 + i * .01, OZ + .753), rot=(90, 0, 30 + i * 50), mat=M["Dough"]) for i in range(2)]
# ropes and posts
PO = [(.68, -4.5, .84), (.68, -3.3, .84), (.72, -2.45, 1.5), (-.72, -2.45, 1.5), (-.68, -3.3, .84), (-.68, -4.5, .84)]
pout += [swag((.68, -4.5, .74), (.68, -3.3, .74), .16), swag((.68, -3.3, .74), (.72, -2.45, .98), .14), swag((-.68, -3.3, .74), (-.72, -2.45, .98), .14)] + [wraps(x, y, .68 if abs(x) < .7 else .92, .066 if abs(x) < .7 else .062) for x, y, _ in PO]
pout += [coil(.42, -3.75, .5, .06, 4, 3), coil(2.5, -1.75, OZ + .002, .08, 5, 2, .017), bucket(-.45, -3.0, .495, 30), bucket(.95, -1.95, OZ, 80), bucket(2.62, -1.05, OZ + .115, 60, 88, True)]
# a tin pail with the day's catch
pout += [moved([kit.lathe("p", [(.1, 0), (.135, .23), (.142, .235), (.142, .243), (.131, .243), (.097, .01), (0, .008)], sides=30, mat=M["Tin"]), T("h", [(-.137, 0, .225), (-.12, 0, .33), (0, 0, .385), (.12, 0, .33), (.137, 0, .225)], .0035, sides=6, mat=M["Iron"])]
    + [moved([kit.lathe("f", [(0, -.13), (.018, -.1), (.032, -.03), (.03, .04), (.014, .1), (.006, .12)], sides=12, mat=M["Fish"]), kit.prism("tl", [(0, 0), (-.035, .055), (0, .04), (.035, .055)], .004, loc=(0, .002, .11), rot=(90, 0, 0), mat=M["Fish"])], (fx, fy, .2), (t1, t2, rz)) for fx, fy, t1, t2, rz in ((.03, .02, 160, 12, 20), (-.04, .0, 170, -14, 80), (.0, -.045, 158, 4, 200))], (-.52, -3.98, .495))]
# barrel, pot, boots, mat, oars, net, float ring
def barrel(loc, rot=(0, 0, 0), k=1.0, lid=.84):
    prof = [(.235, 0), (.272, .16), (.29, .36), (.29, .5), (.272, .7), (.235, .86)]; o = moved([staves("b", prof, 18, "WoodWorn", thick=.02, lid=lid)] + [hoop(r, z, .035, r2=r2) for r, z, r2 in ((.243, .03, .25), (.281, .22, .286), (.286, .6, .281), (.25, .79, .243))], loc, rot); o.scale = (k,) * 3; return o
pout += [barrel((-2.66, -.42, OZ))]
pot = []
for i in range(6): y = -.3 + i * .12; pot.append(T("h%d" % i, [(.19 * cos(t), y, max(0, .2 * sin(t)) + .012) for t in (pi * j / 12 for j in range(13))], .008, sides=6, mat=M["WoodWorn"]))
for j in range(9): t = pi * j / 8; pot.append(T("l%d" % j, [(.193 * cos(t), -.31, .2 * sin(t) + .012), (.193 * cos(t), .31, .2 * sin(t) + .012)], .006, sides=5, curved=False, mat=M["WoodWorn"]))
for j in range(-7, 8): pot += [T("n%d" % j, [(.195 * cos(t), j * .042, .203 * sin(t) + .012) for t in (pi * q / 10 for q in range(11))], .0022, sides=4, mat=M["Rope"])]
pout += [moved(pot, (-2.5, -1.62, OZ), (0, 0, 24)), T("pr", [(-2.62, -1.9, OZ + .05), (-2.4, -2.02, OZ + .012), (-2.1, -1.9, OZ + .012), (-2.02, -1.66, OZ + .012), (-2.16, -1.55, OZ + .012)], .009, sides=6, mat=M["Rope"])]
for s in (0, 1): pout.append(moved([kit.lathe("l", [(.052, .1), (.054, .2), (.062, .33), (.066, .36), (.06, .36), (.05, .2), (0, .19)], sides=20, mat=M["PaintGreen"]), kit.sphere("f", .06, 18, 10, loc=(0, -.06, .055), scale=(.86, 1.7, .9), mat=M["PaintGreen"]), B("s", (.1, .23, .022), (0, -.058, .011), mat=M["Bakelite"], bevel=.01)], (.72 + s * .14, -.2 - s * .03, OZ), (0, 0, 8 - s * 22)))
pout.append(sheet("mat", 16, 10, lambda u, v: V((-.42 + u * .84, -.66 + v * .44, OZ + .014 + .003 * sin(u * 31) * sin(v * 23))), "Rope", (3, 1.6), .012))
def oar(p, rot): return moved([T("s", [(0, 0, 0), (0, 0, 1.35)], .017, sides=10, curved=False, mat=M["WoodWorn"]), kit.prism("b", [(-.02, 0), (-.06, .1), (-.062, .42), (.062, .42), (.06, .1), (.02, 0)], .014, loc=(0, .007, 1.3), rot=(90, 0, 0), mat=M["PaintGreen"], bevel=.004), T("g", [(0, 0, -.02), (0, 0, .13)], .022, sides=10, curved=False, mat=M["Leather"])], p, rot)
pout += [moved([T("r", [(.2 * cos(t), 0, .2 * sin(t)) for t in (2 * pi * i / 28 for i in range(28))], .052, sides=12, closed=True, mat=M["Linen"])] + [T("w%d" % i, [(.2 * cos(a) + .058 * cos(t) * cos(a), .058 * sin(t), .2 * sin(a) + .058 * cos(t) * sin(a)) for t in (2 * pi * j / 12 for j in range(12))], .014, sides=6, closed=True, mat=M["Curtain"]) for i, a in enumerate(pi / 4 + k * pi / 2 for k in range(4))], (-2.24, -.085, 2.05))]
nt = [T("hp", [(.16 * cos(t), 0, .2 * sin(t)) for t in (2 * pi * i / 22 for i in range(22))], .008, sides=7, closed=True, mat=M["WoodWorn"]), T("pl", [(0, 0, -.2), (0, .0, -1.35)], .013, sides=8, curved=False, mat=M["WoodWorn"])]
for i in range(12): a = 2 * pi * i / 12; nt.append(T("m%d" % i, [(.16 * cos(a), 0, .2 * sin(a)), (.13 * cos(a), -.12, .17 * sin(a) - .05), (.03 * cos(a), -.24, .04 * sin(a) - .12)], .0022, sides=4, mat=M["Rope"]))
for k, (y, q) in enumerate(((-.06, .9), (-.12, .8), (-.18, .52))): nt.append(T("r%d" % k, [(.16 * q * cos(t), y, .2 * q * sin(t) + y * .45) for t in (2 * pi * i / 14 for i in range(14))], .0022, sides=4, closed=True, mat=M["Rope"]))
pout += [moved(nt, (2.32, -.13, OZ + 1.42), (-5, 7, 0))]
# ship's bell beside the door
pout += [T("bk", [(-.86, -.03, 2.32), (-.86, -.15, 2.36), (-.86, -.2, 2.31)], .008, sides=8, mat=M["Iron"]), B("bp", (.05, .012, .16), (-.86, -.036, 2.28), mat=M["Iron"], bevel=.003)]
place("Bell", [kit.lathe("b", [(.082, -.17), (.08, -.158), (.06, -.13), (.047, -.075), (.043, -.045), (.022, -.028), (0, -.026)], sides=30, mat=M["Brass"]), T("e", [(.012 * cos(t), 0, -.014 + .014 * sin(t)) for t in (2 * pi * i / 12 for i in range(12))], .004, sides=6, closed=True, mat=M["Brass"]), kit.sphere("c", .014, 12, 8, loc=(0, 0, -.165), mat=M["Iron"]), T("r", [(0, 0, -.17), (.004, 0, -.26), (-.003, 0, -.36)], .006, sides=6, mat=M["Rope"]), kit.sphere("k", .013, 10, 8, loc=(-.003, 0, -.365), mat=M["Rope"])], (-.86, -.2, 2.3))
# fishing rod in its rest: origin at the butt; the line and float are drawn in the page
pout += [T("rs", [(-.35, -4.38, .48), (-.45, -4.62, .768)], .014, sides=8, curved=False, mat=M["Iron"]), T("rs2", [(-.45 + .03 * cos(t), -4.62, .796 + .03 * sin(t)) for t in (pi + pi * i / 8 for i in range(9))], .007, sides=6, mat=M["Iron"])]
rd = V((-.46, -.72, .46)).normalized(); seg = [(0, .013), (.5, .011), (1.1, .008), (1.8, .005), (2.45, .0025)]
rod = [T("s%d" % i, [tuple(rd * a), tuple(rd * b)], (r + r2) / 2, sides=8, curved=False, mat=M["WoodLoose"]) for i, ((a, r), (b, r2)) in enumerate(zip(seg, seg[1:]))] + [T("gr", [tuple(rd * -.02), tuple(rd * .3)], .019, sides=10, curved=False, mat=M["Dough"])]
rod += [T("ey%d" % i, [tuple(rd * t + V((.011 * cos(a), 0, -.012 + .011 * sin(a)))) for a in (2 * pi * k / 8 for k in range(8))], .0014, sides=4, closed=True, mat=M["Brass"]) for i, t in enumerate((.8, 1.3, 1.8, 2.44))]
rod += [C("rl", .034, .03, sides=20, loc=tuple(rd * .2 + V((0, 0, -.045))), rot=(0, 90, 0), mat=M["Brass"], bevel=.004), T("cr", [tuple(rd * .2 + V((.02, 0, -.045))), tuple(rd * .2 + V((.045, 0, -.045))), tuple(rd * .2 + V((.045, 0, -.085)))], .004, sides=6, curved=False, mat=M["Iron"])]
place("Rod", rod, (-.25, -4.26, .6)); tip = V((-.25, -4.26, .6)) + rd * 2.45
kit.sphere("RodTip", .003, 6, 4, loc=tuple(tip), mat=M["Brass"])
place("Bobber", [kit.sphere("a", .032, 16, 10, mat=M["DiceRed"]), kit.lathe("w", [(.0335, -.002), (.0335, .004), (.026, .02), (.0, .034)], sides=16, mat=M["Ivory"]), C("s", .003, .07, sides=6, loc=(0, 0, .05), mat=M["WoodDark"])], (-1.8, -6.0, .008))

# ================================================================= the rowing boat (origin amidships at the waterline, bow to -Y)
def hull(name, inset, mat, bands=5):
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); n = 26; L = 1.28
    half = lambda t: (.52 - inset) * (1 - max(0, -t) ** 2.6) ** .72 * (1 - .30 * max(0, t) ** 2.2); sheer = lambda t: .27 + .15 * max(0, -t) ** 2 + .05 * max(0, t) ** 2
    def pt(t, s, side, out=0): w = half(t) * (s ** .52 if s > 0 else 0) + out; keel = -.09 + .13 * max(0, -t) ** 4 + inset; return V((side * max(w, .0), t * L, keel + (sheer(t) - keel) * s ** 1.55))
    for side in (-1, 1):
        for b in range(bands):
            s0, s1 = b / bands, (b + 1) / bands + (.02 if b < bands - 1 else 0); ov = R.random() * 4
            for i in range(n):
                t0, t1 = -1 + 2 * i / n, -1 + 2 * (i + 1) / n; q = [pt(t0, s0, side, .011 if b and not inset else 0), pt(t1, s0, side, .011 if b and not inset else 0), pt(t1, s1, side), pt(t0, s1, side)]
                if (side > 0) == (inset == 0): q = q[::-1]
                try: f = bm.faces.new([bm.verts.new(p) for p in q])
                except ValueError: continue
                f.smooth = True
                for l in f.loops: c = l.vert.co; l[uv].uv = (c.y, ov + c.z * 1.3 + abs(c.x) * .6)
    # transom
    k = [pt(1, s / 6, 1) for s in range(7)]; f = bm.faces.new([bm.verts.new(p) for p in k + [V((-p.x, p.y, p.z)) for p in k[::-1][:-1]]]); [setattr(l[uv], "uv", (l.vert.co.x, l.vert.co.z)) for l in f.loops]
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0005); return kit._object(name, bm, (0, 0, 0), (0, 0, 0), M[mat]), pt, half
h1, pt, half = hull("o", 0, "PaintGreen"); h2, pt2, half2 = hull("i", .018, "WoodWorn"); boat = [h1, h2]
for side in (-1, 1): boat.append(T("g%d" % side, [tuple(pt(-1 + 2 * i / 24, 1, side) + V((0, 0, .006))) for i in range(25)], .02, sides=8, mat=M["WoodWorn"]))
bt = Batch("bt", "WoodWorn", .003)
for i in range(7): x = -.33 + i * .11; e = .78 - abs(x) * 1.0; bt.box((.104, e + .98, .016), (x, (.98 - e) / 2, .062), (0, 0, 0), (0, 1, 0))
for y, w in ((-.5, .86), (.12, 1.0), (.82, .84)): bt.box((w, .2, .028), (0, y, .19))
bt.box((.05, .05, .5), (0, -1.27, .22), (-14, 0, 0)); bt.box((.72, .03, .06), (0, 1.27, .27))
boat += [bt.done()] + [T("rb%d" % i, [tuple(pt2(y, s / 8, sd) * 1) for sd, ss in ((-1, range(8, -1, -1)), (1, range(1, 9))) for s in ss], .011, sides=6, mat=M["WoodWorn"]) for i, y in enumerate((-.62, -.2, .3, .72))]
boat += [oar((.18, 1.1, .235), (86, 0, 4)), oar((-.2, 1.05, .235), (86, 0, -6)), T("ol", [(.5, .3 + .03 * cos(t), .34 + .03 * sin(t)) for t in (pi + pi * i / 6 for i in range(7))], .007, sides=6, mat=M["Iron"]), T("ol2", [(-.5, .3 + .03 * cos(t), .34 + .03 * sin(t)) for t in (pi + pi * i / 6 for i in range(7))], .007, sides=6, mat=M["Iron"])]
boat += [coil(0, -.85, .075, .05, 3, 2, .012), bucket(.18, .5, .07, 20), moved([kit.lathe("tb", [(.09, 0), (.09, .11), (0, .11)], sides=20, mat=M["Tin"])], (-.16, .46, .07))]
place("Boat", boat, (1.78, -3.72, 0), 9)
pout += [swag((.68, -4.5, .72), (1.62, -4.92, .38), .22, .012)]

# ================================================================= inside
IZ = DECK + .0
# --- bed: mattress, pillows and quilt join the baked set
mt = kit.box("Static_Mattress", (BX1 - BX0 - .07, BY1 - BY0 - .16, .17), ((BX0 + BX1) / 2, (BY0 + BY1) / 2 - .01, BTOP + .085), mat=M["Linen"], bevel=.055, segments=5); kit.smooth(mt, 70)
pl = []
for i, (x, y, rz, tl) in enumerate(((-2.0, 3.62, 3, 16), (-1.98, 3.46, -7, 8))): q = kit.sphere("p%d" % i, .5, 40, 24, loc=(x, y, BTOP + .25 + (.03 if i else 0)), rot=(tl, 0, rz), mat=M["Linen" if not i else "Curtain"]); pl.append(q); [setattr(v, "co", V((math.copysign(abs(v.co.x * 2) ** .55, v.co.x) * .33, math.copysign(abs(v.co.y * 2) ** .6, v.co.y) * .19, v.co.z * .17 * (1 + .12 * sin(v.co.x * 17 + v.co.y * 9))))) for v in q.data.vertices]
pillow = kit.join("Static_Pillow", pl)
QT = BTOP + .19
def drape(u, v):
    a = u * 1.24; y = BY0 + .07 + v * 1.33; wr = .010 * sin(a * 13 + v * 5) * sin(v * 17 + a * 3) + .014 * noise_(a * 3, v * 4); edge = BX1 - BX0 - .02
    if a < edge: x, z = BX0 + .02 + a, QT + wr - .05 * max(0, (a - edge + .06) / .06) ** 2 * .4
    else: k = a - edge; x, z = BX1 + .02 + .012 * sin(v * 27) * min(1, k * 6) + .012, QT - .02 - k
    if v > .9: z += .022 * sin((v - .9) / .1 * pi)     # folded back at the pillow
    if v < .06: z -= (.06 - v) * .6
    return V((x, y, z))
from mathutils import noise as _n
noise_ = lambda x, y: _n.noise(V((x, y, 3.3)))
quilt = sheet("Static_Quilt", 48, 48, drape, "Quilt", (1, 1.1), .022)
# --- rug, flat but not perfectly so, with a fringe
RX, RY, RW, RH = -.38, 1.95, 1.9, 1.22; rr_ = math.radians(-4)
def rugp(u, v): x, y = (u - .5) * RW, (v - .5) * RH; x += .012 * sin(v * 6); y += .01 * sin(u * 7); return V((RX + x * cos(rr_) - y * sin(rr_), RY + x * sin(rr_) + y * cos(rr_), IZ + .012 + .006 * max(0, noise_(u * 5, v * 4)) + .010 * math.exp(-((u - .13) / .035) ** 2) * v))
rugo = sheet("Static_Rug", 40, 26, rugp, "Rug", (1, 1), .008); fr = []
for i in range(46):
    for e in (0, 1): a = rugp(e, (i + .5) / 46); dx = (1 if e else -1) * R.uniform(.045, .07); fr.append(T("f", [tuple(a), tuple(a + V((dx * .5, R.uniform(-.01, .01), -.004))), tuple(a + V((dx, R.uniform(-.018, .018), -.008)))], .0045, sides=4, curved=False, mat=M["Linen"]))
pin.append(kit.join("fringe", fr))
# --- curtains, drawn back, on rods
def curtain(name, x, y0, along, w, z0, z1, flip=1):
    def f(u, v):
        pinch = 1 - .45 * math.exp(-((v - .42) / .16) ** 2); a = (u * w) * pinch if flip > 0 else w - (1 - u) * w * pinch; dp = .028 * sin(u * 27) * (.6 + .4 * v) + .05; z = z1 - (1 - v) * (z1 - z0)
        return V((x + a, y0 + dp, z)) if along == "x" else V((y0 - dp, x + a, z))
    return sheet(name, 36, 12, f, "Curtain", (w * 5, 4), .006, True)   # faces the room, which is the side the light is baked on
cur = [curtain("c0", -2.06, .08, "x", .24, 1.45, 2.56), curtain("c1", -1.28, .08, "x", .24, 1.45, 2.56, -1), curtain("c2", 1.04, .08, "x", .24, 1.48, 2.56), curtain("c3", 1.82, .08, "x", .24, 1.48, 2.56, -1), curtain("c4", 1.22, 2.44, "y", .26, 1.52, 2.5), curtain("c5", 2.36, 2.44, "y", .26, 1.52, 2.5, -1)]
soft = [mt, pillow, quilt, rugo, kit.join("Static_Curtains", cur)]
pin += [T("cr0", [(-2.1, .13, 2.55), (-1.0, .13, 2.55)], .009, sides=8, curved=False, mat=M["Iron"]), T("cr1", [(1.0, .13, 2.55), (2.1, .13, 2.55)], .009, sides=8, curved=False, mat=M["Iron"]), T("cr2", [(2.39, 1.16, 2.49), (2.39, 2.66, 2.49)], .009, sides=8, curved=False, mat=M["Iron"])]

# --- iron stove on a stone hearth, kettle, flue through the roof
SX, SY = 1.93, 3.4
flag = {(a, b): ((a - 1.5) * .29 + (R.uniform(-.03, .03) if 0 < a < 3 else R.uniform(-.008, .008)), (b - 1.5) * .3 + (R.uniform(-.03, .03) if 0 < b < 3 else R.uniform(-.008, .008))) for a in range(4) for b in range(4)}   # nine flagstones cut to fit one another, a joint between them
def stone(a, b):
    c = [flag[a, b], flag[a + 1, b], flag[a + 1, b + 1], flag[a, b + 1]]; m = (sum(q[0] for q in c) / 4, sum(q[1] for q in c) / 4); s = [(q[0] - m[0], q[1] - m[1]) for q in c]; cut = []
    for i, q in enumerate(s): p_, n_ = s[i - 1], s[(i + 1) % 4]; e = R.uniform(.07, .16); cut += [tuple((q[j] + (o[j] - q[j]) * e) * .955 for j in (0, 1)) for o in (p_, n_)]   # each corner knocked off
    return kit.prism("hs%d%d" % (a, b), cut, .044 + R.uniform(-.003, .003), loc=(SX + m[0], SY + m[1], IZ - .004), mat=M["Stone"], bevel=.009)
slab = [stone(a, b) for a in range(3) for b in range(3)]; pin += slab
body = B("sb", (.5, .42, .46), (SX, SY, IZ + .38), mat=M["Iron"], bevel=.02, segments=3); kit.cut(body, kit.apply(B("h", (.3, .3, .24), (SX, SY - .15, IZ + .38))))
pin += [body, B("st", (.58, .5, .03), (SX, SY, IZ + .625), mat=M["Iron"], bevel=.008), B("sp", (.54, .46, .025), (SX, SY, IZ + .16), mat=M["Iron"], bevel=.006), C("h1", .09, .008, sides=28, loc=(SX - .12, SY - .02, IZ + .643), mat=M["Iron"], bevel=.002)]
pin += [kit.lathe("lg%d" % i, [(.026, 0), (.014, .05), (.022, .12), (.034, .15)], sides=12, loc=(SX + a * .21, SY + b * .17, IZ + .02), mat=M["Iron"]) for i, (a, b) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1)))]
rz_ = roof_z(SX); pin += [C("fl", .062, rz_ - IZ - .5, sides=24, loc=(SX + .1, SY + .08, (IZ + .63 + rz_ + .13) / 2), mat=M["Iron"]), hoop(.063, IZ + .9), hoop(.063, IZ + 1.7), kit.lathe("fc", [(.12, 0), (.12, .012), (.07, .03)], sides=26, loc=(SX + .1, SY + .08, rz_ - .12), mat=M["Iron"])]
for o in pin[-3:-1]: o.location = (SX + .1, SY + .08, 0)
pout += [C("ch", .068, .95, sides=22, loc=(SX + .1, SY + .08, rz_ + .5), mat=M["Iron"]), kit.lathe("cc", [(.13, 0), (.01, .1), (0, .1)], sides=22, loc=(SX + .1, SY + .08, rz_ + 1.02), mat=M["Iron"])]
quad("Ember", .28, .22, (SX, SY - .03, IZ + .375), (90, 0, 0), "Ember")
for i in range(3): pin.append(C("lo%d" % i, .035, .24, sides=9, loc=(SX, SY - .09 - (i % 2) * .04, IZ + .295 + i * .035), rot=(0, 90, -8 + i * 9), mat=M["WoodDark"]))
sd = [B("a", (.34, .02, .05), (.17, 0, .115), mat=M["Iron"], bevel=.004), B("b", (.34, .02, .05), (.17, 0, -.115), mat=M["Iron"], bevel=.004)] + [B("c%d" % i, (.034, .02, .27), (.02 + i * .06, 0, 0), mat=M["Iron"], bevel=.004) for i in range(6)] + [B("k", (.03, .03, .09), (.33, -.022, 0), mat=M["Brass"], bevel=.006)]
place("StoveDoor", sd, (SX - .17, SY - .222, IZ + .38))
pin.append(moved([kit.lathe("k", [(.08, 0), (.098, .02), (.1, .06), (.082, .115), (.04, .135), (.038, .142), (0, .142)], sides=30, mat=M["Copper"]), kit.sphere("kn", .013, 12, 8, loc=(0, 0, .155), mat=M["Brass"]), T("sp", [(.085, 0, .045), (.13, 0, .07), (.15, 0, .12), (.17, 0, .125)], .013, sides=10, mat=M["Copper"]), T("hn", [(-.07, 0, .115), (-.075, 0, .19), (0, 0, .235), (.075, 0, .19), (.07, 0, .115)], .007, sides=8, mat=M["Brass"])], (SX - .12, SY - .02, IZ + .647), (0, 0, 205)))
# poker and axe
pin += [T("pk", [(1.58, 3.86, IZ + .02), (1.6, 3.92, IZ + .72)], .007, sides=6, curved=False, mat=M["Iron"]), moved([T("a", [(0, 0, 0), (.01, 0, .3), (0, 0, .62)], .014, sides=8, mat=M["WoodLoose"]), kit.prism("hd", [(-.02, -.03), (.05, -.05), (.12, -.075), (.125, .06), (.05, .035), (-.02, .03)], .022, loc=(0, .011, .585), rot=(90, 0, 0), mat=M["Steel"], bevel=.003)], (1.0, 3.72, IZ), (-12, -4, 10))]

# --- shelf over the television
def candle(x, y, z, h=.09, r=.016, dish=True):
    global CANDLES
    p = [kit.lathe("w", [(r, 0), (r * 1.04, h * .5), (r * .98, h), (r * .7, h - .004), (0, h - .006)], sides=16, loc=(x, y, z), mat=M["Wax"])] + ([kit.lathe("d", [(.035, 0), (.045, .012), (.04, .012), (.03, .003), (0, .003)], sides=22, loc=(x, y, z - .002), mat=M["Brass"])] if dish else [])
    kit.lathe("Flame%d" % len(CANDLES), [(.0015, 0), (.0052, .008), (.0038, .02), (0, .036)], sides=10, loc=(x, y, z + h + .001), mat=M["Flame"]); CANDLES.append((x, y - .02 if y > 2 else y + .03, z + h + .05)); return p
CANDLES = []
def books(x, y, z, n, along="x", back=1, lean=False):
    out_ = []; ph = 0
    for i in range(n):
        w, h, dp = R.uniform(.022, .05), R.uniform(.19, .27), R.uniform(.13, .17); m = R.choice(("BookRed", "BookBlue", "BookGreen", "BookTan", "Leather")); t = 0 if i < n - 1 or not lean else 9
        size = (w, dp, h) if along == "x" else (dp, w, h); at = (x + w / 2, y, z + h / 2) if along == "x" else (y, x + w / 2, z + h / 2); 
        a = math.radians(t); x += min(h * sin(a), ph * math.tan(a)); turn = lambda px, pz: (x + px * cos(a) - pz * sin(a), y, z + px * sin(a) + pz * cos(a))   # leaning: stands on its near corner, top against the book before it
        out_.append(B("bk", size, turn(w / 2, h / 2) if t else at, (0, -t, 0), mat=M[m], bevel=.004))
        for q in (.22, .78): out_.append(B("bd", tuple(s + (.0025 if k != 2 else 0) if k != 2 else .006 for k, s in enumerate(size)), turn(w / 2, h * q) if t else (at[0], at[1], z + h * q), (0, -t, 0), mat=M["Brass"]))
        x += w + .003 + (.02 if t else 0); ph = h
    return out_
pin += [tankard(-.72, 3.83, SZ, 200), tankard(-.56, 3.8, SZ, 330, "Tin"), tankard(-.38, 3.84, SZ, 250), tankard(.98, 3.82, SZ, 210)] + candle(.36, 3.8, SZ, .1) + candle(.47, 3.84, SZ, .06, .018) + books(.56, 3.84, SZ, 7, lean=True)
pin += [tankard(-.55 + i * .26 + .043, 3.87, SZ - .1955, 0, m, 1.0, 0) for i, m in ((0, "WoodLoose"), (1, "Tin"), (3, "WoodLoose"), (4, "Tin"), (5, "WoodLoose"))]
for o in pin[-5:]: o.rotation_euler = (0, math.radians(-78), math.radians(4))   # hung by the handle on the pegs under the shelf (furniture.py)
pin += [kit.lathe("jg", [(.055, 0), (.085, .06), (.08, .14), (.042, .19), (.05, .235), (.043, .235), (.036, .19), (0, .18)], sides=30, loc=(-.13, 3.82, SZ), mat=M["Ceramic"]), T("jh", [(-.09, 3.82, SZ + .21), (-.03, 3.82, SZ + .2), (-.03, 3.82, SZ + .12), (-.055, 3.82, SZ + .08)], .009, sides=8, mat=M["Ceramic"]), kit.lathe("bt", [(.036, 0), (.037, .13), (.014, .17), (.013, .225), (.017, .23), (0, .23)], sides=24, loc=(.12, 3.84, SZ), mat=M["GlassGreen"]), kit.lathe("bt2", [(.03, 0), (.031, .1), (.012, .13), (.011, .18), (.014, .185), (0, .185)], sides=24, loc=(.22, 3.8, SZ), mat=M["Leather"])]
# --- bookcase, wall cloak and hat, hanging herbs, garlic and pans
pin += books(QX - .47, .19, FZ + .445, 13, lean=True) + books(QX + .1, .19, FZ + .445, 6) + books(QX - .46, .19, FZ + .075, 9, lean=True) + candle(QX + .12, .19, FZ + .845, .12, .02)
pin += [kit.lathe("jr%d" % i, [(.045, 0), (.052, .04), (.05, .1), (.036, .12), (.04, .125), (0, .125)], sides=24, loc=(QX - .2 + i * .14, .19, FZ + .845), mat=M[m]) for i, m in enumerate(("Ceramic", "Copper"))] + [B("lb", (.3, .16, .24), (QX + .28, .19, FZ + .2), mat=M["Rope"], bevel=.02)]
cl = sheet("cloak", 26, 14, lambda u, v: V((-2.44 + .05 + (.02 + .035 * (1 - v)) * (1 + sin(u * 15 + v)) + .05 * sin(u * pi) * (1 - v * .6), 1.3 + (u - .5) * (.13 + .24 * (1 - v) ** .5) - .03 * (1 - v), 1.22 + v * .86 + .05 * (1 - v) * sin(u * 5))), "Wool", (2.6, 5), .01); pin += [cl, B("ph", (.03, .34, .06), (-2.435, 1.3, 2.12), mat=M["WoodLoose"], bevel=.004), T("pg", [(-2.43, 1.3, 2.12), (-2.33, 1.3, 2.15)], .01, sides=8, curved=False, mat=M["WoodLoose"]), kit.lathe("hat", [(.17, 0), (.175, .006), (.09, .014), (.085, .08), (.06, .115), (0, .12)], sides=28, loc=(-2.345, 1.3, 2.1), rot=(8, 62, 0), mat=M["Leather"])]
def bundle(x, y, z, L, mat="Herb"):
    p = [T("st", [(x, y, z + .14), (x, y, z)], .003, sides=4, curved=False, mat=M["Rope"])]
    for i in range(16):
        a, k = R.uniform(0, 6.28), R.uniform(.02, .085); e = V((x + cos(a) * k, y + sin(a) * k, z - L * R.uniform(.75, 1))); p.append(T("s", [(x, y, z), tuple(V((x, y, z)).lerp(e, .5) + V((cos(a) * .012, sin(a) * .012, 0))), tuple(e)], .003, sides=4, mat=M[mat]))
        for q in range(5): c = V((x, y, z)).lerp(e, .35 + q * .15); p.append(kit.prism("l", [(0, -.03), (.011, 0), (0, .03), (-.011, 0)], .0015, loc=tuple(c), rot=(R.uniform(0, 180), R.uniform(0, 180), R.uniform(0, 180)), mat=M[mat]))
    return p + [hoop(.012, z - .02, .02, "Rope")][:0]
for x, L, m in ((-1.05, .3, "Herb"), (-.78, .36, "Herb"), (-.5, .27, "Curtain"), (.32, .32, "Herb")): pin += bundle(x, 1.7, 2.8, L, m)
pin += [T("gs", [(-.22, 1.7, 2.95), (-.21, 1.7, 2.45)], .005, sides=5, curved=False, mat=M["Rope"])] + [kit.sphere("g%d" % i, .034, 14, 9, loc=(-.215 + .03 * cos(i * 2.4), 1.7 + .03 * sin(i * 2.4), 2.78 - i * .042), scale=(1, 1, .85), mat=M["Ceramic"]) for i in range(8)]
def pan(y, z, r, mat): return moved([kit.lathe("p", [(r * .8, 0), (r, .035), (r + .004, .035), (r * .8 + .002, -.004), (0, -.004)][::-1], sides=30, mat=M[mat]), T("h", [(r, 0, .03), (r + .19, 0, .045)], .008, sides=8, curved=False, mat=M["Iron"])], (2.42, y, z), (0, -90, 0))
pin += [pan(2.82, 1.95, .1, "Copper"), pan(3.02, 1.86, .075, "Copper")]
# --- counter: basin, jug, loaf and knife, jars on the shelf; a cask on its cradle by the window
pin += [kit.lathe("bs", [(.072, 0), (.128, .06), (.135, .065), (.123, .062), (.068, .01), (0, .01)], sides=34, loc=(2.2, .965, KZ), mat=M["Ceramic"]), kit.lathe("ju", [(.05, 0), (.07, .06), (.062, .14), (.045, .19), (.054, .22), (.047, .22), (.038, .19), (0, .18)], sides=26, loc=(2.378, .8, KZ), mat=M["Tin"])]
lf = kit.sphere("lf", 1, 72, 44, mat=M["Crust"]); lf.data.materials.append(M["Crumb"])   # a hand-shaped loaf, flat underneath. Its rings run across it and are laid along three slashes, so the cuts have clean edges
cuts = (-.46, 0, .46); ends = (.64, .7, .76, .82, .88, .93, .97, .99); rings_ = sorted([s * e for e in ends for s in (-1, 1)] + [c + d for c in cuts for d in (-.14, -.1, -.06, -.035, 0, .035, .06, .1, .14)])
zs = sorted({round(v_.co.z, 5) for v_ in lf.data.vertices}); ring_y = dict(zip(zs, [-1] + rings_ + [1])); assert len(zs) == len(rings_) + 2; open_ = set()
for v_ in lf.data.vertices:
    x0, y0, z0 = v_.co; y = ring_y[round(z0, 5)]; q = math.hypot(x0, y0) or 1; r_ = (1 - abs(y) ** 2.5) ** .5; x, up = x0 / q * r_, -y0 / q * r_; c = min(cuts, key=lambda k: abs(y - k)); s = y - c; top_ = max(0, min(1, up * 2.5)); lens = max(.1, 1 - (x / .7) ** 2) ** .6
    if up > .2 and abs(x) < .68 and abs(s) < .061: open_.add(v_.index)
    up = max(up, -.5) + top_ * lens * (-.13 * math.exp(-(s / .045) ** 2) + .07 * math.exp(-((abs(s) - .1) / .035) ** 2)); y += top_ * .3 * x * (1 - y * y) + (top_ * s * (lens - 1) if abs(s) < .061 else 0)
    v_.co = (x * .06 + .001 * noise_(y * 4, up * 4), y * .112, up * .052)
for f in lf.data.polygons: f.material_index = int(all(i in open_ for i in f.vertices))
kit.smooth(lf, 80); lf.location = (2.15, .675, KZ + .0165 + .52 * .052); lf.rotation_euler = (0, 0, math.radians(82))
pin += [lf, B("cb", (.2, .3, .016), (2.155, .64, KZ + .0085), (0, 0, 82), mat=M["WoodLoose"], bevel=.004), B("kb", (.024, .15, .002), (2.105, .574, KZ + .0235), (0, 0, 88), mat=M["Steel"]), B("kh", (.022, .085, .014), (2.2205, .57, KZ + .0238), (0, 0, 88), mat=M["Leather"], bevel=.004)]
pin += [kit.lathe("sj%d" % i, [(.04, 0), (.046, .02), (.046, .1), (.036, .12), (.038, .135), (0, .14)], sides=24, loc=(2.35, .74 + i * .13, 1.873), mat=M[m]) for i, m in enumerate(("Ceramic", "GlassGreen", "Copper", "Ceramic"))]
pin += [barrel((1.52, .16, FZ + .47), (-90, 0, 0), .62, .84), C("tp", .009, .06, sides=10, loc=(1.52, .72, FZ + .36), rot=(90, 0, 0), mat=M["Brass"]), B("tq", (.05, .01, .012), (1.52, .735, FZ + .385), mat=M["Brass"], bevel=.003)]
cr = Batch("cr", "WoodLoose", .003)
for y in (.25, .6): cr.box((.44, .05, .07), (1.52, y, FZ + .27)); [cr.box((.05, .05, .27), (1.52 + s * .18, y, FZ + .135)) for s in (-1, 1)]; [cr.box((.07, .05, .1), (1.52 + s * .17, y, FZ + .34), (0, s * -34, 0)) for s in (-1, 1)]
pin += [cr.done(), tankard(1.5, .74, FZ, 40)]
# lace mat under the aerial, a wired remote on the stand
pin += [kit.lathe("dy", [(.15, 0), (.15, .003), (0, .004)], sides=40, loc=(0, 3.66, DECK + 1.161), mat=M["Linen"])] + [C("ds%d" % i, .022, .003, sides=12, loc=(.155 * cos(2 * pi * i / 20), 3.66 + .155 * sin(2 * pi * i / 20), DECK + 1.1625), mat=M["Linen"]) for i in range(20)]
pin += [moved([B("r", (.036, .148, .03), (0, 0, .015), mat=M["Ivory"], bevel=.006, segments=3), C("a", .006, .003, sides=14, loc=(0, -.02, .0305), mat=M["PlasticGrey"]), B("dp", (.018, .006, .003), (0, .048, .0305), mat=M["PlasticGrey"]), B("dq", (.006, .018, .003), (0, .048, .0305), mat=M["PlasticGrey"]), T("s", [(0, -.074, .015), (.02, -.12, .006), (.07, -.13, .004), (.09, -.08, .004), (.05, -.06, .004)], .0035, sides=6, mat=M["Leather"])], (.44, 3.42, DECK + .5), (0, 0, -28))]

# ================================================================= the projects
# Quire: the spellbook on the lectern opens, turns and deals its cards, so src/scene/book.ts makes it
# Wandering: the painted land in the frame
quad("Wandering", PW, PH, (PX, 3.925, PZ), (90, 0, 0), "Canvas")
# Second Brain: the chest of books
place("Chest", [B("bn%d" % i, (.045, .425, .33), (x_, 0, .165), mat=M["Iron"], bevel=.003) for i, x_ in enumerate((-.27, .27))][:0] + [B("bf%d%d" % (i, s), (.045, .008, .33), (x_, s * .214, .165), mat=M["Iron"], bevel=.002) for i, x_ in enumerate((-.27, .27)) for s in (-1, 1)] + [B("lk", (.09, .012, .1), (0, -.215, .27), mat=M["Brass"], bevel=.004)] + [B("cb%d" % i, (w_, .3, h_), (x_, 0, .1 + h_ / 2 + z_), (0, 0, r_), mat=M[m_], bevel=.005) for i, (x_, w_, h_, z_, r_, m_) in enumerate(((-.24, .22, .05, .1, 6, "BookBlue"), (-.23, .2, .045, .152, -8, "BookRed"), (.02, .2, .06, .1, -3, "BookGreen"), (.26, .2, .05, .1, 9, "BookTan"), (.25, .19, .045, .152, 2, "Leather")))] + [C("sc%d" % i, .02, .3, sides=14, loc=(.02 + i * .03, .02 - i * .05, .19 + i * .02), rot=(90, 0, 70 + i * 30), mat=M["Paper"]) for i in range(2)], (CX, CY, FZ))
ld = Batch("ld", "WoodLoose", .003); arc = [(-.215 + .43 * i / 6, .0 + .13 * sin(pi * i / 6)) for i in range(7)]
for (y0, z0), (y1, z1) in zip(arc, arc[1:]): ld.prism([(-.4, y0 + .215, z0), (-.4, y1 + .215, z1), (-.4, y1 + .215, z1 + .022), (-.4, y0 + .215, z0 + .022)], (.8, 0, 0), (1, 0, 0))
for sx in (-.4, .385): ld.prism([(sx, y + .215, z) for y, z in arc], (.015, 0, 0), (0, 1, 0))
lid = [ld.done()] + [T("lb%d" % i, [(x_, y + .215, z + .024) for y, z in arc], .012, sides=6, curved=False, mat=M["Iron"]) for i, x_ in enumerate((-.27, .27))]
o = kit.join("ChestLid", lid); o.data.transform(Matrix.Translation((0, -.43, 0))); o.location = (CX, CY + .215, FZ + .322)
# Fluxdev Nova: a brass orrery beside the television
NX, NY, NZ = -.66, 3.55, DECK + .5
place("Nova", [kit.lathe("b", [(.085, 0), (.09, .012), (.05, .03), (.018, .045), (.012, .12), (.016, .165), (.008, .17), (.008, .24)], sides=30, mat=M["Brass"]), T("rg", [(.17 * cos(t), .17 * sin(t), .165) for t in (2 * pi * i / 40 for i in range(40))], .005, sides=8, closed=True, mat=M["Brass"]), kit.sphere("sn", .034, 22, 14, loc=(0, 0, .262), mat=M["Sun"])] + [T("sp%d" % i, [(.012 * cos(a), .012 * sin(a), .155), (.17 * cos(a), .17 * sin(a), .165)], .003, sides=6, curved=False, mat=M["Brass"]) for i, a in enumerate(2 * pi * k / 3 for k in range(3))] + [C("tk%d" % i, .004, .016, sides=8, loc=(.17 * cos(2 * pi * i / 12), .17 * sin(2 * pi * i / 12), .175), mat=M["Brass"]) for i in range(12)], (NX, NY, NZ))
for i, (r, z, k, m) in enumerate(((.075, .2, .013, "Copper"), (.115, .215, .017, "PhoneRed"), (.15, .228, .015, "CanalBlue"))): a = i * 2.2; place("Orb%d" % i, [T("a", [(0, 0, z), (r * cos(a), r * sin(a), z), (r * cos(a), r * sin(a), .262)], .0025, sides=6, curved=False, mat=M["Brass"]), kit.sphere("o", k, 18, 12, loc=(r * cos(a), r * sin(a), .262), mat=M[m])], (NX, NY, NZ))
# Medical Assets: the medicine cabinet over the counter
cab = Batch("cb", "WoodLoose", .003)
for s in (-1, 1): cab.box((.15, .018, .46), (-.075, s * .19, 0))
for z in (-.22, 0, .22): cab.box((.15, .38, .016), (-.075, 0, z))
cab.box((.012, .38, .46), (-.006, 0, 0)); mb = [cab.done()] + [B("bk%d" % i, (.003, .36, .2), (-.0135, 0, z), mat=M["Cream"]) for i, z in enumerate((-.11, .11))]   # painted inside, so what is on the shelves can be seen
for i, (y, z, r, h, m) in enumerate(((-.12, -.21, .026, .1, "GlassGreen"), (-.05, -.21, .022, .13, "Leather"), (.03, -.21, .03, .08, "Ceramic"), (.11, -.21, .024, .12, "GlassGreen"), (-.1, .01, .03, .07, "Ceramic"), (0, .01, .022, .12, "GlassGreen"), (.1, .01, .028, .1, "Copper"))): mb.append(kit.lathe("v%d" % i, [(r, 0), (r, h * .65), (r * .96, h * .72), (r * .72, h * .78), (r * .42, h * .82), (r * .4, h * .95), (r * .5, h * .955), (r * .5, h), (0, h)], sides=36, loc=(-.075, y, z), mat=M[m]))
place("Cabinet", mb, (2.45, .42, 1.93))
dr = [B("d", (.018, .4, .47), (0, .2, 0), mat=M["WoodLoose"], bevel=.004), B("d2", (.008, .3, .36), (-.011, .2, 0), mat=M["Cream"], bevel=.003), B("x1", (.006, .05, .17), (-.017, .2, .02), mat=M["PaintGreen"], bevel=.001), B("x2", (.006, .17, .05), (-.0172, .2, .02), mat=M["PaintGreen"], bevel=.001), kit.sphere("k", .012, 12, 8, loc=(-.022, .37, -.03), mat=M["Brass"])]
place("CabinetDoor", dr, (2.29, .22, 1.93))
# Donuts: a plate of them on the counter
def donut(x, y, z, rz, icing):
    ring_ = lambda R0, r, a0, a1, n, wob=0: [(R0 + r * cos(a0 + (a1 - a0) * i / n), r * sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]
    p = [kit.lathe("d", ring_(.032, .02, 0, 2 * pi, 20), sides=36, mat=M["Dough"])]; bm_ = kit.lathe("i", ring_(.032, .0215, -.25, pi + .25, 14), sides=48, mat=M[icing])
    for v in bm_.data.vertices: a = math.atan2(v.co.y, v.co.x); v.co.z = max(v.co.z, .002 + .005 * sin(a * 5 + rz)) if v.co.z < .008 else v.co.z
    p.append(bm_)
    for i in range(22): a, k = R.uniform(0, 6.28), R.uniform(.022, .043); h = math.sqrt(max(0, .0215 ** 2 - (k - .032) ** 2)); p.append(C("s%d" % i, .0011, .006, sides=5, loc=(cos(a) * k, sin(a) * k, h + .0006), rot=(90, 0, R.uniform(0, 180)), mat=M[R.choice(("Ivory", "CanalBlue", "BookRed", "Dial"))]))
    return moved(p, (x, y, z), (R.uniform(-4, 4), R.uniform(-4, 4), rz))
place("Donuts", [kit.lathe("p", [(.06, 0), (.115, .012), (.118, .016), (.06, .006), (0, .006)], sides=40, mat=M["Ceramic"]), donut(-.045, .03, .027, 10, "IcingPink"), donut(.05, .035, .027, 80, "IcingDark"), donut(.0, -.052, .027, 200, "IcingPink"), donut(.004, .006, .064, 300, "IcingDark")], (2.2, .36, KZ))
# the letter box on the wall under the bell: a tin box with a sloped lid, a brass flap over its slot, and the letter that goes in
LX, LY, LZ = -.86, -.03, DECK + .74
pout += [kit.prism("lb", [(-.004, -.15), (-.104, -.15), (-.104, .075), (-.004, .12)], .24, loc=(LX - .12, LY, LZ), rot=(90, 0, 90), mat=M["PaintGreen"], bevel=.006),
    kit.prism("ld", [(0, .124), (-.118, .073), (-.118, .085), (0, .137)], .262, loc=(LX - .131, LY, LZ), rot=(90, 0, 90), mat=M["PaintGreen"], bevel=.003),
    B("lp", (.03, .02, .36), (LX, LY - .001, LZ - .03), mat=M["WoodLoose"], bevel=.003), B("sl", (.17, .003, .02), (LX, LY - .1045, LZ + .022), mat=M["PlasticBlack"]), B("lk", (.02, .004, .03), (LX, LY - .106, LZ - .09), mat=M["Brass"], bevel=.002)]
place("LetterFlap", [B("f", (.186, .004, .036), (0, -.003, -.018), mat=M["Brass"], bevel=.0015), C("h", .004, .186, sides=10, rot=(0, 90, 0), mat=M["Brass"])], (LX, LY - .1085, LZ + .042))
place("Letter", [B("e", (.15, .1, .0022), (0, 0, 0), mat=M["Paper"], bevel=.0008), C("w", .011, .002, sides=16, loc=(0, 0, .0018), mat=M["Curtain"])], (LX, LY - .175, LZ + .022))
# the devlog: a cloth-bound notebook on the porch table, beside the CV. Its cover turns about the spine
NW, NH, NX, NY, NZ = .125, .176, 1.335, -1.5, DECK + .7525
pout.append(moved([B("bk", (NW, NH, .003), (NW / 2, 0, .0015), mat=M["BookBlue"], bevel=.001), B("pg", (NW - .006, NH - .008, .009), (NW / 2 - .001, 0, .0075), mat=M["Paper"], bevel=.0006), B("sp", (.004, NH, .0135), (-.001, 0, .0068), mat=M["BookBlue"], bevel=.0015)] + [B("ln", (NW - .03, .0009, .0004), (NW / 2 + .002, .062 - i * .0125, .0121), mat=M["BookBlue"]) for i in range(10)], (NX, NY, NZ), (0, 0, 6)))
place("LogCover", [B("cv", (NW, NH, .003), (NW / 2, 0, .0015), mat=M["BookBlue"], bevel=.001), B("lb", (.062, .034, .0006), (NW / 2, .03, .0032), mat=M["Paper"]), B("el", (.004, NH + .001, .0008), (NW - .014, 0, .0032), mat=M["Curtain"])], (NX, NY, NZ + .0132), 6)
# the pinboard on the left wall, for what people have said. The page hides it until there is something real to pin up
cork = [B("ck", (.008, .62, .42), (.006, 0, 0), mat=M["Dough"])] + [B("fr%d" % i, s_, p_, mat=M["WoodLoose"], bevel=.002) for i, (s_, p_) in enumerate((((.022, .666, .022), (.012, 0, .221)), ((.022, .666, .022), (.012, 0, -.221)), ((.022, .022, .42), (.012, .322, 0)), ((.022, .022, .42), (.012, -.322, 0))))]
for y_, z_, w_, h_, a_, m_ in ((-.18, .05, .17, .2, 3, "Paper"), (.05, .07, .18, .15, -4, "Linen"), (.215, -.03, .14, .2, 2, "Paper"), (.0, -.12, .15, .11, 5, "Paper"), (-.2, -.13, .13, .08, -3, "Linen")): cork += [B("nt", (.0012, w_, h_), (.0118, y_, z_), (a_, 0, 0), mat=M[m_]), kit.sphere("pn", .006, 12, 8, loc=(.0165, y_, z_ + h_ / 2 - .014), mat=M["Curtain"])]
place("Pinboard", cork, (-2.446, 1.42, 2.12))
for i, o in enumerate(slab): kit.smooth(o, 50)
exec(compile((__import__("pathlib").Path(__file__).parent / "decor.py").read_text(encoding="utf8"), "decor.py", "exec"))
static += soft
kit.join("PropsIn", pin); kit.join("PropsOut", pout)
