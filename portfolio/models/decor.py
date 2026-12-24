"""Part of props.py: the things that make the room lived in. They keep to walls, corners and empty shelves, clear of every path the camera takes and
of everything that swings. They have their own random numbers, so adding one here doesn't reshuffle the rest of the hut."""
Q = random.Random(23)

# --- under the television: books, a stack of games, a crock of rolled maps and a box of cartridges
y0, zb = 3.52, FZ + .1155
def shelf_books(x, y, z, n):
    for i in range(n):
        w, h, dp = Q.uniform(.024, .046), Q.uniform(.2, .29), Q.uniform(.14, .18); pin.append(B("bk", (w, dp, h), (x + w / 2, y, z + h / 2), mat=M[Q.choice(("BookRed", "BookBlue", "BookGreen", "BookTan", "Leather"))], bevel=.004))
        pin.extend(B("bd", (w + .002, dp + .002, .005), (x + w / 2, y, z + h * q), mat=M["Brass"]) for q in (.2, .8)); x += w + .003
    return x
xb = shelf_books(-.85, y0, zb, 9); pin.append(moved([B("a", (.15, .2, .034), (0, 0, .017), mat=M["BookGreen"], bevel=.004), B("b", (.14, .185, .03), (.004, .002, .0495), (0, 0, 7), mat=M["BookRed"], bevel=.004), B("c", (.13, .17, .028), (-.004, 0, .0789), (0, 0, -9), mat=M["BookTan"], bevel=.004)], (-.42, y0, zb), (0, 0, 6)))
for i, (m, k, a) in enumerate((("BookBlue", .36, 0), ("BookRed", .34, -3), ("PaintGreen", .35, 4), ("BookTan", .27, -6))):   # board games, lids up
    z = zb + i * .0605; pin += [B("gm", (k, .25, .058), (-.01, y0, z + .029), (0, 0, a), mat=M[m], bevel=.004), B("lb", (k * .62, .003, .026), (-.01 + .1265 * math.sin(math.radians(a)), y0 - .1265 * math.cos(math.radians(a)), z + .03), (0, 0, a), mat=M["Cream"])]
pin.append(kit.lathe("cr", [(.075, 0), (.098, .03), (.105, .12), (.092, .18), (.098, .195), (.088, .195), (.082, .178), (.078, .03), (0, .03)], sides=34, loc=(.47, y0 + .02, zb), mat=M["Ceramic"]))
for i in range(6): a = i * 1.05; pin.append(moved([C("p", .014, .27 + .02 * (i % 3), sides=12, loc=(0, 0, .14), mat=M["Paper"]), C("t", .0152, .012, sides=12, loc=(0, 0, .13), mat=M["Curtain" if i % 2 else "Wool"])], (.47 + .034 * cos(a), y0 + .02 + .034 * sin(a), zb + .032), (-7 * sin(a), 7 * cos(a), 0)))
bx = Batch("bx", "WoodLoose", .002)
for s in (-1, 1): bx.box((.2, .012, .09), (.73, y0 + s * .085, zb + .046)); bx.box((.012, .158, .09), (.73 + s * .094, y0, zb + .046))
bx.box((.176, .158, .008), (.73, y0, zb + .006)); pin.append(bx.done()); pin += [B("ct", (.016, .118, .1), (.655 + i * .0215, y0, zb + .061), mat=M[("PlasticGrey", "BookRed", "PlasticGrey", "BookBlue", "PlasticGrey", "PlasticBlack", "PlasticGrey")[i]], bevel=.002) for i in range(7)]

