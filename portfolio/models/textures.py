"""Every picture the scene uses, drawn from noise (no downloads, nothing licensed). Run with a Python that has numpy + Pillow:
  python models/textures.py            -> public/scene/*.webp
Noise is made by filtering random numbers in frequency space, so each texture tiles with no seam."""
import math, random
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
def save(name, rgb, h, rough, strength):
    gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.dstack([-gx, gy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    for suffix, a in (("", rgb), ("_n", n * 127.5 + 127.5), ("_r", np.dstack([rough * 255] * 3))):
        Image.fromarray(np.clip(a, 0, 255).astype("uint8")).save(OUT / f"{name}{suffix}.webp", quality=88 if suffix != "_n" else 92, method=5)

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

if __name__ == "__main__":
    wood(); bark(); ground(); cards(); papers()
    prev = Image.new("RGB", (2000, 1200), "#3a5a55")
    for i, n in enumerate(("wood", "bark", "ground")):
        t = Image.open(OUT / f"{n}.webp").convert("RGB").resize((333, 333)); [prev.paste(t, (i * 666 + a * 333, b * 333)) for a in (0, 1) for b in (0, 1)]
        prev.paste(Image.open(OUT / f"{n}_n.webp").convert("RGB").resize((500, 500)), (i * 200, 700)) if i == 0 else None
    for n, x, w, h in (("leaf", 520, 500, 500), ("moss", 1030, 250, 500), ("map", 1290, 480, 384), ("sheet", 1780, 215, 300)):
        t = Image.open(OUT / f"{n}.webp").convert("RGBA").resize((w, h)); prev.paste(t, (x, 690), t)
    prev.save(Path(__file__).with_name("textures_preview.jpg"), quality=85)
