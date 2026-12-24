"""Part of hut.py: the four painted miniatures on the D&D table. Each is put together from simple shapes in units of its own height (feet at 0, crown
at 1, facing -Y); each colour's shapes are then melted into one skin, as a cast figure is, and painted the way people paint them: a dark wash that
settles in the folds and a lighter brush over the edges, kept as vertex colours."""
import numpy as _np
FIG = .11   # how tall one stands, in metres

def fig_mat(name, metallic, roughness):
    m = kit.mat(name, "#888888", metallic=metallic, roughness=roughness); nt = m.node_tree; c = nt.nodes.new("ShaderNodeVertexColor"); c.layer_name = "Paint"
    nt.links.new(c.outputs["Color"], next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"]); return m
M["MiniPaint"], M["MiniMetal"] = fig_mat("MiniPaint", 0, .6), fig_mat("MiniMetal", .85, .4)
_lin = lambda h: _np.array([(lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)])

def ball(c, s, rot=(0, 0, 0)): s = (s,) * 3 if isinstance(s, (int, float)) else s; return kit.sphere("e", 1, 16, 10, loc=c, rot=rot, scale=s)
def rod(a, b):
    """One cone from a to b, each (x, y, z, radius)."""
    p, q = V(a[:3]), V(b[:3]); d = q - p; o = kit.cylinder("l", a[3], d.length, r2=b[3], sides=14, loc=(0, 0, 0)); o.rotation_euler = d.to_track_quat("Z", "Y").to_euler(); o.location = (p + q) / 2; return o
def limb(*pts):
    """A chain of rounded cones through (x, y, z, radius)."""
    return [rod(a, b) for a, b in zip(pts, pts[1:])] + [ball(p[:3], p[3]) for p in pts]
def cape(f, nu=22, nv=16, thick=.016):
    """Cloth: f(u, v) -> point, u across from -1 to 1 and v down from 0 to 1, given a thickness."""
    bm = bmesh.new(); g = [[bm.verts.new(f(-1 + 2 * i / nu, j / nv)) for i in range(nu + 1)] for j in range(nv + 1)]
    for j in range(nv):
        for i in range(nu): bm.faces.new((g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]))
    o = kit._object("cape", bm, (0, 0, 0), (0, 0, 0), None); s = o.modifiers.new("s", "SOLIDIFY"); s.thickness = thick; s.offset = 0; return kit.apply(o)