# --- a cuckoo clock on the back wall; its pendulum is a part of its own, hung from the origin
KXc, KZc = 1.47, 2.2; q = Batch("cl", "WoodLoose", .003)
q.box((.2, .11, .25), (KXc, 3.885, KZc)); q.prism([(KXc - .1, 3.83, KZc + .125), (KXc + .1, 3.83, KZc + .125), (KXc, 3.83, KZc + .235)], (0, .11, 0), (0, 1, 0))
for s in (-1, 1): q.box((.19, .15, .016), (KXc + s * .067, 3.865, KZc + .183), (0, s * 47, 0))
q.box((.23, .13, .02), (KXc, 3.875, KZc - .132)); pin.append(q.done())
pin += [kit.lathe("df", [(.078, 0), (.078, .008), (.068, .012), (.066, .008), (0, .008)], sides=40, loc=(KXc, 3.83, KZc + .012), rot=(90, 0, 0), mat=M["Brass"]), C("dl", .066, .004, sides=40, loc=(KXc, 3.821, KZc + .012), rot=(90, 0, 0), mat=M["Cream"]), C("dn", .006, .008, sides=12, loc=(KXc, 3.816, KZc + .012), rot=(90, 0, 0), mat=M["Brass"])]
pin += [B("tk%d" % i, (.004, .002, .012), (KXc + .055 * sin(i * pi / 6), 3.8185, KZc + .012 + .055 * cos(i * pi / 6)), (0, i * 30, 0), mat=M["Iron"]) for i in range(12)]
pin += [B("hh%d" % i, (.006, .002, L), (KXc + L * .42 * sin(math.radians(a)), 3.8165 - i * .0015, KZc + .012 + L * .42 * cos(math.radians(a))), (0, a, 0), mat=M["Iron"]) for i, (a, L) in enumerate(((305, .036), (54, .05)))]
pin += [B("cd", (.044, .006, .05), (KXc, 3.828, KZc + .148), mat=M["PaintGreen"], bevel=.002)] + [kit.prism("lf%d" % i, [(0, -.04), (.017, -.012), (.012, .02), (0, .046), (-.012, .02), (-.017, -.012)], .008, loc=(KXc + s * x, 3.795, KZc + z), rot=(90, 0 if s > 0 else 0, 0), mat=M["Herb"]) for i, (s, x, z) in enumerate(((-1, .098, .09), (1, .098, .09), (-1, .104, -.1), (1, .104, -.1)))]
for s, L in ((-1, .34), (1, .46)): pin += [T("cn", [(KXc + s * .045, 3.875, KZc - .14), (KXc + s * .045, 3.875, KZc - .14 - L)], .002, sides=5, curved=False, mat=M["Brass"]), kit.lathe("wt", [(.004, 0), (.016, .02), (.021, .05), (.014, .085), (.004, .1)], sides=14, loc=(KXc + s * .045, 3.875, KZc - .24 - L), mat=M["Iron"])]
place("Pendulum", [T("r", [(0, 0, 0), (0, 0, -.2)], .003, sides=6, curved=False, mat=M["Brass"]), C("b", .026, .008, sides=28, loc=(0, 0, -.215), rot=(90, 0, 0), mat=M["Brass"], bevel=.003)], (KXc, 3.845, KZc - .125))

# --- small warm lights strung along the back beam
def bulb(x, y, z): return [C("sk", .0065, .018, sides=8, loc=(x, y, z - .009), mat=M["Iron"]), kit.sphere("Bulb", .0125, 12, 8, loc=(x, y, z - .029), scale=(1, 1, 1.35), mat=M["Fairy"])]
hooks = [-2.2 + i * .62 for i in range(7)]
for x in hooks: pin.append(C("hk", .006, .03, sides=8, loc=(x, 3.33, 2.985), rot=(90, 0, 0), mat=M["Iron"]))
for a, b in zip(hooks, hooks[1:]):
    pin.append(T("wr", [(a + (b - a) * i / 12, 3.318, 2.982 - .15 * (1 - (i / 6 - 1) ** 2)) for i in range(13)], .003, sides=5, curved=False, mat=M["PlasticBlack"]))
    for k in (.17, .39, .61, .83): pin += bulb(a + (b - a) * k, 3.318, 2.982 - .15 * (1 - (2 * k - 1) ** 2))

