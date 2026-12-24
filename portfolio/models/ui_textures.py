"""The wood and paper the page's buttons, cards and list are made of, cut from the hut's own planks. Run after textures.py:
  python models/ui_textures.py  -> public/ui/*.webp
sign.webp and sign_lit.webp are stretched between their two nailed ends, paper.webp is a frame round a middle that tiles (both by CSS border-image)."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
ROOT = Path(__file__).resolve().parents[1] / "public"; OUT = ROOT / "ui"; OUT.mkdir(exist_ok=True)
rng = np.random.default_rng(11)
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def noise(h, w, su, sv, p=2.0):
    """Tileable noise, 0..1, with su by sv features across the picture."""
    fx, fy = np.meshgrid(np.fft.fftfreq(w) * w, np.fft.fftfreq(h) * h); d = np.hypot(fx / su, fy / sv)
    a = np.real(np.fft.ifft2(np.fft.fft2(rng.normal(size=(h, w))) / (1 + d ** p) * (d > 0))); return np.clip((a - a.mean()) / a.std() * .2 + .5, 0, 1)
def ramp(t, *cols):
    c = np.array([[int(h[i:i + 2], 16) for i in (1, 3, 5)] for h in cols], float); x = np.clip(t, 0, 1) * (len(cols) - 1); i = np.minimum(x.astype(int), len(cols) - 2); f = (x - i)[..., None]; return c[i] * (1 - f) + c[i + 1] * f
def save(name, rgb, a=None, q=86):
    im = Image.fromarray(np.clip(rgb, 0, 255).astype("uint8")); im.putalpha(Image.fromarray(np.clip(a * 255, 0, 255).astype("uint8"))) if a is not None else None
    im.save(OUT / f"{name}.webp", quality=q, method=6, exact=False); print(name, im.size, (OUT / f"{name}.webp").stat().st_size)

plank = np.asarray(Image.open(ROOT / "scene/plank.webp").convert("RGB"), float)
grain = plank.mean(2); grain = (grain - grain.mean()) / grain.std()

def sign(name, cols, y0, lit):
    """One short plank, 480 x 112: sawn ends, rubbed edges and a nail at each end. Drawn at twice the size it is shown."""
    W, H = 480, 112; g = grain[y0:y0 + H, 200:200 + W]; Y, X = np.mgrid[0:H, 0:W].astype(float)
    top = 5 + 5 * noise(1, W, 5, 1)[0] + 2 * noise(1, W, 40, 1)[0]; bot = H - 5 - 5 * noise(1, W, 6, 1)[0] - 2 * noise(1, W, 44, 1)[0]
    left = 4 + 7 * noise(1, H, 9, 1)[0] + 5 * np.abs(noise(1, H, 26, 1)[0] - .5); right = W - 4 - 7 * noise(1, H, 8, 1)[0] - 5 * np.abs(noise(1, H, 28, 1)[0] - .5)
    d = np.minimum.reduce([Y - top, bot - Y, X - left[:, None], right[:, None] - X]); a = smooth(-.8, .8, d)
    t = .5 + .17 * g + .06 * (noise(H, W, 5, 3) - .5); rgb = ramp(t, *cols)
    rgb *= (.62 + .38 * smooth(0, 9, d))[..., None]                                   # worn dark at the edges
    rgb += (smooth(1, 3, Y - top) * (1 - smooth(3, 7, Y - top)) * lit)[..., None] * np.array([1, .82, .56]); rgb *= (1 - .30 * smooth(H * .55, H, Y))[..., None]   # lamplight on the top edge, shade under it
    for nx in (24, W - 24):
        r = np.hypot(X - nx, Y - H / 2); rgb *= (1 - .55 * (1 - smooth(6, 12, np.hypot(X - nx - 1, Y - H / 2 - 3))))[..., None]; k = 1 - smooth(5.6, 7, r)
        n = 40 + 130 * np.exp(-((X - nx + 2.2) ** 2 + (Y - H / 2 + 2.6) ** 2) / 7) + 26 * (1 - r / 7); rgb = rgb * (1 - k[..., None]) + (n[..., None] * np.array([1, .93, .82])) * k[..., None]
    save(name, rgb, a)
sign("sign", ("#1a0f08", "#3b2414", "#5b3a20", "#7d5532"), 40, 46)
sign("sign_lit", ("#7a4413", "#b8722a", "#dc9a46", "#f3c479"), 470, 70)

def paper():
    """Parchment, 640 square. The outer 64 are the torn, browned border; the 512 in the middle tile."""
    S, B, M = 640, 64, 512; Y, X = np.mgrid[0:S, 0:S].astype(float); wrap = lambda f: np.pad(f, B, mode="wrap")
    edge = [np.pad(9 + 9 * noise(1, M, 9, 1)[0] + 7 * np.abs(noise(1, M, 38, 1)[0] - .5), B, mode="wrap") for _ in range(4)]
    d = np.minimum.reduce([Y - edge[0][None], S - 1 - Y - edge[1][None], X - edge[2][:, None], S - 1 - X - edge[3][:, None]]); a = smooth(-1, 1, d)
    fibre, cloud = wrap(noise(M, M, 120, 60, 1.4)), wrap(noise(M, M, 5, 5, 2.4)); fleck = wrap(smooth(.80, .9, noise(M, M, 90, 90, 1.4)))
    t = .62 + .20 * (fibre - .5) + .26 * (cloud - .5) - .5 * np.exp(-np.clip(d, 0, None) / 13) - .10 * np.exp(-np.clip(d, 0, None) / 40)
    rgb = ramp(t, "#6e4a22", "#a98450", "#d3b987", "#e6d3a8", "#efe0bd"); rgb *= (1 - .28 * fleck)[..., None]; rgb += (smooth(.5, 2, d) * (1 - smooth(2, 5, d)) * 22)[..., None]   # the torn lip catches the light
    save("paper", rgb, a, 84)
paper()

# the dark boards behind the list page: a tile, 512 square, with a seam between planks
w = np.asarray(Image.fromarray(grain.astype("float32")).resize((512, 512), Image.LANCZOS)); y = np.mgrid[0:512, 0:512][0] % 128; seam = np.minimum(y, 127 - y)
rgb = ramp(.42 + .15 * w, "#0d0a07", "#1f150d", "#36251a", "#4d3725") * (.25 + .75 * smooth(0, 5, seam))[..., None]; save("boards", rgb, None, 70)
