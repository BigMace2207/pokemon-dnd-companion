"""
Draws the Cosmos D&D mark (the same design as assets/cosmos-logo.svg: a planet lit lava-orange on one side and
cosmic-violet on the other, a tilted ring and a four-point star) and writes the app icons:

    assets/icon-192.png, assets/icon-512.png, assets/apple-touch-icon.png (home screen / PWA)
    desktop/icon.png (build_app.py turns it into the exes' and installer's icon.ico)

Only needs Pillow:  python tools/generate_cosmos_icons.py
"""
import math
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
S = 1024          # drawn at 1024 and scaled down, so edges come out smooth
U = S / 100       # one unit of the SVG's 100x100 viewBox


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(len(a)))


def gradient(stops, w, h, angle_deg=45, radial=None):
    """An RGBA image filled with a linear (or, with radial=(cx, cy, r) in px, radial) gradient through stops [(t, rgb)]."""
    img = Image.new("RGBA", (w, h))
    px = img.load()
    a = math.radians(angle_deg)
    dx, dy = math.cos(a), math.sin(a)
    span = abs(dx) * w + abs(dy) * h
    for y in range(h):
        for x in range(w):
            if radial:
                t = min(1.0, math.hypot(x - radial[0], y - radial[1]) / radial[2])
            else:
                t = ((x - (w if dx < 0 else 0)) * dx + (y - (h if dy < 0 else 0)) * dy) / span
            t = max(0.0, min(1.0, t))
            for i in range(len(stops) - 1):
                if stops[i][0] <= t <= stops[i + 1][0]:
                    k = (t - stops[i][0]) / ((stops[i + 1][0] - stops[i][0]) or 1)
                    px[x, y] = lerp(stops[i][1], stops[i + 1][1], k) + (255,)
                    break
    return img


def ring_mask(front):
    """The ring: an ellipse outline rotated -18 degrees; front=True keeps only the half that passes in front of the planet."""
    m = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(m)
    cx, cy, rx, ry, wid = 50 * U, 52 * U, 40 * U, 11 * U, 3.2 * U
    d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], outline=255, width=round(wid))
    m = m.rotate(18, resample=Image.BICUBIC, center=(cx, cy))   # PIL rotates counter-clockwise: +18 here = -18 in SVG
    if front:
        half = Image.new("L", (S, S), 0)
        ImageDraw.Draw(half).rectangle([0, cy, S, S], fill=255)
        half = half.rotate(18, resample=Image.BICUBIC, center=(50 * U, 50 * U))
        m = ImageChops.multiply(m, half)
    return m


def draw_mark():
    small = 256   # gradients are computed small and scaled up (they're smooth anyway)
    bg = gradient([(0, (27, 20, 48)), (1, (7, 7, 13))], small, small, radial=(small * .5, small * .42, small * .7)).resize((S, S), Image.BICUBIC)
    rounded = Image.new("L", (S, S), 0)
    ImageDraw.Draw(rounded).rounded_rectangle([0, 0, S - 1, S - 1], radius=round(22 * U), fill=255)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(bg, (0, 0), rounded)

    ring_col = Image.new("RGBA", (S, S), (255, 240, 230, 255))
    back = ring_mask(False).point(lambda v: round(v * .5))
    out.paste(ring_col, (0, 0), back)

    planet = gradient([(0, (255, 154, 77)), (.48, (226, 69, 107)), (1, (109, 77, 255))], small, small, 45).resize((S, S), Image.BICUBIC)
    pm = Image.new("L", (S, S), 0)
    ImageDraw.Draw(pm).ellipse([27 * U, 29 * U, 73 * U, 75 * U], fill=255)
    out.paste(planet, (0, 0), pm)
    # a soft highlight on the planet's upper left
    hl = Image.new("L", (S, S), 0)
    ImageDraw.Draw(hl).ellipse([31 * U, 31 * U, 55 * U, 50 * U], fill=80)
    hl = ImageChops.multiply(hl.filter(ImageFilter.GaussianBlur(4 * U)), pm)
    out.paste(Image.new("RGBA", (S, S), (255, 255, 255, 255)), (0, 0), hl)

    out.paste(ring_col, (0, 0), ring_mask(True))

    d = ImageDraw.Draw(out)
    sx, sy, a, b = 76 * U, 22.5 * U, 8.5 * U, 2.2 * U
    d.polygon([(sx, sy - a), (sx + b, sy - b), (sx + a, sy), (sx + b, sy + b), (sx, sy + a), (sx - b, sy + b), (sx - a, sy), (sx - b, sy - b)], fill=(255, 255, 255, 255))
    for x, y, r, o in ((22, 24, 1.4, 205), (83, 78, 1.1, 150), (18, 76, .9, 128)):
        d.ellipse([(x - r) * U, (y - r) * U, (x + r) * U, (y + r) * U], fill=(255, 255, 255, o))
    return out


def main():
    mark = draw_mark()
    mark.resize((512, 512), Image.LANCZOS).save(ROOT / "assets" / "icon-512.png")
    mark.resize((192, 192), Image.LANCZOS).save(ROOT / "assets" / "icon-192.png")
    flat = Image.new("RGB", (S, S), (7, 7, 13)); flat.paste(mark, (0, 0), mark)
    flat.resize((180, 180), Image.LANCZOS).save(ROOT / "assets" / "apple-touch-icon.png")
    mark.resize((512, 512), Image.LANCZOS).save(ROOT / "desktop" / "icon.png")
    print("Wrote assets/icon-512.png, icon-192.png, apple-touch-icon.png and desktop/icon.png")


if __name__ == "__main__":
    main()