# --- pennants down the left wall, over the bed
pn = [V((-2.4, .35 + i * .3, 2.83 - .13 * (1 - ((i % 6) / 3 - 1) ** 2))) for i in range(13)]; pin.append(T("pr", [tuple(p) for p in pn], .004, sides=5, mat=M["Rope"]))
for i, (a, b) in enumerate(zip(pn, pn[1:])):
    m, d = a.lerp(b, .5), (b - a) * .36; tip = m + V((.03, 0, -.19)); w = lambda u, v, m=m, d=d, tip=tip: (m + d * (2 * u - 1)).lerp(tip, 1 - v) + V((.012 * sin(u * 6 + v * 4) * (1 - v), 0, -.004))
    pin.append(sheet("pn%d" % i, 4, 5, w, ("Curtain", "BookBlue", "Linen", "BookTan", "Wool")[i % 5], (.5, .5), .003))

# --- framed finds beside the bed: a pressed fern, a moth, two mushrooms
def framed(y, z, w, h, inside):
    f = Batch("fr", "WoodLoose", .002)
    for s in (-1, 1): f.box((.022, w + .036, .018), (.013, 0, s * (h / 2 + .009))); f.box((.022, .018, h), (.013, s * (w / 2 + .009), 0))
    pin.append(moved([f.done(), B("mt", (.006, w, h), (.004, 0, 0), mat=M["Linen"])] + inside, (-2.446, y, z)))
flat = lambda pts, y, z, a, m, d=.0025: kit.prism("fl", pts, d, loc=(.0085, y, z), rot=(90, a, 90), mat=M[m])
leaf = lambda L, w: [(0, 0), (w, L * .35), (w * .7, L * .72), (0, L), (-w * .7, L * .72), (-w, L * .35)]
framed(2.98, 2.03, .22, .3, [T("st", [(.01, .012 * sin(i), -.11 + i * .037) for i in range(7)], .0016, sides=5, mat=M["Herb"])] + [flat(leaf(.062 * (1 - i * .085), .0085), 0, -.085 + i * .021, s * 62, "Herb") for i in range(9) for s in (-1, 1)] + [flat(leaf(.03, .006), 0, .105, 0, "Herb")])
framed(3.34, 2.24, .24, .19, [flat([(0, .012), (s * .03, .05), (s * .088, .062), (s * .084, .02), (s * .05, -.004), (0, -.008)][::s], 0, 0, 0, "BookTan") for s in (-1, 1)] + [flat([(0, 0), (s * .045, -.004), (s * .058, -.03), (s * .034, -.058), (s * .008, -.03)][::s], 0, 0, 0, "Leather") for s in (-1, 1)] + [kit.sphere("bd", 1, 12, 8, loc=(.013, 0, -.004), scale=(.005, .0065, .03), mat=M["Leather"])] + [C("ey", .008, .002, sides=16, loc=(.0125, s * .055, .036), rot=(0, 90, 0), mat=M["Cream"]) for s in (-1, 1)])
framed(3.32, 1.9, .2, .24, [p for y, z, k in ((-.03, -.07, 1), (.045, -.075, .68)) for p in (flat([(-.011 * k, 0), (.011 * k, 0), (.008 * k, .085 * k), (-.008 * k, .085 * k)], y, z, 0, "Cream"), flat([(.05 * k * cos(t), .046 * k * sin(t)) for t in (pi * i / 14 for i in range(15))], y, z + .08 * k, 0, "Curtain", .004), *[C("sp", .006 * k, .002, sides=10, loc=(.0135, y + a * k, z + (.08 + b) * k), rot=(0, 90, 0), mat=M["Cream"]) for a, b in ((-.026, .014), (.004, .029), (.027, .012))])])

