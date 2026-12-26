"""The game studio the hut turns out to have been drawn in. Run with Blender:
  python models/studio_art.py <temp>; blender -b -P models/studio.py -- <temp> [samples] [width]; python models/studio_pack.py <temp>
The visitor's seat never moves more than a few centimetres, so the room is rendered from it once, in layers that src/scene/studio.ts stands up
at their real distances: city, room, back desks, front desks. Only the desk in front of you is a model, with its light baked on.
Axes: x right, y away from you, z up, the seat's desk at the middle. Everything here is seen from EYE."""
import json, math, random, sys
from pathlib import Path
import bmesh, bpy
import numpy as np
from mathutils import Vector as V
A = sys.argv[sys.argv.index("--") + 1:]; OUT = Path(A[0]).resolve(); SPP = int(A[1]) if len(A) > 1 else 256; WIDE = int(A[2]) if len(A) > 2 else 3072
IMG = Path(__file__).resolve().parents[1] / "public/img"; R = random.Random(11)
EYE = V((0, -.9, 1.38)); X0, X1, Z0, Z1 = -1.04, 1.04, -.60, .48   # what the picture covers, as tangents from the eye
DT = .74   # desk tops

bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; LAYER = {}; now = "room"

# ------------------------------------------------------------ materials
def mat(name, c, rough=.6, metal=0, emit=0, nodes=None, coat=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; c = tuple((int(c[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)) + (1,)
    b.inputs["Base Color"].default_value = c; b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal; b.inputs["Coat Weight"].default_value = coat
    if emit: b.inputs["Emission Color"].default_value = c; b.inputs["Emission Strength"].default_value = emit
    if nodes: nodes(m.node_tree, b, c)
    return m
def link(t, a, ao, b, bi): t.links.new(a.outputs[ao], b.inputs[bi])
def grain(along=0, fine=1, light=1.25, dark=.62, planks=None):
    def f(t, b, c):
        N = t.nodes.new; co = N("ShaderNodeTexCoord"); mp = N("ShaderNodeMapping"); s = [9 * fine] * 3; s[along] = .55 * fine; mp.inputs["Scale"].default_value = s; link(t, co, "Object", mp, "Vector")
        n = N("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 3.2; n.inputs["Detail"].default_value = 9; n.inputs["Distortion"].default_value = .9; link(t, mp, "Vector", n, "Vector")
        r = N("ShaderNodeValToRGB"); r.color_ramp.elements[0].position, r.color_ramp.elements[1].position = .3, .72; r.color_ramp.elements[0].color = [x * dark for x in c[:3]] + [1]; r.color_ramp.elements[1].color = [min(1, x * light) for x in c[:3]] + [1]; link(t, n, "Fac", r, "Fac"); last = r, "Color"
        if planks:   # laid boards: long bricks, each its own shade
            k = N("ShaderNodeTexBrick"); k.inputs["Scale"].default_value = 1; k.inputs["Brick Width"].default_value = planks[0]; k.inputs["Row Height"].default_value = planks[1]; k.inputs["Mortar Size"].default_value = .0025; k.inputs["Color1"].default_value = (.78, .78, .78, 1); k.inputs["Color2"].default_value = (1.12, 1.1, 1.06, 1); k.inputs["Mortar"].default_value = (.25, .22, .2, 1)
            m2 = N("ShaderNodeMapping"); m2.inputs["Rotation"].default_value = (0, 0, math.pi / 2); link(t, co, "Object", m2, "Vector"); link(t, m2, "Vector", k, "Vector")
            x = N("ShaderNodeMix"); x.data_type, x.blend_type = "RGBA", "MULTIPLY"; x.inputs[0].default_value = 1; t.links.new(r.outputs["Color"], x.inputs[6]); t.links.new(k.outputs["Color"], x.inputs[7]); t.links.new(x.outputs[2], b.inputs["Base Color"])
        else: link(t, r, "Color", b, "Base Color")
        u = N("ShaderNodeBump"); u.inputs["Strength"].default_value = .12; u.inputs["Distance"].default_value = .002; link(t, n, "Fac", u, "Height"); link(t, u, "Normal", b, "Normal")
    return f
def cloth(t, b, c):
    N = t.nodes.new; n = N("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 260; u = N("ShaderNodeBump"); u.inputs["Strength"].default_value = .25; link(t, n, "Fac", u, "Height"); link(t, u, "Normal", b, "Normal"); b.inputs["Sheen Weight"].default_value = .35
def tiles(t, b, c):
    N = t.nodes.new; co = N("ShaderNodeTexCoord"); mp = N("ShaderNodeMapping"); mp.inputs["Rotation"].default_value = (math.pi / 2, 0, 0); link(t, co, "Object", mp, "Vector"); k = N("ShaderNodeTexBrick"); k.inputs["Scale"].default_value = 1; k.inputs["Brick Width"].default_value = .2; k.inputs["Row Height"].default_value = .075; k.inputs["Mortar Size"].default_value = .003; k.inputs["Color1"].default_value = c; k.inputs["Color2"].default_value = [x * .93 for x in c[:3]] + [1]; k.inputs["Mortar"].default_value = (.5, .48, .44, 1); link(t, mp, "Vector", k, "Vector"); link(t, k, "Color", b, "Base Color")
M = {"wall": mat("wall", "#ece7dc", .92), "warm": mat("warm", "#d9cdb8", .92), "floor": mat("floor", "#b08a5e", .42, nodes=grain(1, 1, 1.2, .7, (1.9, .17))), "oak": mat("oak", "#c49a68", .45, nodes=grain(0)), "oakv": mat("oakv", "#b98f5f", .5, nodes=grain(2)), "walnut": mat("walnut", "#a8794b", .5, nodes=grain(0, 1.5, 1.22, .66)),
     "black": mat("black", "#202225", .5), "dark": mat("dark", "#33373c", .55), "white": mat("white", "#eeeeea", .4), "grey": mat("grey", "#9a9fa3", .5), "steel": mat("steel", "#b9bdc0", .28, 1), "frame": mat("frame", "#2b2e31", .45, .3),
     "sage": mat("sage", "#8fa391", .5), "stone": mat("stone", "#ddd9d0", .25), "tile": mat("tile", "#e9ece6", .16, nodes=tiles), "teal": mat("teal", "#3f6f73", .9, nodes=cloth), "rust": mat("rust", "#b0603a", .9, nodes=cloth), "char": mat("char", "#4a4e54", .9, nodes=cloth),
     "leaf": mat("leaf", "#3f6b3a", .45), "leaf2": mat("leaf2", "#5d8748", .5), "soil": mat("soil", "#3a2c20", 1), "clay": mat("clay", "#b9623d", .8), "pot": mat("pot", "#e4dccb", .35), "blue": mat("blue", "#2c5f9e", .4), "red": mat("red", "#b2352b", .4), "yellow": mat("yellow", "#e2b33c", .5), "coffee": mat("coffee", "#2a160c", .12), "paper": mat("paper", "#f3ecdc", .9), "lamp": mat("lamp", "#fff1d8", .5, emit=2.2), "led": mat("led", "#7fe0a0", .5, emit=3)}
def picture(name, path, glow=0, rough=.35):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes["Principled BSDF"]; i = t.nodes.new("ShaderNodeTexImage"); i.image = bpy.data.images.load(str(path)); i.extension = "CLIP" if not glow else "EXTEND"; link(t, i, "Color", b, "Base Color"); b.inputs["Roughness"].default_value = rough
    if glow: link(t, i, "Color", b, "Emission Color"); b.inputs["Emission Strength"].default_value = glow; b.inputs["Base Color"].default_value = (0, 0, 0, 1)
    return m

# ------------------------------------------------------------ shapes
def add(o, m=None):
    sc.collection.objects.link(o); LAYER[o.name] = now
    if m: o.data.materials.append(M[m] if isinstance(m, str) else m)
    return o
def bev(o, w, n=3): b = o.modifiers.new("b", "BEVEL"); b.width, b.segments, b.limit_method = w, n, "ANGLE"; b.harden_normals = False; [setattr(p, "use_smooth", True) for p in o.data.polygons]; o.modifiers.new("w", "WEIGHTED_NORMAL"); return o
def box(size, loc, m, rot=(0, 0, 0), b=.004):
    s = V(size) / 2; bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); [setattr(v, "co", V((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))) for v in bm.verts]; me = bpy.data.meshes.new("box"); bm.to_mesh(me); o = add(bpy.data.objects.new("box", me), m); o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]; return bev(o, min(b, min(size) * .45)) if b else o
def lathe(prof, loc, m, n=40, rot=(0, 0, 0)):
    bm = bmesh.new(); rings = [[bm.verts.new((r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z)) for i in range(n)] if r > 1e-5 else [bm.verts.new((0, 0, z))] for r, z in prof]
    for a, c in zip(rings, rings[1:]):
        for i in range(n):
            q = [a[i % len(a)], a[(i + 1) % len(a)], c[(i + 1) % len(c)], c[i % len(c)]]; q = list(dict.fromkeys(q)); len(q) > 2 and bm.faces.new(q)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = bpy.data.meshes.new("lathe"); bm.to_mesh(me); [setattr(p, "use_smooth", True) for p in me.polygons]; o = add(bpy.data.objects.new("lathe", me), m); o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]; e = o.modifiers.new("e", "EDGE_SPLIT"); e.split_angle = math.radians(38); return o
def cyl(r, h, loc, m, rot=(0, 0, 0), n=32): return lathe([(0, -h / 2), (r, -h / 2), (r, h / 2), (0, h / 2)], loc, m, n, rot)
def tube(pts, r, m, cyc=False):
    cu = bpy.data.curves.new("tube", "CURVE"); cu.dimensions = "3D"; cu.bevel_depth, cu.bevel_resolution, cu.resolution_u = r, 4, 10; s = cu.splines.new("BEZIER"); s.bezier_points.add(len(pts) - 1); s.use_cyclic_u = cyc
    for p, q in zip(s.bezier_points, pts): p.co = q; p.handle_left_type = p.handle_right_type = "AUTO"
    return add(bpy.data.objects.new("tube", cu), m)
def quad(p, m):   # four corners, bottom left first
    me = bpy.data.meshes.new("quad"); me.from_pydata([V(q) for q in p], [], [(0, 1, 2, 3)]); u = me.uv_layers.new(); [setattr(u.data[i], "uv", c) for i, c in enumerate(((0, 0), (1, 0), (1, 1), (0, 1)))]; return add(bpy.data.objects.new("quad", me), m)
def leafy(x, y, z, n, L, W, m="leaf", up=.6, seed=1, droop=.7):
    Q = random.Random(seed); bm = bmesh.new()
    for i in range(n):
        a, l = i * 2.4 + Q.uniform(-.3, .3), L * Q.uniform(.7, 1.1); e = up * Q.uniform(.7, 1.3); d = V((math.cos(a), math.sin(a), 0)); s = V((-d.y, d.x, 0)); prev = None
        for k in range(8):
            t = k / 7; c = V((x, y, z)) + d * (l * t * math.cos(e * (1 - t * droop))) + V((0, 0, l * (math.sin(e) * t * 1.5 - droop * t * t))); w = W * math.sin(math.pi * min(1, t * .93 + .07)) ** .8; r = [bm.verts.new(c + s * w * j + V((0, 0, abs(j) * w * .35))) for j in (-1, 0, 1)]
            if prev: [bm.faces.new((prev[j], prev[j + 1], r[j + 1], r[j])) for j in (0, 1)]
            prev = r
    me = bpy.data.meshes.new("leaf"); bm.to_mesh(me); [setattr(p, "use_smooth", True) for p in me.polygons]; add(bpy.data.objects.new("leaf", me), m)
def mug(x, y, z, m, a=0): lathe([(0, 0), (.036, 0), (.04, .006), (.041, .092), (.0375, .092), (.0365, .01), (0, .01)], (x, y, z), m); d = V((math.cos(a), math.sin(a), 0)); tube([V((x, y, z)) + d * .038 + V((0, 0, .074)), V((x, y, z)) + d * .066 + V((0, 0, .066)), V((x, y, z)) + d * .066 + V((0, 0, .034)), V((x, y, z)) + d * .038 + V((0, 0, .024))], .0055, m); cyl(.0368, .002, (x, y, z + .078), "coffee")

# ------------------------------------------------------------ the room: x -3.9 to 3.9, back wall at y 7.2, ceiling at 3
WX, WY, WH = 3.9, 7.2, 3.0; L, RT, B, T = -3.3, 1.45, .92, 2.66   # the window
box((8.2, 10.4, .1), (0, 2.4, -.05), "floor", b=0); box((8.2, 10.4, .1), (0, 2.4, WH + .05), "wall", b=0)
box((.1, 10.4, WH), (-WX - .05, 2.4, WH / 2), "wall", b=0); box((.1, 10.4, WH), (WX + .05, 2.4, WH / 2), "wall", b=0)
for a, b_, c, d in ((-WX, L, 0, WH), (RT, WX, 0, WH), (L, RT, 0, B), (L, RT, T, WH)): box((b_ - a, .22, d - c), ((a + b_) / 2, WY + .11, (c + d) / 2), "wall", b=0)
box((RT - L + .1, .3, .035), ((L + RT) / 2, WY + .02, B - .005), "oak")
for i in range(6): box((.045, .06, T - B), (L + (RT - L) * i / 5, WY + .06, (B + T) / 2), "frame", b=.003)
for z in (B + .02, 2.12, T - .02): box((RT - L, .06, .045), ((L + RT) / 2, WY + .06, z), "frame", b=.003)
for x in (-WX + .012, WX - .012): box((.024, 9, .1), (x, 2.7, .05), "white")
box((5.4, .024, .1), (-1.2, WY - .012, .05), "white")
# a low shelf under the window, with books and boxes, and plants on the sill
box((4.3, .34, .03), (-1.0, 6.98, .74), "oak"); box((4.3, .34, .03), (-1.0, 6.98, .1), "oak"); box((4.3, .34, .025), (-1.0, 6.98, .42), "oak"); [box((.03, .34, .66), (-3.13 + i * 1.065, 6.98, .42), "oak") for i in range(5)]
for i in range(4):
    for z in (.115, .435):
        x = -3.1 + i * 1.065; end = x + R.uniform(.55, .95)
        while x < end: w = R.uniform(.022, .05); h = R.uniform(.19, .27); box((w, .2, h), (x + w / 2, 6.92, z + h / 2), R.choice(("teal", "rust", "blue", "paper", "sage", "char", "yellow", "warm")), b=.002); x += w + .002
for x, s, k in ((-2.95, 3, 1), (-.1, 8, .8), (1.0, 5, 1.05)): lathe([(0, 0), (.075 * k, 0), (.1 * k, .15 * k), (.092 * k, .15 * k), (.085 * k, .13 * k), (0, .13 * k)], (x, 6.93, .757), "pot" if s != 8 else "clay"); leafy(x, 6.93, .757 + .13 * k, 15, .34 * k, .035 * k, "leaf" if s != 8 else "leaf2", .95, s)
# whiteboards on the left wall
for y0, y1, name in ((2.75, 4.45, "board_a"), (4.75, 6.45, "board_b")):
    bm = picture(name, OUT / f"{name}.png", rough=.42); xx = -WX + .028; box((.024, y1 - y0 + .05, 1.274), (-WX + .012, (y0 + y1) / 2, 1.62), "grey", b=.004); quad([(xx, y0, 1.008), (xx, y1, 1.008), (xx, y1, 2.232), (xx, y0, 2.232)], bm); box((.075, y1 - y0 - .3, .014), (-WX + .05, (y0 + y1) / 2, .975), "grey")
    for i, c in enumerate(("blue", "red", "black")): cyl(.008, .13, (-WX + .055, (y0 + y1) / 2 - .3 + i * .2, .991), c, (90, 0, 0))
box((.05, .13, .045), (-WX + .055, 4.05, 1.005), "dark")
# pendant lamps over the two rows of desks
for y in (2.6, 4.75):
    box((2.7, .07, .05), (-.35, y, 2.42), "black"); box((2.64, .05, .006), (-.35, y, 2.394), "lamp", b=0); [cyl(.003, .56, (x, y, 2.72), "black") for x in (-1.45, .75)]
# a print of the hut between the window and the kitchen, and a clock
fr = picture("print", IMG / "wandering.jpg", rough=.5); box((.62, .025, .42), (WX - .02, 3.45, 1.7), "black", (0, 0, 90)); quad([(WX - .036, 3.73, 1.517), (WX - .036, 3.17, 1.517), (WX - .036, 3.17, 1.883), (WX - .036, 3.73, 1.883)], fr)

# the kitchen: an L in the back right corner, the fridge at its near end by the window
KH = .9; BX = 2.38   # counter height; where the back counter starts, after the fridge
box((WX - BX, .6, KH - .14), ((BX + WX) / 2, WY - .3, (KH - .14) / 2 + .1), "sage"); box((WX - BX, .52, .1), ((BX + WX) / 2, WY - .28, .05), "dark"); box((.6, 2.3, KH - .14), (WX - .3, 5.45, (KH - .14) / 2 + .1), "sage"); box((.52, 2.3, .1), (WX - .27, 5.45, .05), "dark")
box((WX - BX + .02, .64, .035), ((BX + WX) / 2, WY - .32, KH - .02), "stone"); box((.64, 2.36, .035), (WX - .32, 5.44, KH - .02), "stone")
for i in range(2): x = BX + .25 + i * .47; box((.455, .02, KH - .2), (x, WY - .605, .47), "sage", b=.006); tube([(x - .05, WY - .615, .8), (x - .05, WY - .64, .8), (x + .05, WY - .64, .8), (x + .05, WY - .615, .8)], .005, "steel")
for i in range(4): y = 4.6 + i * .53; box((.02, .515, KH - .2), (WX - .605, y, .47), "sage", b=.006); tube([(WX - .615, y - .06, .8), (WX - .64, y - .06, .8), (WX - .64, y + .06, .8), (WX - .615, y + .06, .8)], .005, "steel")
box((WX - BX, .012, .62), ((BX + WX) / 2, WY - .006, KH + .31), "tile", b=0); q = box((2.36, .012, .62), (WX - .006, 5.44, KH + .31), "tile", (0, 0, 90), b=0)
box((.38, .52, .012), (WX - .32, 5.6, KH + .001), "steel"); box((.32, .46, .01), (WX - .32, 5.6, KH + .004), "dark"); tube([(WX - .1, 5.6, KH), (WX - .1, 5.6, KH + .26), (WX - .16, 5.6, KH + .34), (WX - .24, 5.6, KH + .31), (WX - .25, 5.6, KH + .25)], .012, "steel"); box((.05, .012, .012), (WX - .1, 5.65, KH + .07), "steel")
for z in (1.62, 1.95): box((.24, 2.0, .03), (WX - .12, 5.45, z), "oak")
for i, c in enumerate(("teal", "pot", "rust", "pot", "blue", "yellow")): y = 4.6 + i * .15; lathe([(0, 0), (.036, 0), (.04, .006), (.041, .092), (.0375, .092), (0, .02)], (WX - .13, y, 1.636), c); tube([(WX - .14, y - .038, 1.71), (WX - .15, y - .062, 1.69), (WX - .14, y - .038, 1.66)], .005, c)
for i in range(6): lathe([(0, 0), (.05, 0), (.12, .014), (.12, .018), (0, .006)], (WX - .13, 5.68, 1.637 + i * .012), "pot")
for i, (c, h) in enumerate((("clay", .17), ("sage", .14), ("pot", .2))): cyl(.05, h, (WX - .13, 5.95 + i * .13, 1.636 + h / 2), c); cyl(.052, .015, (WX - .13, 5.95 + i * .13, 1.64 + h), "oakv")
for i in range(8): h = R.uniform(.16, .24); box((.16, .03, h), (WX - .12, 4.6 + i * .034, 1.966 + h / 2), R.choice(("rust", "paper", "teal", "yellow", "red")), b=.002)
lathe([(0, 0), (.07, 0), (.085, .13), (.079, .13), (.07, .115), (0, .115)], (WX - .13, 5.25, 1.966), "clay"); leafy(WX - .15, 5.25, 2.07, 18, .3, .03, "leaf2", .4, 21, 1.1)
box((.3, .26, .34), (WX - .28, 5.02, KH + .17), "black", b=.02); box((.02, .18, .11), (WX - .435, 5.02, KH + .27), "steel"); box((.16, .2, .02), (WX - .47, 5.02, KH + .03), "steel"); cyl(.02, .05, (WX - .47, 5.02, KH + .19), "steel"); mug(WX - .47, 5.02, KH + .04, "pot", 3.4); cyl(.005, .01, (WX - .448, 4.95, KH + .3), "led", (0, 90, 0))
KX, KY = WX - .33, 4.55
lathe([(0, 0), (.085, 0), (.088, .02), (.076, .19), (.05, .215), (.02, .22), (.018, .24), (0, .242)], (KX, KY, KH), "steel"); tube([(KX - .08, KY, KH + .05), (KX - .14, KY, KH + .06), (KX - .14, KY, KH + .18), (KX - .06, KY, KH + .2)], .011, "black"); lathe([(.012, 0), (.02, .05), (.008, .06), (0, .06)], (KX + .095, KY, KH + .15), "steel", rot=(0, 50, 0))
lathe([(0, 0), (.06, 0), (.13, .055), (.135, .075), (.128, .075), (.055, .012), (0, .012)], (2.95, WY - .3, KH), "oakv"); [lathe([(0, -.036), (.02, -.034), (.038, 0), (.03, .03), (0, .028)], (2.95 + a, WY - .3 + b_, KH + .06 + c), m) for a, b_, c, m in ((-.04, .03, 0, "red"), (.045, .01, 0, "yellow"), (0, -.045, 0, "leaf2"), (0, .01, .05, "red"))]
FX = 2.02; FY = WY - .36
box((.68, .7, 1.86), (FX, FY, .95), "white", b=.02); box((.7, .012, .006), (FX, FY - .347, 1.27), "dark"); [box((.02, .025, h), (FX + .27, FY - .375, z), "steel") for z, h in ((1.45, .26), (1.0, .36))]
for i, (x, z, c) in enumerate(((-.12, 1.6, "yellow"), (.02, 1.5, "paper"), (-.02, 1.68, "teal"), (-.2, 1.46, "red"))): box((.075, .004, .085 if i % 2 else .06), (FX + x, FY - .352, z), c, (0, R.uniform(-8, 8), 0), .001)
box((.34, .3, .24), (FX - .05, FY, 2.0), "warm", b=.01)

# ------------------------------------------------------------ desks: a monitor or two, keyboard, chair and something of its owner's
def monitor(x, y, z, w, img, a=0):
    h = w * 9 / 16; r = math.radians(a); f = lambda px, py, pz: (x + px * math.cos(r) - py * math.sin(r), y + px * math.sin(r) + py * math.cos(r), z + pz); zc = .15 + h / 2
    box((w + .02, .022, h + .024), f(0, 0, zc), "black", (0, 0, a), .006); quad([f(-w / 2, -.0125, zc - h / 2 + .003), f(w / 2, -.0125, zc - h / 2 + .003), f(w / 2, -.0125, zc + h / 2 + .003), f(-w / 2, -.0125, zc + h / 2 + .003)], img); box((.05, .03, .3), f(0, .035, .17), "dark", (0, 0, a)); box((.26, .19, .014), f(0, .03, .007), "dark", (0, 0, a), .006)
def chair(x, y, a, c):
    r = math.radians(a); f = lambda px, py, pz: (x + px * math.cos(r) - py * math.sin(r), y + px * math.sin(r) + py * math.cos(r), pz)
    box((.5, .49, .085), f(0, 0, .49), c, (0, 0, a), .035); o = box((.46, .075, .56), f(0, -.25, .86), c, (8, 0, a), .035); box((.06, .03, .36), f(0, -.285, .6), "black", (8, 0, a)); cyl(.03, .3, f(0, 0, .3), "steel")
    for i in range(5): t = i * 2 * math.pi / 5 + .3; box((.3, .04, .03), f(.15 * math.cos(t), .15 * math.sin(t), .11), "black", (0, 0, a + math.degrees(t))); cyl(.03, .04, f(.29 * math.cos(t), .29 * math.sin(t), .032), "black", (90, 0, a + math.degrees(t)))
    for s in (-1, 1): box((.05, .25, .025), f(s * .28, -.02, .7), "black", (0, 0, a), .01); box((.03, .04, .2), f(s * .28, -.02, .6), "black", (0, 0, a))
def desk(x, y, pics, w=.6):
    box((1.6, .76, .035), (x, y, DT - .0175), "oak", b=.004); [box((.045, .045, DT - .035), (x + sx * .74, y + sy * .32, (DT - .035) / 2), "black") for sx in (-1, 1) for sy in (-1, 1)]; box((1.44, .02, .3), (x, y + .3, .52), "warm")
    n = len(pics); [monitor(x + (i - (n - 1) / 2) * (w + .05), y + .14, DT, w, p, (n - 1) * (10 if i == 0 else -10)) for i, p in enumerate(pics)]
    box((.44, .14, .018), (x, y - .2, DT + .009), "white" if n > 1 else "dark", b=.005)
    for r in range(5): [box((.024, .02, .006), (x - .197 + k * .0281, y - .15 - r * .0262, DT + .02), "grey" if n > 1 else "black", b=.002) for k in range(15)]
    lathe([(0, 0), (.03, 0), (.031, .015), (.02, .028), (0, .032)], (x + .31, y - .2, DT), "white" if n > 1 else "dark").scale = (1, 1.7, 1)
S = lambda n, g=1.15: picture("s_" + n, IMG / n, g)
now = "far"
desk(-1.4, 4.75, [S("nova.webp"), S("hub.webp")]); desk(.75, 4.75, [S("pokemon.webp"), S("dnd5e.webp")]); chair(-1.55, 4.05, 14, "teal"); chair(.95, 4.0, -22, "char")
mug(-.72, 4.55, DT, "yellow", 1); lathe([(0, 0), (.045, 0), (.055, .09), (.049, .09), (0, .08)], (1.42, 4.95, DT), "clay"); leafy(1.42, 4.95, DT + .08, 12, .17, .02, "leaf2", 1, 31); [box((.2, .15, .02), (-2.05, 4.65, DT + .01 + i * .021), c, (0, 0, R.uniform(-8, 8)), .003) for i, c in enumerate(("teal", "paper", "rust"))]
now = "near"
desk(-1.5, 2.6, [S("portfolio.webp")], .72); desk(.85, 2.6, [S("quire.webp")], .72); chair(-2.0, 1.95, 28, "rust"); chair(1.98, 1.98, -58, "teal")
box((.33, .22, .008), (-.93, 2.42, DT + .004), "black", (0, 0, 12)); quad([(-1.075, 2.32, DT + .0086), (-.785, 2.382, DT + .0086), (-.822, 2.56, DT + .0086), (-1.112, 2.498, DT + .0086)], S("xr.webp", .8))
mug(-1.02, 2.72, DT, "pot", 2.6); lathe([(0, 0), (.035, 0), (.037, .1), (.033, .1), (0, .01)], (1.5, 2.72, DT), "teal"); [cyl(.0035, .17, (1.5 + .02 * math.cos(i * 1.7), 2.72 + .02 * math.sin(i * 1.7), DT + .1), c, (10 * math.sin(i), 9 * math.cos(i * 2), 0), 8) for i, c in enumerate(("yellow", "red", "blue", "black", "oakv"))]
lathe([(0, 0), (.05, 0), (.062, .1), (.055, .1), (.05, .085), (0, .085)], (.22, 2.8, DT), "pot"); leafy(.22, 2.8, DT + .085, 16, .2, .018, "leaf", 1.1, 44); [box((.21, .297, .0012), (-2.1 + i * .015, 2.5 + i * .02, DT + .001 + i * .0013), "paper", (0, 0, -8 + i * 6), 0) for i in range(4)]

# ------------------------------------------------------------ your own desk (baked) and a stand-in for the workbook, so it leaves its shadow
now = "fore"
top = box((2.1, .98, .04), (0, .02, DT - .02), "walnut", b=.006); top.name = "DeskTop"; LAYER["DeskTop"] = "fore"
mug(.52, .22, DT, "teal", -.5); lathe([(0, 0), (.04, 0), (.042, .11), (.038, .11), (.037, .01), (0, .01)], (-.55, .28, DT), "clay")
[cyl(.0037, .18, (-.55 + .022 * math.cos(i * 1.26), .28 + .022 * math.sin(i * 1.26), DT + .098), c, (9 * math.sin(i * 1.26), -9 * math.cos(i * 1.26), 0), 6) for i, c in enumerate(("yellow", "red", "blue", "oakv", "black"))]
box((.3, .032, .0025), (.03, .335, DT + .00125), "oakv", (0, 0, 4), .0005); [box((.076, .076, .0004 + .0012 * i), (.47, -.07, DT + .002 + .003 * i), "yellow", (0, 0, -9 + i * 5), 0) for i in range(3)]; cyl(.0037, .175, (.4, -.02, DT + .0037), "red", (90, 0, 24), 6)
now = "book"; box((.52, .335, .016), (0, 0, DT + .008), "blue", b=.004); box((.488, .31, .012), (0, 0, DT + .022), "paper", b=.004)

# ------------------------------------------------------------ the city: two depths, hazier the further off
def haze(name, c, amount):
    def f(t, b, col):
        N = t.nodes.new; co = N("ShaderNodeTexCoord"); k = N("ShaderNodeTexBrick"); k.offset = 0; k.inputs["Scale"].default_value = 1; k.inputs["Brick Width"].default_value = 1.7; k.inputs["Row Height"].default_value = 3.2; k.inputs["Mortar Size"].default_value = .42; k.inputs["Color1"].default_value = (.26, .36, .45, 1); k.inputs["Color2"].default_value = (.5, .6, .66, 1); k.inputs["Mortar"].default_value = col
        m = N("ShaderNodeMapping"); m.inputs["Rotation"].default_value = (math.pi / 2, 0, 0); link(t, co, "Object", m, "Vector"); link(t, m, "Vector", k, "Vector"); link(t, k, "Color", b, "Base Color")
        e = N("ShaderNodeEmission"); e.inputs["Color"].default_value = (.62, .74, .86, 1); e.inputs["Strength"].default_value = 1.05; x = N("ShaderNodeMixShader"); x.inputs[0].default_value = amount; o = t.nodes["Material Output"]; t.links.new(b.outputs[0], x.inputs[1]); t.links.new(e.outputs[0], x.inputs[2]); t.links.new(x.outputs[0], o.inputs["Surface"])
    return mat(name, c, .7, nodes=f)
H = [haze(f"h{i}", c, a) for i, (c, a) in enumerate((("#c9b49c", .1), ("#a9785c", .08), ("#d8d2c4", .12), ("#8f9aa0", .1)))]; F_ = [haze(f"f{i}", c, a) for i, (c, a) in enumerate((("#c9a98a", .42), ("#8d9cab", .5), ("#d2bfa4", .46)))]
G = -24   # the street, eight floors down
now = "city"; x = -190
while x < 170:
    w = R.uniform(14, 28); h = R.uniform(26, 60) + (34 if R.random() < .24 else 0); y = R.uniform(150, 215); box((w, 18, h), (x + w / 2, y, G + h / 2), R.choice(F_), b=0); R.random() < .4 and box((w * .5, 10, h * .12), (x + w / 2, y, G + h * 1.06), R.choice(F_), b=0); R.random() < .25 and cyl(.5, 16, (x + w / 2, y, G + h + 8), F_[1]); x += w + R.uniform(-2, 5)
now = "street"; x = -74
while x < 50:
    w = R.uniform(10, 17); h = R.uniform(19, 31) + (11 if R.random() < .22 else 0); y = R.uniform(56, 70); m = R.choice(H); box((w, 12, h), (x + w / 2, y, G + h / 2), m, b=0); box((w + .5, 12.5, .7), (x + w / 2, y, G + h + .3), m, b=0)
    for _ in range(R.randrange(1, 4)): s = R.uniform(1.2, 2.6); box((s, s, s), (x + R.uniform(2, w - 2), y - R.uniform(1, 4), G + h + s / 2), R.choice((H[3], "grey")), b=0)
    if R.random() < .35: tx = x + w * .4; cyl(1.5, 2.6, (tx, y - 1, G + h + 3.4), "oakv"); lathe([(1.6, 0), (0, 1.1)], (tx, y - 1, G + h + 4.7), "dark"); [cyl(.09, 2.2, (tx + a, y - 1 + b_, G + h + 1.2), "dark") for a in (-1, 1) for b_ in (-1, 1)]
    x += w + R.uniform(0, 1.2)

# ------------------------------------------------------------ light, camera, pictures
w = sc.world = bpy.data.worlds.new("w"); w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.70, .80, .94, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .85
def lamp(kind, e, c, loc, rot, **k): l = bpy.data.lights.new("l", kind); l.energy, l.color = e, c; [setattr(l, a, v) for a, v in k.items()]; o = bpy.data.objects.new("l", l); sc.collection.objects.link(o); o.location = loc; o.rotation_euler = [math.radians(a) for a in rot]; o.visible_camera = False; return o
sun = lamp("SUN", 5.6, (1, .83, .6), (0, 0, 9), (0, 0, 0), angle=math.radians(1.1)); sun.rotation_euler = V((.42, -1, -.40)).to_track_quat("-Z", "Y").to_euler()
lamp("AREA", 230, (.86, .93, 1), ((L + RT) / 2, WY + .35, (B + T) / 2), (-90, 0, 0), shape="RECTANGLE", size=4.7, size_y=1.75)
lamp("AREA", 34, (1, .95, .88), (0, -2.3, 2.3), (62, 0, 0), shape="RECTANGLE", size=5, size_y=2)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam; cam.location = EYE; cam.rotation_euler = (math.pi / 2, 0, 0); c = cam.data; c.clip_end = 900; c.sensor_fit = "HORIZONTAL"; c.lens = c.sensor_width / (X1 - X0); c.shift_y = (Z0 + Z1) / 2 / (X1 - X0)
sc.render.engine = "CYCLES"; p = bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type = "OPTIX"; p.get_devices(); [setattr(d, "use", d.type == "OPTIX") for d in p.devices]
cy = sc.cycles; cy.device = "GPU"; cy.samples = SPP; cy.use_denoising = True; cy.denoiser = "OPTIX"; cy.max_bounces = 10; cy.diffuse_bounces = 7; cy.sample_clamp_indirect = 6
sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"; sc.view_settings.exposure = .55
sc.render.resolution_x = WIDE; sc.render.resolution_y = round(WIDE * (Z1 - Z0) / (X1 - X0)); sc.render.film_transparent = True; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"
def shoot(name, layers, hide=()):
    for o in sc.objects:
        k = LAYER.get(o.name)
        if k: o.visible_camera = k in layers; o.hide_render = k in hide
    sc.render.filepath = str(OUT / f"{name}.png"); bpy.ops.render.render(write_still=True)
CITY = ("city", "street"); only = A[3].split(",") if len(A) > 3 else None; want = lambda n: not only or n in only
if want("all"): shoot("all", ("room", "far", "near", "fore", "book") + CITY)
if want("room"): shoot("room", ("room",), CITY)
if want("far"): shoot("far", ("far",), CITY)
if want("near"): shoot("near", ("near",), CITY)
# ------------------------------------------------------------ the desk in front of you: joined, unwrapped, its light baked
if want("desk"):
    for o in sc.objects:
        k = LAYER.get(o.name)
        if k: o.hide_render = k in CITY; o.visible_camera = True   # rays from the desk still see the room
    bpy.ops.object.select_all(action="DESELECT"); fore = [o for o in sc.objects if LAYER.get(o.name) == "fore"]; [o.select_set(True) for o in fore]; bpy.context.view_layer.objects.active = bpy.data.objects["DeskTop"]; bpy.ops.object.convert(target="MESH"); fore = list(bpy.context.selected_objects)
    for o in fore:
        while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
        o.data.uv_layers.new(name="Bake")
    # the top gets the upper part of the picture to itself; everything else shares the strip underneath
    d = bpy.data.objects["DeskTop"]; N = 2048; SHARE = .47; u = d.data.uv_layers["Bake"]
    for f in d.data.polygons:
        for li in f.loop_indices:
            q = d.data.vertices[d.data.loops[li].vertex_index].co; u.data[li].uv = ((q.x + 1.05) / 2.1 * .996 + .002, 1 - SHARE + .002 + (q.y + .49) / .98 * (SHARE - .004)) if f.normal.z > .5 else ((q.x + 1.05) / 2.1 * .996 + .002, 1 - SHARE - .012 + (q.z + .02) / .04 * .008)
    rest = [o for o in fore if o != d]; bpy.ops.object.select_all(action="DESELECT"); [o.select_set(True) for o in rest]; bpy.context.view_layer.objects.active = rest[0]; bpy.ops.object.join(); j = bpy.context.view_layer.objects.active; bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.smart_project(angle_limit=1.1, island_margin=.004); bpy.ops.object.mode_set(mode="OBJECT")
    u = j.data.uv_layers["Bake"].data; us = np.array([q.uv[:] for q in u]); us = (us - us.min(0)) / (us.max(0) - us.min(0))
    for q, (a, b_) in zip(u, us): q.uv = (a * .99 + .005, b_ * (1 - SHARE - .03) + .005)
    im = bpy.data.images.new("bake", N, N, float_buffer=True)
    for o in (d, j):
        for s in o.material_slots: t = s.material.node_tree; n = t.nodes.new("ShaderNodeTexImage"); n.image = im; t.nodes.active = n
    bpy.ops.object.select_all(action="DESELECT"); [o.select_set(True) for o in (d, j)]; bpy.context.view_layer.objects.active = d; cy.samples = SPP * 2
    b = sc.render.bake; b.use_pass_glossy = False; b.margin = 6; bpy.ops.object.bake(type="COMBINED"); sc.render.image_settings.color_mode = "RGB"; im.save_render(str(OUT / "desk.png"), scene=sc); sc.render.image_settings.color_mode = "RGBA"
    P, U = [], []
    for o in (d, j):
        me = o.data; me.calc_loop_triangles(); uv = me.uv_layers["Bake"].data; mw = o.matrix_world
        for t in me.loop_triangles:
            for li, vi in zip(t.loops, t.vertices): q = mw @ me.vertices[vi].co; P.append((q.x, q.z, -q.y)); U.append(uv[li].uv[:])
    np.savez(OUT / "desk.npz", p=np.array(P, "float32"), u=np.array(U, "float32")); print("DESK triangles", len(P) // 3)
if want("city"):
    IN = ("room", "far", "near", "fore", "book"); [setattr(o, "hide_render", True) for o in sc.objects if o.type == "LIGHT" and o.data.type == "AREA"]
    w.node_tree.nodes["Background"].inputs[1].default_value = 1.15; sun.rotation_euler = V((.75, .45, -.5)).to_track_quat("-Z", "Y").to_euler(); sun.data.energy = 3; sc.view_settings.exposure = .1; sun.data.color = (1, .8, .6)   # from the side here, so the buildings have a lit face
    sc.render.resolution_x = 4096; sc.render.resolution_y = round(4096 * (Z1 - Z0) / (X1 - X0)); shoot("city", ("city",), IN + ("street",)); shoot("street", ("street",), IN + ("city",)); [setattr(o, "hide_render", False) for o in sc.objects if o.type == "LIGHT"]
(OUT / "view.json").write_text(json.dumps({"eye": [EYE.x, EYE.z, -EYE.y], "rect": [X0, X1, Z0, Z1], "desk": DT}))
print("STUDIO DONE")
