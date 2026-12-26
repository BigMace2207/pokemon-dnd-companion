"""Every picture the scene uses, drawn from noise (no downloads, nothing licensed). Run with a Python that has numpy + Pillow:
  python models/textures.py [indoors]  -> public/scene/*.webp   (needs the game's art in ../assets/quire)
Noise is made by filtering random numbers in frequency space, so each texture tiles with no seam."""
import math, random, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
OUT = Path(__file__).resolve().parents[1] / "public/scene"; OUT.mkdir(parents=True, exist_ok=True)
N = 1024
rng = np.random.default_rng(3)
fx, fy = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N)

def noise(su, sv, p=2.0, lo=1.0):
    """Tileable noise in 0..1. su, sv: features across the tile along u and v; p: how quickly fine detail fades."""
    d = np.sqrt((fx / su) ** 2 + (fy / sv) ** 2); f = 1 / (1 + d ** p) * (d > 0) * (np.hypot(fx, fy) >= lo)
    a = np.real(np.fft.ifft2(np.fft.fft2(rng.normal(size=(N, N))) * f)); a = (a - a.mean()) / a.std()
    return np.clip(a * .2 + .5, 0, 1)
def ramp(t, *cols):
    c = np.array([[int(h[i:i + 2], 16) for i in (1, 3, 5)] for h in cols], float); x = np.clip(t, 0, 1) * (len(cols) - 1); i = np.minimum(x.astype(int), len(cols) - 2); f = (x - i)[..., None]
    return c[i] * (1 - f) + c[i + 1] * f
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def warp(a, du, dv):
    y, x = np.mgrid[0:N, 0:N]; return a[(y + dv).astype(int) % N, (x + du).astype(int) % N]