# --- a fern in a copper pot, in the corner by the bookcase
FX_, FY_ = -2.2, .56; pin += [kit.lathe("pt", [(.095, 0), (.125, .1), (.14, .2), (.15, .205), (.15, .225), (.135, .225), (.125, .19), (0, .19)], sides=34, loc=(FX_, FY_, IZ + .004), mat=M["Copper"])]
for i in range(17):
    a, L, rise = i * 2.4 + Q.uniform(-.2, .2), Q.uniform(.2, .27) if i > 8 else Q.uniform(.15, .22), Q.uniform(.16, .26) if i > 8 else Q.uniform(.3, .46); wall = min(1, (.19 if cos(a) < -.35 else .4) / L); L *= wall
    pt = lambda t, a=a, L=L, rise=rise: V((FX_ + cos(a) * (.03 + L * t), FY_ + sin(a) * (.03 + L * t), IZ + .19 + rise * (1.75 * t - 1.25 * t * t)))
    pin.append(T("fs", [tuple(pt(t / 6)) for t in range(7)], .0026, sides=4, curved=False, mat=M["Herb"]))
    for j in range(2, 13):
        t = j / 12.5; c = pt(t); d = (pt(t + .03) - pt(t - .03)).normalized(); sd = d.cross(V((0, 0, 1))).normalized(); k = .075 * sin(pi * min(1, t * 1.02 + .06)) ** .7
        bm = bmesh.new(); uv_ = bm.loops.layers.uv.new("UVMap")
        for s in (-1, 1): e = c + sd * s * k + d * k * .35 - V((0, 0, k * .22)); vs = [bm.verts.new(p) for p in (c - d * .008, c + sd * s * k * .5 + d * -.004, e, c + sd * s * k * .5 + d * .020 + V((0, 0, .003)), c + d * .010)]; bm.faces.new(vs if s > 0 else vs[::-1])
        pin.append(kit._object("fl", bm, (0, 0, 0), (0, 0, 0), M["Herb"]))

# --- over the door: antlers on a shield; a wreath to its left, a horseshoe to its right
pin.append(kit.prism("sd", [(0, -.13), (.075, -.06), (.095, .03), (.08, .1), (0, .125), (-.08, .1), (-.095, .03), (-.075, -.06)], .024, loc=(0, .068, 2.93), rot=(90, 0, 0), mat=M["Veneer"], bevel=.005))
for s in (-1, 1):
    main = [(s * .02, .07, 2.93), (s * .1, .12, 3.0), (s * .24, .17, 3.05), (s * .36, .19, 3.17), (s * .38, .2, 3.33)]; pin += [T("an", main, .0125, sides=9, mat=M["Ivory"]), kit.sphere("ab", .021, 12, 8, loc=main[0], mat=M["Ivory"])]
    pin += [T("at%d" % i, t, .0085, sides=7, mat=M["Ivory"]) for i, t in enumerate(([(s * .1, .12, 3.0), (s * .12, .19, 3.05), (s * .11, .22, 3.13)], [(s * .22, .165, 3.045), (s * .21, .19, 3.14), (s * .18, .2, 3.24)], [(s * .33, .185, 3.13), (s * .27, .2, 3.21), (s * .26, .2, 3.31)]))] + [kit.sphere("tp", r, 8, 6, loc=c, mat=M["Ivory"]) for c, r in ((main[-1], .0125), ((s * .11, .22, 3.13), .0085), ((s * .18, .2, 3.24), .0085), ((s * .26, .2, 3.31), .0085))]
