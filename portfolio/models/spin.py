"""Turntables of a set of models, for the card in src/Media.tsx: 36 pictures of each, 10 degrees apart. Only the pictures are published, never the models.
  blender -b -P models/spin.py -- <path of the FBX files, with {} where the name goes> <temp folder> <name> <name> ...
  python models/spin.py <temp folder> <name>=<id> ...        lays each set out 6 by 6 as public/spin/<id>.webp"""
import sys, math, os
if "--" not in sys.argv:
    from PIL import Image
    for a in sys.argv[2:]:
        n, k = a.split("="); sheet = Image.new("RGB", (480 * 6, 360 * 6), "#ebe4d2")
        for i in range(36): f = Image.open(f"{sys.argv[1]}/{n}/{i:02d}.png").convert("RGBA").resize((480, 360), Image.LANCZOS); sheet.paste(f, (i % 6 * 480, i // 6 * 360), f)
        sheet.save(os.path.join(os.path.dirname(__file__), "../public/spin", k + ".webp"), quality=82, method=6)
    sys.exit()
import bpy
from mathutils import Vector
B, out, *names = sys.argv[sys.argv.index("--") + 1:]
N = 36
for n in names:
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene
    bpy.ops.import_scene.fbx(filepath=B.replace("{}", n)); obs = [o for o in s.objects if o.type == "MESH"]
    for o in list(s.objects):
        if o.type not in ("MESH", "EMPTY", "ARMATURE"): bpy.data.objects.remove(o)
    bpy.context.view_layer.update(); P = [o.matrix_world @ v.co for o in obs for v in o.data.vertices]
    lo, hi = Vector([min(p[i] for p in P) for i in range(3)]), Vector([max(p[i] for p in P) for i in range(3)]); c = (lo + hi) / 2
    piv = bpy.data.objects.new("piv", None); s.collection.objects.link(piv); piv.location = (c.x, c.y, lo.z); bpy.context.view_layer.update()
    for o in s.objects:
        if o.parent is None and o != piv: m = o.matrix_world.copy(); o.parent = piv; o.matrix_parent_inverse = piv.matrix_world.inverted(); o.matrix_world = m
    R = max(math.hypot(p.x - c.x, p.y - c.y) for p in P); H = hi.z - lo.z; k = 1 / max(R, H * .62); piv.scale = (k, k, k); piv.location = (0, 0, 0); H *= k; R *= k
    print("MODEL", n, len(obs), sum(len(o.data.polygons) for o in obs), [m.name for m in bpy.data.materials][:8], "size", [round(x, 2) for x in (hi - lo)], flush=True)
    bpy.ops.mesh.primitive_plane_add(size=40); fl = bpy.context.object; fl.is_shadow_catcher = True
    w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.86, .92, 1, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .75
    def area(loc, size, e, col):
        l = bpy.data.lights.new("a", "AREA"); l.size, l.energy, l.color = size, e, col; o = bpy.data.objects.new("a", l); s.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector((0, 0, H / 2)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    area((-3, -3.2, 4), 2.2, 210, (1, .95, .88)); area((3.6, -1.4, 2.4), 2.5, 70, (.85, .93, 1)); area((1.5, 3.6, 3), 1.6, 120, (1, 1, 1))
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); s.collection.objects.link(cam); s.camera = cam; cam.data.angle = math.radians(26); el = math.radians(17); t = Vector((0, 0, H * .47)); half = max(H / 2 * 1.16, R * .75 * 1.08) * (1.28 if n == "Stand" else 1); d = half / math.tan(math.radians(26) * .75 / 2) + R * .55
    cam.location = t + Vector((0, -d * math.cos(el), d * math.sin(el))); cam.rotation_euler = (t - cam.location).to_track_quat("-Z", "Y").to_euler()
    s.render.engine = "CYCLES"; p = bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type = "OPTIX"; p.get_devices()
    for q in p.devices: q.use = True
    y = s.cycles; y.device = "GPU"; y.samples = 48; y.use_denoising = True; y.denoiser = "OPTIX"; y.max_bounces = 5
    s.render.film_transparent = True; s.render.resolution_x, s.render.resolution_y = 640, 480; s.render.use_persistent_data = True; s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"
    os.makedirs(f"{out}/{n}", exist_ok=True)
    for i in range(N):
        piv.rotation_euler = (0, 0, math.radians(-30) + 2 * math.pi * i / N); s.render.filepath = f"{out}/{n}/{i:02d}.png"; bpy.ops.render.render(write_still=True)