def gown(prof, folds, deep, lean=(0, 0), n=56):
    """A robe: a turned shape whose hem falls in folds. prof: [(radius, z), ...] from the hem up."""
    bm = bmesh.new(); z0, z1 = prof[0][1], prof[-1][1]; rows = []
    for r, z in prof:
        k = 1 - (z - z0) / (z1 - z0); rows.append([bm.verts.new(((r * (1 + deep * k * (math.sin(folds * a + 1.3 * math.sin(a * 2)) + .35 * math.sin(folds * 2.3 * a)))) * math.cos(a) + lean[0] * k * k, r * .86 * (1 + deep * k * math.cos(folds * a + 2 * math.sin(a))) * math.sin(a) + lean[1] * k * k, z)) for a in (2 * math.pi * i / n for i in range(n))])
    for a, b in zip(rows, rows[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(rows[0][::-1]); bm.faces.new(rows[-1]); return kit._object("gown", bm, (0, 0, 0), (0, 0, 0), None)

def painted(parts, colour, metal=False, melt=.0085, tris=1500, wash=.9, light=.55):
    """Melts the shapes into one skin (melt=0 leaves thin things as they are), thins it, and paints it."""
    o = kit.join("part", parts); o.data.materials.clear(); o.data.materials.append(M["MiniMetal" if metal else "MiniPaint"])
    if melt:
        r = o.modifiers.new("r", "REMESH"); r.mode = "VOXEL"; r.voxel_size = melt; r.use_smooth_shade = True; s = o.modifiers.new("s", "SMOOTH"); s.factor = .5; s.iterations = 3; kit.apply(o)
        n = sum(len(p.vertices) - 2 for p in o.data.polygons); tris *= .6
        if n > tris: d = o.modifiers.new("d", "DECIMATE"); d.ratio = tris / n; kit.apply(o)
    me = o.data
    for p in me.polygons: p.use_smooth = bool(melt)
    bm = bmesh.new(); bm.from_mesh(me); bm.normal_update(); bm.verts.ensure_lookup_table(); cav = _np.zeros(len(bm.verts))
    for v in bm.verts:
        e = [w.other_vert(v) for w in v.link_edges]
        if e: L = sum((q.co - v.co).length for q in e) / len(e); cav[v.index] = (sum((q.co for q in e), V()) / len(e) - v.co).dot(v.normal) / max(L, 1e-6)
    ring = [[w.other_vert(v).index for w in v.link_edges] + [v.index] for v in bm.verts]
    for _ in range(2 if melt else 0): cav = _np.array([cav[r].mean() for r in ring])
    up = _np.array([v.normal.z for v in bm.verts]); bm.free()
    base = _lin(colour); hot = _np.minimum(1, base * 1.7 + .10); k = _np.clip(cav * 10, 0, 1)[:, None] * wash; h = _np.clip(-cav * 6 - .30, 0, 1)[:, None] * light; col = base * (.80 + .26 * up[:, None]); col = col * (1 - k * .88); col = col * (1 - h) + hot * h
    at = me.color_attributes.new("Paint", "FLOAT_COLOR", "POINT"); at.data.foreach_set("color", _np.concatenate([_np.clip(col, 0, 1), _np.ones((len(col), 1))], 1).astype("float32").ravel())
    b = bmesh.new(); b.from_mesh(me); kit._box_uv(b); b.to_mesh(me); b.free(); return o
def thin(parts, colour, metal=False): return painted(parts, colour, metal, 0)

def stand(seed):
    """A round slotted base with a scrap of flagged floor and a tuft of grass."""
    q = random.Random(seed); p = [painted([kit.lathe("b", [(.285, -.055), (.285, -.045), (.262, 0), (0, 0)], sides=40)], "#1c1714", melt=0)]
    for o in p: [setattr(f, "use_smooth", abs(f.normal.z) < .9) for f in o.data.polygons]
    slabs = []
    for i in range(-2, 3):
        for j in range(-2, 3):
            x, y = i * .105 + (j % 2) * .05, j * .105
            if math.hypot(x, y) < .2: slabs.append(kit.box("s", (.094 + q.uniform(-.01, .01), .094 + q.uniform(-.01, .01), .03), (x, y, .004 + q.uniform(-.004, .006)), (q.uniform(-3, 3), q.uniform(-3, 3), q.uniform(-5, 5)), bevel=.008, segments=1))
    p.append(thin(slabs, "#7a756a")); a = q.uniform(0, 6.28)
    p.append(thin([kit.cylinder("g", .007, q.uniform(.06, .11), r2=.001, sides=5, loc=(math.cos(a) * .2 + q.uniform(-.035, .035), math.sin(a) * .2 + q.uniform(-.035, .035), .05), rot=(q.uniform(-24, 24), q.uniform(-24, 24), 0)) for _ in range(13)], "#6d8a34")); return p
def face(z, skin, y=-.052, s=1): return [painted([ball((0, y + .02, z), (.046 * s, .046 * s, .058 * s)), ball((0, y - .030 * s, z - .008), (.010, .016, .015)), ball((0, y - .004, z - .04 * s), (.024, .022, .018))], skin, melt=.005, tris=700), thin([ball((x, y - .018 * s, z + .010), (.0085, .010, .006)) for x in (-.019, .019)], "#1d1310")]

def knight():
    p = stand(1); S = "#b9c0c8"; G = "#d9a441"; RED = "#b3221f"
    p.append(painted([*limb((.07, 0, .44, .062), (.105, -.07, .25, .05), (.10, -.035, .06, .04)), *limb((-.07, 0, .44, .062), (-.115, .015, .25, .05), (-.125, .07, .06, .04)), ball((.105, -.10, .255), (.044, .035, .044)), ball((-.117, -.022, .255), (.044, .035, .044)), ball((.105, -.085, .035), (.042, .088, .034)), ball((-.14, .025, .035), (.042, .088, .034))], S, True, tris=1500))
    p.append(painted([gown([(.19, .27), (.165, .36), (.125, .47), (.13, .56), (.12, .66), (.07, .73)], 7, .09)], RED, tris=1500))
    p.append(painted([ball((0, -.012, .645), (.128, .098, .105)), rod((0, 0, .72, .06), (0, 0, .80, .05)), *[ball((x * .165, 0, .70 - i * .035), (.078 - i * .006, .078, .045)) for x in (-1, 1) for i in range(3)],
        *limb((-.17, 0, .67, .046), (-.265, -.05, .60, .04), (-.235, -.15, .73, .034)), ball((-.27, -.05, .60), .048), ball((-.232, -.158, .75), (.042, .042, .046)), *limb((.17, 0, .67, .046), (.235, -.07, .55, .04), (.15, -.17, .54, .036)), ball((.24, -.07, .55), .046),
        ball((0, -.008, .885), (.074, .084, .092)), *limb((0, -.055, .875, .05), (0, -.118, .855, .014)), kit.lathe("rim", [(.062, .80), (.085, .81), (.08, .83), (.06, .835)], sides=30)], S, True, melt=.0075, tris=3000))
    p.append(thin([kit.box("slit", (.098, .02, .010), (0, -.083, .905))] + [ball((x, -.098 + abs(x) * .5, .862 - i * .016), .0042) for x in (-.02, .02) for i in range(2)], "#120d0b"))
    p.append(painted(limb((0, .0, .985, .02), (0, .045, 1.045, .034), (0, .12, 1.06, .038), (0, .185, 1.0, .034), (0, .215, .90, .024), (0, .215, .82, .008)), "#d8332a", tris=700))
    p.append(painted([kit.lathe("belt", [(.128, .455), (.142, .458), (.142, .49), (.128, .493)], sides=36), kit.box("pouch", (.06, .04, .06), (-.09, -.105, .44), (0, 0, -24), bevel=.012)], "#5a3218", tris=700)); p.append(thin([kit.box("bk", (.045, .014, .042), (0, -.127, .474), bevel=.006)], G, True))
    # the shield, bowed, with a gold rim and cross; and the sword held high
    sh = lambda x, z, d=0: V((.115 + x * .92 + .05 * abs(x), -.245 + 1.5 * x * x - d + x * .30, .52 + z)); wd = lambda t: .125 * (1 if t < .45 else max(.02, 1 - ((t - .45) / .55) ** 2.1))
    p.append(painted([cape(lambda u, v: sh(u * wd(v), .165 - v * .37), 18, 20, .022)], RED, melt=.007, tris=900))
    p.append(thin([T_(f"r{i}", [sh(s * wd(t / 14), .165 - t / 14 * .37, .010) for t in range(15)], .010) for i, s in enumerate((-1, 1))] + [T_("top", [sh(x * .125, .165, .010) for x in (-1, -.5, 0, .5, 1)], .010), T_("c1", [sh(0, z, .015) for z in (.15, .05, -.05, -.17)], .012), T_("c2", [sh(x, .055, .015) for x in (-.115, -.05, 0, .05, .115)], .012)], G, True))
    a, d = V((-.232, -.16, .75)), V((-.16, -.10, .98)).normalized(); q = d.to_track_quat("Z", "Y"); bl = kit.prism("bl", [(-.024, 0), (0, -.007), (.024, 0), (0, .007)], .46); bl.rotation_euler = q.to_euler(); bl.location = a + d * .065; tp = kit.cylinder("tp", .024, .07, r2=.001, sides=4); tp.scale = (1, .3, 1); tp.rotation_euler = q.to_euler(); tp.location = a + d * .56
    gd = kit.box("gd", (.15, .022, .024), bevel=.007); gd.rotation_euler = q.to_euler(); gd.location = a + d * .058; p += [thin([bl, tp], "#dfe5ea", True), thin([gd, ball(tuple(a - d * .07), .022)], G, True), thin([T_("gr", [a - d * .06, a + d * .055], .013)], "#3a2012")]
    p.append(painted([cape(lambda u, v: V((u * (.13 + .15 * v) + .05 * v * v, .085 + .13 * v + .10 * v * v + .026 * math.sin(u * 9 + 1) * (.25 + v), .755 - .66 * v - .03 * u * u)))], "#7d1518", tris=1900)); return p

def wizard():
    p = stand(2); BLUE = "#2f55b8"; G = "#e0b04c"; SK = "#dba37c"
    p.append(painted([gown([(.215, .012), (.20, .10), (.165, .26), (.125, .42), (.115, .52), (.128, .62), (.10, .71), (.05, .77)], 8, .11, (.02, .03)), *limb((.12, .0, .66, .056), (.215, -.07, .56, .066), (.225, -.18, .575, .078)), *limb((-.12, 0, .66, .056), (-.22, -.08, .60, .064), (-.21, -.20, .67, .076)), *[ball((x, -.15, z), (.04, .06, .055)) for x, z in ((.225, .52), (-.225, .60))]], BLUE, tris=3400))
    p.append(painted([cape(lambda u, v: V((u * (.135 + .10 * v), .105 + .115 * v + .022 * math.sin(u * 8 + 2) * (.3 + v) - .16 * abs(u) ** 3 * (1 - v), .765 - .69 * v)))], "#1d2f74", tris=1500))
    p.append(painted([ball((0, -.005, .915), (.158, .15, .013), (6, -5, 0)), *limb((0, 0, .925, .078), (.008, .012, 1.02, .056), (.0, .055, 1.12, .038), (-.035, .125, 1.175, .024), (-.075, .185, 1.16, .009))], BLUE, melt=.0075, tris=1500))
    p.append(thin([kit.lathe("band", [(.076, .928), (.084, .930), (.079, .957), (.071, .957)], sides=30), kit.box("bk", (.036, .012, .034), (0, -.083, .944), (12, 0, 0), bevel=.005)], G, True)); p += face(.862, SK, -.058)
    p.append(painted([*limb((0, -.082, .815, .040), (.0, -.125, .72, .042), (.008, -.142, .60, .028), (.02, -.135, .50, .007)), *limb((-.045, -.07, .845, .02), (-.05, -.105, .76, .022), (-.02, -.13, .66, .012)), *limb((.045, -.07, .845, .02), (.05, -.105, .76, .022), (.025, -.13, .66, .012)), *limb((0, -.102, .848, .011), (.036, -.108, .832, .010), (.062, -.10, .80, .005)), *limb((0, -.102, .848, .011), (-.036, -.108, .832, .010), (-.062, -.10, .80, .005)), *[ball((x, -.03, .85), (.022, .04, .05)) for x in (-.05, .05)]], "#e9e4d6", melt=.006, tris=1700))
    p.append(thin([ball((x, -.086, .888), (.018, .009, .007), (0, x * 500, 0)) for x in (-.022, .022)], "#e9e4d6")); p.append(painted([ball((.225, -.245, .575), (.032, .034, .036)), ball((-.21, -.262, .685), (.030, .034, .022)), *[rod((-.21 + i * .014, -.28, .69, .009), (-.21 + i * .022, -.31, .725 - abs(i) * .008, .007)) for i in (-1, 0, 1)]], SK, melt=.005, tris=600))
    p.append(painted([kit.lathe("sash", [(.112, .50), (.128, .505), (.13, .54), (.114, .545)], sides=36), *limb((.05, -.105, .52, .024), (.062, -.135, .42, .018), (.055, -.16, .32, .024))], G, melt=.0065, tris=700)); p.append(painted([kit.box("bk", (.05, .085, .11), (.145, -.03, .43), (0, 10, 12), bevel=.008)], "#7b2a22", tris=300))
    st = [(.225, -.25, .02), (.23, -.255, .28), (.222, -.248, .55), (.232, -.252, .80), (.226, -.25, .95)]; p.append(painted([*[x for a, b in zip(st, st[1:]) for x in limb((*a, .0145), (*b, .0145))], *[y for s in (-1, 1) for y in limb((.226, -.25, .95, .015), (.226 + s * .045, -.25, 1.0, .013), (.226 + s * .044, -.25, 1.07, .010), (.226 + s * .012, -.25, 1.11, .006))]], "#6a4526", melt=.006, tris=1100))
    g = kit.sphere("gem", 1, 6, 4, loc=(.226, -.25, 1.035), scale=(.026, .026, .042)); p.append(thin([g], "#7fe6ff")); p.append(painted([*limb((-.21, -.285, .755, .032), (-.205, -.29, .80, .026), (-.218, -.285, .855, .014), (-.205, -.285, .90, .004)), *limb((-.19, -.285, .76, .016), (-.178, -.285, .82, .004))], "#58c8f5", melt=.005, tris=400, wash=0)); return p

def ranger():
    p = stand(3); GR = "#3f7a3c"; BR = "#6b4324"; SK = "#c98f66"
    p.append(painted([*limb((.06, -.01, .46, .06), (.085, -.135, .29, .048), (.075, -.115, .12, .04)), *limb((-.06, .01, .46, .06), (-.095, .06, .27, .047), (-.098, .115, .20, .036))], "#8a7350", tris=900)); p.append(painted([*limb((.077, -.12, .20, .05), (.075, -.115, .05, .044)), ball((.075, -.155, .035), (.040, .082, .032)), *limb((-.098, .11, .20, .049), (-.102, .165, .055, .042)), ball((-.102, .13, .032), (.040, .08, .030)), kit.lathe("cf", [(.044, .185), (.062, .19), (.062, .215), (.046, .218)], sides=20, loc=(.078, -.122, 0)), kit.lathe("cf", [(.044, .185), (.062, .19), (.062, .215), (.046, .218)], sides=20, loc=(-.097, .10, 0))], BR, tris=1300))
    p.append(painted([gown([(.165, .34), (.14, .42), (.112, .52), (.118, .62), (.10, .70), (.05, .77)], 6, .08), *limb((.115, -.01, .685, .05), (.13, -.17, .70, .04), (.10, -.30, .715, .033)), *limb((-.115, .01, .685, .05), (-.245, .06, .715, .04), (-.13, -.045, .735, .032))], GR, tris=1900))
    p.append(painted([*limb((.118, -.22, .706, .043), (.103, -.295, .714, .038)), *limb((-.20, .02, .725, .043), (-.14, -.035, .735, .038)), kit.lathe("belt", [(.112, .495), (.13, .498), (.13, .53), (.113, .533)], sides=32), kit.box("p1", (.055, .045, .065), (.10, -.075, .485), (0, 0, 40), bevel=.012), *limb((-.10, -.075, .66, .016), (.0, -.105, .59, .016), (.105, -.06, .53, .016))], BR, melt=.0065, tris=1300))
    p.append(painted([ball((.10, -.34, .718), (.028, .034, .034)), ball((-.115, -.062, .738), (.028, .032, .030))], SK, melt=.005, tris=400)); p += face(.862, SK, -.058)
    # hood and cloak in one piece, blown to one side
    p.append(painted([cape(lambda u, v: V((u * .086 * (1 - .28 * (1 - v)), .035 + .068 * math.cos(u * 1.45) - .112 * abs(u) ** 1.6, .975 - .15 * v - .05 * u * u * (1 - v))), 18, 10, .022), *limb((0, .075, .955, .05), (.012, .125, .925, .034), (.03, .165, .875, .012)), *limb((-.085, .005, .775, .042), (0, -.045, .765, .038), (.085, .005, .775, .042)), ball((0, .05, .785), (.12, .07, .05)),
        cape(lambda u, v: V((u * (.12 + .15 * v) - .12 * v * v, .10 + .10 * v + .10 * v * v + .03 * math.sin(u * 8 + v * 2) * (.2 + v), .775 - .60 * v + .06 * v * v * (1 - u))))], "#2c5a33", tris=3000))
    p.append(painted([kit.cylinder("qv", .042, .27, r2=.050, sides=18, loc=(-.085, .185, .66), rot=(-14, -24, 0))], BR, tris=350)); d = V((-.40, .22, .89)).normalized(); o = V((-.145, .22, .79))
    p.append(thin([T_("ar%d" % i, [o + V((.022 * math.cos(i * 1.6), .022 * math.sin(i * 1.6), 0)), o + V((.022 * math.cos(i * 1.6), .022 * math.sin(i * 1.6), 0)) + d * (.10 + .012 * i)], .005) for i in range(4)], "#c9ad7c")); p.append(thin([kit.box("fl", (.006, .034, .05), tuple(o + V((.022 * math.cos(i * 1.6), .022 * math.sin(i * 1.6), 0)) + d * (.075 + .012 * i)), (-12, -24, i * 40)) for i in range(4)], "#e8e2d0"))
    bow = [V((.10, -.355 + .20 * t * t - .05 * abs(t) ** 6, .718 + .335 * t)) for t in (-1 + i / 9 for i in range(19))]; p.append(painted([x for i, (a, b) in enumerate(zip(bow, bow[1:])) for x in limb((*a, .017 - .010 * abs(i - 9) / 9), (*b, .017 - .010 * abs(i - 8) / 9))], "#7a4a22", melt=.0055, tris=900))
    h = V((-.105, -.085, .738)); p.append(thin([T_("st", [bow[0], h, bow[-1]], .0028)], "#efe7d2")); e = V((.112, -.43, .722)); p.append(thin([T_("aw", [h, e], .0055)], "#c9ad7c")); t = kit.cylinder("hd", .014, .05, r2=.001, sides=4); t.rotation_euler = (e - h).to_track_quat("Z", "Y").to_euler(); t.location = e + (e - h).normalized() * .02; p.append(thin([t], "#cfd5da", True)); return p

def warlock():
    prof = [(.20, .012), (.185, .10), (.15, .27), (.112, .43), (.098, .52)]; wide = lambda z: next(r0 + (r1 - r0) * (z - z0) / (z1 - z0) for (r0, z0), (r1, z1) in zip(prof, prof[1:]) if z <= z1)
    def hem(x, z): r, k = wide(max(.012, z)), 1 - (z - .012) / .758; return V((x - .03 * k * k, -.86 * r * 1.05 * math.sqrt(1 - (x / r) ** 2) + .03 * k * k, z))   # lies on the front of the gown
    p = stand(4); PU = "#6a3a9c"; SK = "#b8475a"; G = "#d9a441"
    p.append(painted([gown([(.20, .012), (.185, .10), (.15, .27), (.112, .43), (.098, .52), (.118, .63), (.10, .71), (.05, .77)], 9, .12, (-.03, .03)), *limb((.115, 0, .68, .052), (.215, -.05, .60, .05), (.20, -.16, .57, .064)), *limb((-.115, 0, .68, .052), (-.23, -.05, .69, .048), (-.26, -.14, .80, .060))], "#33204f", tris=3200))
    p.append(painted([cape(lambda u, v: V((u * (.14 + .14 * v) + .07 * v * v, .085 + .11 * v + .09 * v * v + .028 * math.sin(u * 8.5) * (.2 + v), .785 - .71 * v)), 24, 18), cape(lambda u, v: V((u * (.075 + .055 * v), .075 - .13 * abs(u) ** 2.2 + .035 * v, .745 + .165 * v * (.55 + .45 * abs(u)))), 16, 6, .015), *[ball((x * .135, .0, .715), (.075, .075, .045), (0, x * 18, 0)) for x in (-1, 1)]], PU, tris=2700))
    p.append(thin([T_("hm%d" % i, [hem(x * (.035 + .06 * t), .49 - .47 * t) for t in (j / 12 for j in range(13))], .010) for i, x in enumerate((-1, 1))] + [kit.lathe("bl", [(.100, .495), (.113, .498), (.113, .522), (.102, .525)], sides=34), ball((0, -.105, .51), (.022, .012, .022)), ball((0, -.115, .70), (.018, .012, .024))], G, True)); p += face(.868, SK, -.055)
    p.append(painted([*limb((.20, -.215, .575, .028), (.19, -.245, .58, .024)), ball((-.265, -.195, .835), (.030, .026, .032)), *[x for i in range(4) for x in limb((-.287 + i * .015, -.205, .855, .009), (-.300 + i * .024, -.225, .895, .007), (-.295 + i * .020, -.250, .915, .005))]], SK, melt=.005, tris=700))
    p.append(painted([ball((0, .008, .90), (.062, .066, .064)), *limb((0, .05, .90, .05), (0, .085, .80, .045), (.01, .10, .68, .016)), *[x for s in (-1, 1) for x in limb((s * .052, -.02, .89, .022), (s * .068, -.04, .80, .022), (s * .06, -.075, .70, .008))]], "#17111f", tris=1100))
    p.append(painted([x for s in (-1, 1) for x in limb((s * .034, -.045, .935, .021), (s * .070, -.045, .995, .019), (s * .105, .0, 1.035, .016), (s * .118, .065, 1.025, .012), (s * .105, .105, .985, .007), (s * .088, .112, .955, .003))], "#d8c7a0", melt=.0055, tris=1200))
    p.append(painted(limb((0, .12, .30, .022), (-.05, .225, .16, .019), (-.16, .245, .09, .015), (-.245, .17, .115, .011), (-.265, .10, .17, .006)), SK, melt=.006, tris=500))
    p.append(painted([kit.box("bk", (.155, .115, .030), (.165, -.27, .585), (24, 0, 14), bevel=.006)], "#5b1f2b", melt=.005, tris=300)); p.append(thin([kit.box("pg", (.138, .100, .012), (.162, -.263, .604), (24, 0, 14))], "#efe3c2"))
    p.append(painted([ball((-.27, -.245, .965), .040), *limb((-.27, -.245, .985, .030), (-.258, -.24, 1.045, .017), (-.272, -.24, 1.10, .004)), *limb((-.29, -.245, .975, .020), (-.305, -.245, 1.04, .004)), *limb((-.248, -.245, .975, .020), (-.232, -.245, 1.03, .004))], "#9cf25a", melt=.0055, tris=600, wash=0)); return p

def T_(name, pts, r): return kit.tube(name, [tuple(q) for q in pts], r, sides=7, curved=False)
def mini(who, x, y, rz):
    o = kit.join("m", who()); o.scale = (FIG,) * 3; o.location = (x, y, .004 + .055 * FIG); o.rotation_euler = (0, 0, math.radians(rz)); return o