WX, WZ = -.8, 2.02; pin.append(T("wr", [(WX + .115 * cos(t), .062, WZ + .115 * sin(t)) for t in (2 * pi * i / 24 for i in range(24))], .014, sides=7, closed=True, mat=M["Rope"]))
for i in range(64): a = i * .0982 * 1.0; r = .115 + Q.uniform(-.018, .018); m = "Herb" if i % 5 else "Curtain"; pin.append(kit.prism("wl", leaf(.052, .011), .002, loc=(WX + r * cos(a), .072 + Q.uniform(0, .016), WZ + r * sin(a)), rot=(90 + Q.uniform(-22, 22), math.degrees(-a) + Q.uniform(-40, 40), 0), mat=M[m]))
pin += [kit.sphere("br", .0085, 10, 7, loc=(WX + .115 * cos(a), .092, WZ + .115 * sin(a)), mat=M["PhoneRed"]) for a in (.4, .52, 2.3, 2.42, 3.9, 5.3, 5.42)] + [T("wh", [(WX, .05, WZ + .125), (WX, .046, WZ + .19)], .003, sides=5, curved=False, mat=M["Rope"]), C("wn", .006, .03, sides=8, loc=(WX, .05, WZ + .19), rot=(90, 0, 0), mat=M["Iron"])]
hs = [(.8 + .058 * sin(t), .052, 2.05 - .068 * cos(t)) for t in (math.radians(-148 + i * 14.8) for i in range(21))]; o = T("hs", hs, .0115, sides=8, curved=False, mat=M["Iron"]); pin += [o] + [C("hn", .004, .008, sides=8, loc=(hs[i][0], .039, hs[i][2]), rot=(90, 0, 0), mat=M["Steel"]) for i in (3, 6, 14, 17)]

# --- glass net floats hung in the corner over the counter
for x, y, z, r, m in ((2.16, .5, 2.56, .1, "GlassGreen"), (2.02, .34, 2.75, .078, "CanalGlass"), (2.24, .28, 2.82, .062, "GlassGreen")):
    pin += [kit.sphere("GlassFloat", r, 28, 18, loc=(x, y, z), mat=M[m]), T("hr", [(x, y, z + r + .02), (x, y, roof_z(x) - .06)], .004, sides=5, curved=False, mat=M["Rope"]), kit.sphere("kn", .012, 10, 7, loc=(x, y, z + r + .012), mat=M["Rope"])]
    for j in range(4): a = j * pi / 4; pin.append(T("nt", [(x + (r + .003) * sin(t) * cos(a), y + (r + .003) * sin(t) * sin(a), z + (r + .003) * cos(t)) for t in (2 * pi * i / 20 for i in range(20))], .003, sides=4, closed=True, mat=M["Rope"]))
    for h in (-.5, 0, .5): k = (r + .003) * math.sqrt(1 - h * h); pin.append(T("nr", [(x + k * cos(t), y + k * sin(t), z + (r + .003) * h) for t in (2 * pi * i / 20 for i in range(20))], .003, sides=4, closed=True, mat=M["Rope"]))

# --- a painted paddle over the side window
pin.append(moved([T("s", [(0, -.62, 0), (0, .34, 0)], .015, sides=10, curved=False, mat=M["WoodLoose"]), C("g", .022, .11, sides=12, loc=(0, -.62, 0), rot=(0, 0, 0), mat=M["WoodLoose"], bevel=.006), kit.prism("b", [(.0, -.03), (.06, .04), (.078, .2), (.07, .36), (.035, .42), (-.035, .42), (-.07, .36), (-.078, .2), (-.06, .04)], .014, loc=(-.007, .3, 0), rot=(0, 90, 0), mat=M["PaintGreen"], bevel=.004), kit.prism("bs", [(.0795, .23), (.0765, .29), (-.0765, .29), (-.0795, .23)], .0155, loc=(-.0078, .3, 0), rot=(0, 90, 0), mat=M["Cream"])], (2.425, 1.86, 2.69), (3, 0, 0)))
pin += [T("pk", [(2.46, y, z - .024), (2.425, y, z - .024), (2.402, y, z - .005)], .005, sides=6, curved=False, mat=M["Iron"]) for y, z in ((1.42, 2.667), (2.1, 2.7027))]

