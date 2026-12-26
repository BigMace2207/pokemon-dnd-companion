"""Takes the workbook's pictures from the real scene: python models/book_shots.py [address]   (needs the site running, Playwright and Chrome)"""
import io, sys
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
OUT, URL = Path(__file__).resolve().parents[1] / "public/book", (sys.argv[1:] or ["http://localhost:8860/portfolio"])[0]
HOOK = """() => { const w = world; w.paused = true; for (let i = 0; i < 300; i++) w.step(1/30); const pl = w.place.bind(w); w.place = (dt) => { pl(dt); const c = window.__cam; if (c) { w.cam.position.set(...c.p); w.cam.clearViewOffset(); w.cam.fov = c.f; w.cam.lookAt(...c.l); w.cam.updateProjectionMatrix(); w.cam.updateMatrixWorld(); } };
  window.eachMat = (f) => w.scene.traverse((o) => { if (o.isMesh) for (const m of [o.material].flat()) f(m, o); }); }"""
FRONT, IN, POND = ((-1.5, 2.25, 11.4), (.1, 1.9, 0), 36), ((1.5, 1.95, -.5), (-.75, 1.35, -3.5), 58), ((-.2, .95, 10.6), (.35, .75, 0), 34)
WIRE = "const M = w.tube.constructor; w.scene.overrideMaterial = new M({ wireframe: true, color: '#7fd0ff', transparent: true, opacity: .16, depthWrite: false }); w.water.visible = false; w.scene.background = null; w.scene.fog = null; w.post.fogOn = false; w.post.bloomOn = false; w.post.air = null;"
CLAY = "const M = w.hutClay ??= new (Object.values(w.scene.children).flatMap(() => { let r; w.scene.traverse((o) => { if (o.isMesh && o.material.type === 'MeshStandardMaterial') r = o.material.constructor; }); return [r]; })[0])({ color: '#a8a39a', roughness: .9 }); w.scene.overrideMaterial = M;"
BARE = "eachMat((m) => { if (m.lightMap) { m.userData.li = m.lightMapIntensity; m.lightMapIntensity = 0; } if (m.aoMap) { m.userData.ao = m.aoMapIntensity; m.aoMapIntensity = 0; } });"
SHOTS = [  # name, camera, before, after
    ("wire", FRONT, WIRE, "RELOAD"), ("light-on", IN, "", ""), ("light-off", IN, BARE, "eachMat((m) => { if (m.lightMap) m.lightMapIntensity = m.userData.li; if (m.aoMap) m.aoMapIntensity = m.userData.ao; });"),
    ("wood", ((.1, 1.75, 1.75), (.08, 1.7, 0), 44), "", ""), ("moss", ((-2.6, 4.3, 3.4), (-1.6, 3.65, 0), 34), "", ""), ("brass", ((-.42, 1.68, -2.78), (-.62, 1.3, -3.55), 36), "", ""), ("cloth", ((-.7, 1.75, -2.2), (-1.9, 1.05, -2.7), 44), "", ""),
    ("fog-on", FRONT, "", ""), ("fog-off", FRONT, "w.post.fogOn = false;", "w.post.fogOn = true;"), ("water-on", POND, "", ""), ("water-off", POND, "w.water.material.uniforms.uReflect.value = 0; w.water.material.uniforms.uRipple.value = 0;", "w.water.material.uniforms.uReflect.value = 1; w.water.material.uniforms.uRipple.value = 1;"),
    ("glow-on", ((.25, 2.2, 1.7), (.8, 2.12, 0), 44), "", ""), ("glow-off", ((.25, 2.2, 1.7), (.8, 2.12, 0), 44), "w.post.bloomOn = false;", "w.post.bloomOn = true;")]
def save(png, name, size=(832, 540)):
    im = Image.open(io.BytesIO(png)).convert("RGB"); k = max(size[0] / im.width, size[1] / im.height); im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS); x, y = (im.width - size[0]) // 2, (im.height - size[1]) // 2; im.crop((x, y, x + size[0], y + size[1])).save(OUT / f"{name}.webp", quality=82, method=6)
only = set(sys.argv[2].split(",")) if len(sys.argv) > 2 else None
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", args=["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu"])
    def page(q="high", size=(1248, 810)):
        g = b.new_page(viewport={"width": size[0], "height": size[1]}); g.route("**/api/portfolio*", lambda r: r.fulfill(json={"spotify": "", "title": ""})); g.on("pageerror", lambda e: print("ERR", str(e)[:200]))
        g.goto(f"{URL}?debug&q={q}&fx=-auto"); g.wait_for_selector(".tags", timeout=60000); g.add_style_tag(content=".tags,.top,.card,.back,.hint,.show,.tour{display:none!important}"); g.evaluate(HOOK); return g
    def shoot(g, cam, code=""): g.evaluate("([p,l,f,code]) => { window.__cam = { p, l, f }; (new Function('w', code))(world); world.water.visible ||= !world.scene.overrideMaterial; world.step(1/60); world.step(1/60); }", [*cam, code]); return g.screenshot()
    g = page()
    if not only: print("triangles, drawn meshes:", g.evaluate("() => { let t = 0, n = 0, i = 0; world.scene.traverse((o) => { if (!o.isMesh) return; n++; const c = (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; t += c * (o.count ?? 1); if (o.count) i += o.count; }); return [Math.round(t), n, i, world.boxes.length]; }"))
    for name, cam, before, after in sorted(SHOTS, key=lambda s: s[3] == "RELOAD"):
        if only and name not in only: continue
        save(shoot(g, cam, before), name); shoot(g, cam, after if after != "RELOAD" else "")
    if not only or "book" in only:   # Quire's book opening, four moments
        g.close(); g = page(); g.evaluate("() => { world.goto('quire'); for (let i = 0; i < 60; i++) world.step(1/30); }"); cam = ((-1.2, 2.22, -2.75), (-1.2, 1.6, -3.4), 40)
        for i, t in enumerate((.62, 1.3, 1.95, 2.9)): g.evaluate("(t) => { world.book.at = t; world.book.done = ''; const u = world.book.update; world.book.update = () => {}; world.book.pose(); }", t); save(shoot(g, cam), f"book-{i + 1}")
    g.close()
    if not only or "level" in only:
        for q in ("high", "medium", "low"): g = page(q); save(shoot(g, POND), f"level-{q}"); g.close()
    if not only or "tv" in only: g = page(); g.evaluate("() => { world.goto('tv'); for (let i = 0; i < 200; i++) world.step(1/30); window.__cam = null; }"); g.evaluate("world.step(1/60)"); save(g.screenshot(), "tv"); g.close()
    b.close()