def save(name, rgb, h, rough, strength, nq=92):
    gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.dstack([-gx, gy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    for suffix, a in (("", rgb), ("_n", n * 127.5 + 127.5), ("_r", np.dstack([rough * 255] * 3))):
        Image.fromarray(np.clip(a, 0, 255).astype("uint8")).save(OUT / f"{name}{suffix}.webp", quality=88 if suffix != "_n" else nq, method=5)

def wood():
    y, x = np.mgrid[0:N, 0:N] / N
    bend = (noise(2, 4, 3.4) - .5) * .035
    for _ in range(3):   # knots push the grain round them
        kx, ky, r = rng.random(), rng.random(), rng.uniform(.012, .026); dx, dy = (x - kx + .5) % 1 - .5, (y - ky + .5) % 1 - .5
        d = np.hypot(dx * .45, dy); bend += np.sign(dy) * r * .9 * np.exp(-(d / (r * 2.6)) ** 2)
    rings = .5 + .5 * np.sin((y + bend) * 2 * math.pi * 26); fibre = warp(noise(6, 260, 1.6), 0, bend * N * .6); broad = noise(2, 7, 2.5)
    crack = smooth(.66, .78, warp(noise(3, 90, 2.2), 0, bend * N * .8)); stain = noise(5, 5, 2.6)
    h = .45 * fibre + .22 * rings + .12 * broad - .75 * crack
    t = .30 + .42 * (fibre - .5) * 1.7 + .16 * rings + .5 * (broad - .5) - .4 * crack
    rgb = ramp(t, "#1c130c", "#4a3423", "#7a5b3f", "#a5835f"); rgb = rgb * (.72 + .5 * stain[..., None]); grey = rgb.mean(2, keepdims=True); rgb = rgb * .58 + grey * .42; rgb = rgb * .62 + rgb.mean((0, 1)) * .38   # weathered: greyer, and quiet enough for the boards to read
    save("wood", rgb, h, np.clip(.62 + .3 * fibre - .28 * smooth(.5, .72, stain) + .2 * crack, .25, 1), 4.5)

def bark():
    wob = (noise(5, 3, 2.6) - .5) * 260; a = warp(noise(16, 3.2, 2.0), wob * .5, 0); ridge = 1 - np.abs(a - .5) * 2; b = warp(noise(44, 9, 1.8), wob * .3, 0)
    fine = noise(120, 60, 1.3); h = smooth(.45, 1, 1 - ridge) * .9 + .35 * b + .12 * fine; h = (h - h.min()) / (h.max() - h.min())
    rgb = ramp(h * 1.05 + (fine - .5) * .25, "#120d09", "#33271c", "#5a4836", "#857460"); lich = smooth(.6, .75, noise(7, 7, 2)) * smooth(.4, .7, h)
    rgb = rgb * (1 - .35 * lich[..., None]) + ramp(fine, "#4c5a3a", "#8a9a72") * .35 * lich[..., None]; save("bark", rgb, h, np.clip(.95 - .3 * smooth(.55, .8, noise(4, 4)), .3, 1), 13)

def ground():
    clump, fine, wet = noise(18, 18, 1.7), noise(150, 150, 1.2), smooth(.5, .68, noise(4, 4, 2.4)); h = .7 * clump + .35 * fine
    save("ground", ramp(clump * .7 + fine * .4, "#0f1409", "#232d14", "#3e4b20", "#5f6b33") * (1 - .45 * wet[..., None]), h, np.clip(.95 - .6 * wet, .2, 1), 8)

def soft(im, r): return im.filter(ImageFilter.GaussianBlur(r))
def bleed(im):
    """Spread leaf colour under the transparent parts so edges don't fringe."""
    a = im.getchannel("A"); base = Image.new("RGB", im.size, "#3b4524"); w = im.convert("RGB"); acc = Image.composite(w, base, a)
    for r in (24, 8, 3): acc = Image.composite(acc, soft(acc, r), a)
    acc.putalpha(a); return acc

def cards():
    r = random.Random(5); S = 1024
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)   # cypress frond spray
    def frond(x, y, ang, L, w):
        n = int(L / 9)
        for i in range(n):
            t = i / n; px, py = x + math.cos(ang) * L * t, y + math.sin(ang) * L * t; ang += r.uniform(-.03, .03)
            for s in (-1, 1):
                a = ang + s * r.uniform(.75, 1.05); l = w * (1 - t * .75) * math.sin(min(1, t * 5 + .3) * 1.5) * r.uniform(.8, 1.1); g = r.randint(-16, 18)
                d.line([(px, py), (px + math.cos(a) * l, py + math.sin(a) * l)], fill=(74 + g, 92 + g, 44 + g // 2, 255), width=6)
            d.line([(px, py), (px + math.cos(ang) * 11, py + math.sin(ang) * 11)], fill=(66, 58, 36, 255), width=5)
    for i in range(17): a = -math.pi / 2 + (i - 8) * .175 + r.uniform(-.06, .06); frond(S / 2 + (i - 8) * 6, S - 20, a, S * r.uniform(.62, .9) * (1 - abs(i - 8) * .035), 78)
    bleed(im).resize((512, 512), Image.LANCZOS).save(OUT / "leaf.webp", quality=88)
    im = Image.new("RGBA", (512, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)   # hanging moss
    for i in range(150):
        x = 256 + r.gauss(0, 78); L = S * r.uniform(.3, .97) * math.exp(-((x - 256) / 210) ** 2); y = 0; g = r.randint(-22, 26); w = r.choice((3, 3, 4, 5))
        while y < L:
            nx, ny = x + r.uniform(-7, 7), y + 15; d.line([(x, y), (nx, ny)], fill=(104 + g, 112 + g, 82 + g, 255), width=w if y < L * .7 else 2)
            if r.random() < .4: a = r.uniform(-1, 1); d.line([(x, y), (x + a * 26, y + 22)], fill=(94 + g, 104 + g, 74 + g, 255), width=2)
            x, y = nx, ny
    bleed(im).resize((256, 512), Image.LANCZOS).save(OUT / "moss.webp", quality=88)

def papers():
    f = lambda s, n="georgia": ImageFont.truetype(f"C:/Windows/Fonts/{n}.ttf", s)
    W, H = 1024, 820; par = ramp(noise(5, 5, 2) * .7 + noise(60, 60, 1.4) * .4, "#9c7c4a", "#c9ab74", "#dec795")[:H]
    im = Image.fromarray(par.astype("uint8")); ink = Image.new("L", (W, H), 0); fl = Image.new("L", (W, H), 0); d, q = ImageDraw.Draw(ink), ImageDraw.Draw(fl)
    g = 41; rooms = [(2, 2, 8, 7), (11, 1, 18, 6), (20, 3, 23, 8), (4, 11, 10, 17), (13, 10, 21, 17)]; halls = [(8, 4, 11, 5), (18, 4, 20, 5), (6, 7, 7, 11), (15, 6, 16, 10), (10, 13, 13, 14), (21, 8, 22, 13)]
    for a, b, c, e in rooms + halls: d.rectangle([a * g - 7, b * g - 7, c * g + 7, e * g + 7], fill=210)
    for a, b, c, e in rooms + halls: d.rectangle([a * g, b * g, c * g, e * g], fill=0); q.rectangle([a * g, b * g, c * g, e * g], fill=255)
    lines = Image.new("L", (W, H), 0); l = ImageDraw.Draw(lines)
    for i in range(0, W, g): l.line([(i, 0), (i, H)], fill=90)
    for i in range(0, H, g): l.line([(0, i), (W, i)], fill=90)
    ink = Image.fromarray(np.maximum(np.asarray(ink), np.where(np.asarray(fl) > 0, np.asarray(lines), 0))); d = ImageDraw.Draw(ink)
    for x, y in ((3, 3), (7, 3), (3, 6), (7, 6), (14, 11), (20, 11), (14, 16), (20, 16)): d.ellipse([x * g - 13, y * g - 13, x * g + 13, y * g + 13], fill=190)
    for i in range(6): d.line([(5 * g + i * 14, 12 * g), (5 * g + i * 14, 14 * g)], fill=200, width=4)
    d.ellipse([16 * g, 12 * g, 18 * g, 14 * g], outline=220, width=6); d.text((1 * g, 18 * g), "The Drowned Keep", font=f(48, "georgiai"), fill=230); d.line([(900, 760), (900, 690), (884, 712)], fill=220, width=5); d.line([(900, 690), (916, 712)], fill=220, width=5)
    im = Image.composite(Image.new("RGB", (W, H), "#3a2513"), im, soft(ink, .8)); e = Image.new("L", (W, H), 0); ImageDraw.Draw(e).rectangle([26, 26, W - 26, H - 26], fill=255); e = soft(e, 22)
    Image.composite(im, Image.blend(im, Image.new("RGB", (W, H), "#4d3418"), .6), e).save(OUT / "map.webp", quality=86)
    im = Image.new("RGB", (512, 716), "#efe5cf"); d = ImageDraw.Draw(im); r = random.Random(2); d.rectangle([22, 22, 490, 86], outline="#6b4a34", width=4); d.text((36, 34), "CHARACTER", font=f(32), fill="#5a3826")
    for i, (n, v) in enumerate((("STR", 10), ("DEX", 16), ("CON", 13), ("INT", 18), ("WIS", 12), ("CHA", 8))): y = 108 + i * 98; d.rounded_rectangle([24, y, 112, y + 84], 12, outline="#6b4a34", width=4); d.text((68, y + 20), n, font=f(18), fill="#6b4a34", anchor="mm"); d.text((68, y + 54), str(v), font=f(34), fill="#33241a", anchor="mm")
    for i in range(17): y = 122 + i * 33; d.ellipse([136, y - 8, 152, y + 8], outline="#6b4a34", width=3, fill="#6b4a34" if r.random() < .35 else None); d.line([(166, y + 6), (166 + r.randint(110, 300), y + 6)], fill="#a08a70", width=4)
    im.save(OUT / "sheet.webp", quality=84)

# ------------------------------------------------------------ indoors: finer pictures, because the camera gets close
def size(n):
    global N, fx, fy
    N = n; fx, fy = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N)
def small(*names):
    """Half-size copies (name_s) for phones."""
    for n in names:
        im = Image.open(OUT / f"{n}.webp"); im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(OUT / f"{n}_s.webp", quality=86, method=5)

def plank():
    """Waxed old pine: straight growth lines that swell round knots, open pores, rubbed patches, a few scratches."""
    size(2048); y, x = np.mgrid[0:N, 0:N] / N; pull = (noise(1.6, 5, 3.6) - .5) * .02; knot = np.zeros((N, N)); eye = np.zeros((N, N))
    for _ in range(7):
        kx, ky, r = rng.random(), rng.random(), rng.uniform(.005, .012); dx, dy = (x - kx + .5) % 1 - .5, (y - ky + .5) % 1 - .5
        d = np.hypot(dx * .55, dy); pull += np.sign(dy) * r * 1.1 * np.exp(-(d / (r * 3.2)) ** 2); knot = np.maximum(knot, np.exp(-(d / r) ** 4)); eye = np.maximum(eye, np.exp(-(d / (r * 1.5)) ** 2) * (.5 + .5 * np.sin(d / r * 9)))
    v = y + pull; width = .5 + noise(1.2, 9, 3) * 1.0; phase = v * 42 + (noise(1.3, 12, 3.2) - .5) * 3.2
    saw = phase - np.floor(phase); late = np.clip(saw, 0, 1) ** 3.2 * (1 - smooth(.93, 1, saw)) * np.clip(width, .4, 1.2)      # each ring darkens slowly, then stops short
    pore = smooth(.60, .74, warp(noise(26, 620, 1.5), 0, pull * N)); fibre = warp(noise(10, 420, 1.5), 0, pull * N); broad = noise(2, 6, 2.6); worn = smooth(.52, .72, noise(3, 4, 2.4)); hand = noise(9, 9, 2.0)
    crack = smooth(.78, .88, warp(noise(2.4, 130, 2.4), 0, pull * N)); scratch = np.zeros((N, N))
    im = Image.new("L", (N, N), 0); d = ImageDraw.Draw(im); r = random.Random(4)
    for _ in range(90): a = r.uniform(-.5, .5) + (math.pi / 2 if r.random() < .25 else 0); L = r.uniform(30, 260); X, Y = r.random() * N, r.random() * N; d.line([(X, Y), (X + math.cos(a) * L, Y + math.sin(a) * L)], fill=r.randint(40, 150), width=r.choice((1, 1, 2)))
    scratch = np.asarray(im.filter(ImageFilter.GaussianBlur(.7)), float) / 255
    t = .68 + .16 * (fibre - .5) - .20 * late - .11 * pore + .28 * (broad - .5) - .34 * crack - .42 * knot - .16 * eye + .06 * scratch
    rgb = ramp(t, "#2a1c12", "#57402b", "#866846", "#ac8c66", "#c6aa84"); rgb *= (.86 + .28 * hand[..., None]); rgb = rgb * (1 - .12 * worn[..., None]) + np.array([196, 160, 116]) * .12 * worn[..., None]
    h = .26 * fibre - .24 * late - .30 * pore - .7 * crack + .16 * broad - .22 * scratch + .25 * knot
    save("plank", rgb, h, np.clip(.60 + .22 * late + .22 * pore - .24 * worn + .2 * crack + .12 * (hand - .5) + .25 * scratch, .22, 1), 5.5, 70); small("plank", "plank_n", "plank_r"); size(1024)

def cloth():
    """Plain weave, 96 threads a side. Pale, so each material tints it."""
    y, x = np.mgrid[0:N, 0:N] / N; k = 96; wob = (noise(6, 6, 2) - .5) * .5; u, v = x * k + wob, y * k + warp(wob, 300, 90)
    over = (np.floor(u) + np.floor(v)) % 2; a, b = np.sin((u % 1) * math.pi), np.sin((v % 1) * math.pi); thread = np.where(over > 0, a ** .7 * (.55 + .45 * b), b ** .7 * (.55 + .45 * a)); fuzz = noise(240, 240, 1.1); slub = noise(4, 120, 1.8) * .5 + noise(120, 4, 1.8) * .5
    h = thread * .8 + .3 * fuzz; t = .55 + .35 * (thread - .5) + .3 * (fuzz - .5) + .5 * (slub - .5) + .25 * (noise(3, 3) - .5); save("cloth", ramp(t, "#6e675d", "#b9b1a3", "#efe9dd"), h, np.clip(.98 - .12 * thread, 0, 1), 3.2, 74); (OUT / "cloth_r.webp").unlink()   # cloth is evenly dull

def wear():
    """Handling marks for metal, glaze and plastic: used as roughness and as a faint stain over the colour."""
    smear, spot, broad = noise(5, 9, 2.0), smooth(.62, .8, noise(40, 40, 1.6)), noise(3, 3, 2.4); im = Image.new("L", (N, N), 0); d = ImageDraw.Draw(im); r = random.Random(8)
    for _ in range(420): a = r.uniform(0, 3.1416); L = r.uniform(12, 120); X, Y = r.random() * N, r.random() * N; d.line([(X, Y), (X + math.cos(a) * L, Y + math.sin(a) * L)], fill=r.randint(50, 190), width=1)
    g = np.asarray(im.filter(ImageFilter.GaussianBlur(.6)), float) / 255; a = np.clip(.62 + .5 * (smear - .5) + .35 * (broad - .5) - .28 * spot - .30 * g, .12, 1)
    Image.fromarray((a * 255).astype("uint8")).convert("RGB").save(OUT / "wear.webp", quality=84, method=5)

def rug():
    """A flat-woven kilim: bands, stepped diamonds and a border in madder, indigo, ochre and undyed wool, faded along the walked-on middle."""
    W, H = 1024, 660; px = 8; cols, rows = W // px, H // px; M_, I, O, C, B = "#7c2a20", "#26364a", "#b5802f", "#d9c8a2", "#3a2119"; im = Image.new("RGB", (cols, rows), M_); p = im.load(); hx = lambda c: tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))
    for j in range(rows):
        for i in range(cols):
            e = min(i, cols - 1 - i, j, rows - 1 - j); c = M_
            if e < 2: c = B
            elif e < 4: c = C if (i + j) % 4 < 2 else I
            elif e < 10: k = (i if min(j, rows - 1 - j) == e else j); q = abs((k % 12) - 6) + abs(e - 6.5); c = O if q < 3 else C if q < 4.2 else I
            elif e < 12: c = B
            else:
                X, Y = i - cols / 2 + .5, j - rows / 2 + .5; q = min(abs(((X + 17) % 34) - 17) * .9 + abs(Y) * .95, 99); band = int(q // 3)
                c = [C, B, O, I, I, C, M_, M_, B, M_, M_, O, M_][min(band, 12)]
                if band > 6 and (int(abs(X)) % 34 in (16, 17)) and int(abs(Y)) % 6 < 3: c = O
            p[i, j] = hx(c)
    a = np.asarray(im.resize((W, H), Image.NEAREST), float); n1, n2 = noise(9, 220, 1.6)[:H], noise(3, 3, 2.2)[:H]; y, x = np.mgrid[0:H, 0:W]
    thread = .84 + .16 * np.abs(np.sin(x * math.pi / 4)) * (.7 + .3 * np.sin(y * math.pi / 2)); a = a * thread[..., None] * (.72 + .5 * n1[..., None]); worn = (.10 + .30 * smooth(.45, .75, n2))[..., None]; a = a * (1 - worn) + (a.mean(2, keepdims=True) * .5 + np.array([120, 98, 74]) * .5) * worn
    Image.fromarray(np.clip(a, 0, 255).astype("uint8")).save(OUT / "rug.webp", quality=88, method=5)

def quilt():
    """Patchwork from old shirts: plain, checked, striped and dotted squares, stitched by hand."""
    r = random.Random(12); W, H = 1024, 1024; n = 7; s = W / n; pal = ["#6d2f28", "#2f4152", "#8a6a34", "#c6b48f", "#44533a", "#7a4a35", "#54404d", "#a78d63"]; im = Image.new("RGB", (W, H), "#c6b48f"); d = ImageDraw.Draw(im); last = None
    for j in range(n):
        for i in range(n):
            x0, y0 = i * s, j * s; a = r.choice([c for c in pal if c != last]); b = r.choice([c for c in pal if c != a]); last = a; d.rectangle([x0, y0, x0 + s, y0 + s], fill=a); k = r.randrange(5); mix = tuple((int(a[q:q + 2], 16) * 2 + int(b[q:q + 2], 16)) // 3 for q in (1, 3, 5))
            if k == 0: [d.rectangle([x0 + t * s / 6, y0, x0 + (t + .45) * s / 6, y0 + s], fill=mix) for t in range(6)]
            elif k == 1: [d.rectangle([x0, y0 + t * s / 5, x0 + s, y0 + (t + .4) * s / 5], fill=mix) for t in range(5)]; [d.rectangle([x0 + (t + .25) * s / 5, y0, x0 + (t + .4) * s / 5, y0 + s], fill=b) for t in range(5)]
            elif k == 2: [d.ellipse([x0 + (t + .5) * s / 5 - 6, y0 + (q + .5) * s / 5 - 6, x0 + (t + .5) * s / 5 + 6, y0 + (q + .5) * s / 5 + 6], fill=mix) for t in range(5) for q in range(5)]
            elif k == 3: d.polygon([(x0, y0), (x0 + s, y0), (x0, y0 + s)], fill=b)
    a = np.asarray(im, float); seam = np.minimum.reduce([np.abs(((np.mgrid[0:H, 0:W][k] + s / 2) % s) - s / 2) for k in (0, 1)]); a *= (1 - .45 * np.exp(-(seam / 5) ** 2))[..., None]
    im = Image.fromarray(np.clip(a * (.78 + .4 * noise(4, 4, 2)[..., None]) * (.9 + .2 * noise(200, 200, 1.1)[..., None]), 0, 255).astype("uint8")); d = ImageDraw.Draw(im)
    for i in range(n + 1):
        for off in (-13, 13):
            for t in range(0, W, 22): q = i * s + off; d.line([(q, t), (q + r.uniform(-1, 1), t + 12)], fill="#e6dabd", width=2); d.line([(t, q), (t + 12, q + r.uniform(-1, 1))], fill="#e6dabd", width=2)
    im.save(OUT / "quilt.webp", quality=86, method=5)

QUIRE = OUT.parents[2] / "assets/quire"   # the game's own art, as its page uses it
CARDS = ("mage-singing", "owl-shatterwind", "rook-honey", "mage-herd", "owl-across", "rook-slip")

def pages():
    """The spellbook's pages, from the game: the deck page and the page its cards land on at full size, then the eight that flick past at half size.
    Places in the picture must match PAGES in src/scene/quirebook.ts."""
    get = lambda n: Image.open(QUIRE / f"{n}.png").convert("RGB"); W, H = 908, 1028; im = Image.new("RGB", (W * 2, H * 2)); im.paste(get("p4l"), (0, 0))
    e = get("p4r"); a = np.asarray(e, float); q = np.pad(noise(9, 9, 1.8), ((0, 4), (0, 0)), "wrap")[:, :W, None]; y, x = np.mgrid[:H, :W]   # an empty page: the frame and foot of the real one, plain dark paper inside
    paper = a[60:100, 200:700].reshape(-1, 3).mean(0) * (.72 + .56 * q) * (1.12 - .5 * np.hypot(x / W - .5, y / H - .5)[..., None]); inside = ((x > 46) & (x < W - 46) & (y > 52) & (y < H - 96))[..., None]; e = Image.fromarray(np.clip(np.where(inside, paper, a), 0, 255).astype("uint8")); d = ImageDraw.Draw(e)
    for cx in (62, 136, 210):   # where the six cards go: x from the middle of the book and z from the middle of the page in mm, as in quirebook.ts
        for cz in (-56, 46): X, Y, w, h = cx / 260 * W, (cz / 280 + .5) * H, 33.5 / 260 * W, 46.7 / 280 * H; d.rounded_rectangle([X - w, Y - h, X + w, Y + h], 12, outline="#7d5f2c", width=3, fill="#120d0b")
    im.paste(e, (W, 0))
    for i, n in enumerate(("p0r", "p1l", "p1r", "p2l", "p2r", "p3l", "p3r", "p0l")): im.paste(get(n).resize((W // 2, H // 2), Image.LANCZOS), ((i % 4) * W // 2, H + (i // 4) * H // 2))
    im.save(OUT / "pages.webp", quality=86, method=5)
    # six real cards, two for each champion, and the pattern on the back of the mage's
    im = Image.new("RGBA", (1760, 1232)); [im.paste(Image.open(QUIRE / f"card-{n}.png").convert("RGBA"), (i % 4 * 440, i // 4 * 616)) for i, n in enumerate(CARDS)]
    w, h, gold = 440, 616, "#e3b854"; g = np.linspace(0, 1, h)[:, None, None]; bk = Image.fromarray(np.broadcast_to((np.array([72, 158, 92]) * (1 - g) + np.array([31, 77, 51]) * g), (h, w, 3)).astype("uint8")).convert("RGBA"); lay = Image.new("RGBA", (w, h)); d = ImageDraw.Draw(lay)
    for gy in range(9):
        for gx in range(-1, 4):
            cx, cy = w // 2 + gx * 88 + (gy % 2) * 44 - 44, 60 + gy * 72; [d.rectangle([cx - ((k if k < 5 else 9 - k) * 8 + 4), cy - 36 + k * 8, cx + (k if k < 5 else 9 - k) * 8 + 3, cy - 29 + k * 8], fill=(0, 0, 0, 56)) for k in range(10)]
    d.ellipse([w / 2 - 108, h / 2 - 108, w / 2 + 108, h / 2 + 108], fill=(255, 255, 255, 41)); bk.alpha_composite(lay); d = ImageDraw.Draw(bk); d.ellipse([w / 2 - 108, h / 2 - 108, w / 2 + 108, h / 2 + 108], outline=gold, width=8); d.rounded_rectangle([24, 24, w - 25, h - 25], 16, outline=gold, width=4); d.rounded_rectangle([0, 0, w - 1, h - 1], 24, outline=gold, width=12)
    mask = Image.new("L", (w, h)); ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], 24, fill=255); im.paste(bk, (880, 616), mask); im.save(OUT / "cards.webp", quality=88, method=5)

def cover():
    """The spellbook's binding from the game's pixels: cover, spine, plain hide and page edges side by side, with relief and metal from its own map."""
    up = lambda n, w, h: np.asarray(Image.open(QUIRE / f"{n}.png").convert("RGB").resize((w, h), Image.NEAREST)); a = np.zeros((1056, 1440, 3), "uint8"); m = np.zeros_like(a)
    a[:, :960] = up("cover", 960, 1056); a[:, 960:1184] = up("spine", 224, 1056); a[:256, 1184:1440] = up("hide", 256, 256); a[256:, 1184:1440] = up("pages", 256, 800)
    m[:, :960] = up("cover_map", 960, 1056); lum = a[:, 960:1184].astype(float) @ [.3, .59, .11]; m[:, 960:1184, 1] = np.clip((lum - 95) * 3, 0, 255); m[:, 960:1184, 0] = 90
    hgt = np.asarray(Image.fromarray(np.clip(m[..., 0] * .45 + m[..., 1] * .3 + m[..., 2] * .45, 0, 255).astype("uint8")).filter(ImageFilter.GaussianBlur(1.6)), float) / 255; gy, gx = np.gradient(hgt); n = np.dstack([-gx * 7, gy * 7, np.ones_like(hgt)]); n /= np.linalg.norm(n, axis=2, keepdims=True)   # +y up the picture, as three.js reads it
    Image.fromarray(a).save(OUT / "cover.webp", quality=88, method=5); Image.fromarray(((n * .5 + .5) * 255).astype("uint8")).save(OUT / "cover_n.webp", quality=90, method=5)
    gold = m[..., 1] / 255.; Image.fromarray((np.dstack([np.zeros_like(gold), .82 - .46 * gold, .85 * gold]) * 255).astype("uint8")).save(OUT / "cover_r.webp", quality=86, method=5)   # roughness in green, metal in blue

def canvas():
    """The painting over the bed: Wandering's own world, a little darker under old varnish."""
    im = Image.open(OUT.parent / "img/wandering.jpg").convert("RGB"); w, h = im.size; r = .74 / .46; cw, ch = (w, w / r) if w / h < r else (h * r, h); im = im.crop((int((w - cw) / 2), int((h - ch) / 2), int((w + cw) / 2), int((h + ch) / 2))).resize((1024, 636), Image.LANCZOS)
    a = np.asarray(im, float) * np.array([1, .95, .80]) * (.84 + .3 * noise(4, 4, 2.2)[:636, :1024, None]); y, x = np.mgrid[-1:1:636j, -1:1:1024j]; a *= (1 - .32 * np.clip(np.maximum(abs(x), abs(y)), 0, 1) ** 4)[..., None]; Image.fromarray(np.clip(a, 0, 255).astype("uint8")).save(OUT / "canvas.webp", quality=88, method=5)

INDOORS = (plank, cloth, wear, rug, quilt, pages, cover, canvas)

if __name__ == "__main__":
    if "indoors" in sys.argv:   # only the indoor set
        [f() for f in INDOORS]; sys.exit()
    wood(); bark(); ground(); cards(); papers(); [f() for f in INDOORS]
    prev = Image.new("RGB", (2000, 1200), "#3a5a55")
    for i, n in enumerate(("wood", "bark", "ground")):
        t = Image.open(OUT / f"{n}.webp").convert("RGB").resize((333, 333)); [prev.paste(t, (i * 666 + a * 333, b * 333)) for a in (0, 1) for b in (0, 1)]
        prev.paste(Image.open(OUT / f"{n}_n.webp").convert("RGB").resize((500, 500)), (i * 200, 700)) if i == 0 else None
    for n, x, w, h in (("leaf", 520, 500, 500), ("moss", 1030, 250, 500), ("map", 1290, 480, 384), ("sheet", 1780, 215, 300)):
        t = Image.open(OUT / f"{n}.webp").convert("RGBA").resize((w, h)); prev.paste(t, (x, 690), t)
    small("wood", "wood_n", "wood_r", "bark", "bark_n", "bark_r", "ground", "ground_n", "ground_r", "cloth", "cloth_n", "wear")
    prev.save(Path(__file__).with_name("textures_preview.jpg"), quality=85)