# --- a basket of wool by the bed
GX, GY = -1.24, 2.86; wv = [T("wv%d" % j, [(GX + (r + .006 * (-1) ** (i + j)) * cos(2 * pi * i / 26), GY + (r + .006 * (-1) ** (i + j)) * sin(2 * pi * i / 26), IZ + .016 + j * .0185) for i in range(26)], .0092, sides=5, curved=False, closed=True, mat=M["Dough" if j not in (4, 5) else "Leather"]) for j, r in ((j, .125 + .042 * sin(j / 9 * 1.5)) for j in range(10))]
pin += wv + [C("bb", .122, .014, sides=26, loc=(GX, GY, IZ + .014), mat=M["Dough"]), T("bh", [(GX + .166 * cos(t), GY, IZ + .18 + .17 * sin(t)) for t in (pi * i / 14 for i in range(15))], .009, sides=7, curved=False, mat=M["Dough"])]
for x, y, z, r, m in ((-.058, .035, .13, .066, "Curtain"), (.062, .04, .125, .062, "Wool"), (.0, -.066, .132, .06, "Linen"), (.0, .02, .205, .055, "BookBlue")):
    c = V((GX + x, GY + y, IZ + z)); pin.append(kit.sphere("yb", r, 20, 13, loc=tuple(c), mat=M[m]))
    for j in range(7): ax = V((Q.uniform(-1, 1), Q.uniform(-1, 1), Q.uniform(-1, 1))).normalized(); u = ax.orthogonal().normalized(); w_ = ax.cross(u); pin.append(T("yn", [tuple(c + (u * cos(t) + w_ * sin(t)) * (r + .001)) for t in (2 * pi * i / 16 for i in range(16))], .0028, sides=4, curved=False, closed=True, mat=M[m]))
for a, b in (((-.03, .03, .2), (-.12, .1, .36)), ((.03, .02, .21), (.075, .12, .37))): pin += [T("nd", [tuple(V((GX, GY, IZ)) + V(a)), tuple(V((GX, GY, IZ)) + V(b))], .0032, sides=6, curved=False, mat=M["Steel"]), kit.sphere("nk", .008, 10, 7, loc=tuple(V((GX, GY, IZ)) + V(b)), mat=M["PhoneRed"])]

# --- the game night itself: a candle, a tankard, a purse with coins spilling out, a potion
pin += candle(tx - .5, ty + .32, TZ, .085, .017) + [tankard(tx + .5, ty + .3, TZ, 130)]
pin += [kit.lathe("pu", [(.018, 0), (.034, .008), (.038, .026), (.026, .044), (.011, .051), (.02, .064), (.016, .064), (0, .052)], sides=20, loc=(tx - .5, ty + .13, TZ), mat=M["Leather"]), T("pc", [(tx - .5 + .0125 * cos(t), ty + .13 + .0125 * sin(t), TZ + .051) for t in (2 * pi * i / 12 for i in range(12))], .0024, sides=5, closed=True, mat=M["Rope"])]
coins = []
for i in range(11): a, r = Q.uniform(-2.6, -.4), Q.uniform(.052, .1); coins.append(C("cn%d" % i, .0095, .002, sides=16, loc=(tx - .5 + cos(a) * r, ty + .13 + sin(a) * r, TZ + .0012 + (i % 3) * .0021)))
pin.append(thin(coins, "#e8b84a", True))
pin += [kit.lathe("GlassPotion", [(.018, 0), (.026, .01), (.027, .026), (.01, .044), (.009, .06), (.012, .062)], sides=22, loc=(tx + .5, ty + .19, TZ), mat=M["GlassGreen"]), kit.lathe("pl", [(.016, .003), (.0235, .011), (.0245, .024), (.018, .032), (0, .032)], sides=22, loc=(tx + .5, ty + .19, TZ), mat=M["PhoneRed"]), C("pc", .0085, .014, sides=12, loc=(tx + .5, ty + .19, TZ + .066), mat=M["Dough"])]
