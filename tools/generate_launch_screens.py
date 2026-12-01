"""
Draws what an iPad or iPhone shows while Cosmos D&D opens from the Home Screen (iOS needs one picture per screen size and
orientation, picked by the <link rel="apple-touch-startup-image"> tags in index.html), and the maskable app icon Android
and newer iOS crop to their own shape:

    assets/launch/launch-<w>x<h>.png      deep space with a violet glow, the Cosmos mark in the middle
    assets/icon-maskable-512.png          the mark on a full-bleed background with a safe margin

Only needs Pillow, and the mark from tools/generate_cosmos_icons.py (assets/icon-512.png):
    python tools/generate_launch_screens.py      (prints the <link> tags for index.html)
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "launch"
BG = (7, 7, 13)

# (CSS width, CSS height, pixel ratio) for portrait; landscape is the same screen turned
DEVICES = [
    # iPads
    (1024, 1366, 2),   # iPad Pro 12.9" / 13"
    (834, 1210, 2),    # iPad Pro 11" (M4)
    (834, 1194, 2),    # iPad Pro 11"
    (820, 1180, 2),    # iPad Air 10.9" / 11", iPad 10th gen
    (810, 1080, 2),    # iPad 10.2"
    (768, 1024, 2),    # iPad 9.7", iPad mini 5
    (744, 1133, 2),    # iPad mini 6 / 7
    # iPhones
    (440, 956, 3), (430, 932, 3), (402, 874, 3), (393, 852, 3), (390, 844, 3), (375, 812, 3), (414, 896, 2), (375, 667, 2),
]


def glow(w, h, cx, cy, r, rgb, alpha):
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(layer).ellipse((cx - r, cy - r, cx + r, cy + r), fill=(*rgb, alpha))
    return layer.filter(ImageFilter.GaussianBlur(r * 0.45))


def screen(w, h, mark):
    img = Image.new("RGBA", (w, h), (*BG, 255))
    m = min(w, h)
    img.alpha_composite(glow(w, h, int(w * .68), int(h * .22), int(m * .55), (98, 70, 190), 110))
    img.alpha_composite(glow(w, h, int(w * .18), int(h * .86), int(m * .5), (40, 90, 190), 80))
    img.alpha_composite(glow(w, h, w // 2, h // 2, int(m * .2), (120, 90, 255), 70))
    size = int(m * .22)
    logo = mark.resize((size, size), Image.LANCZOS)
    img.alpha_composite(logo, ((w - size) // 2, (h - size) // 2))
    return img.convert("RGB")


def main():
    mark = Image.open(ROOT / "assets" / "icon-512.png").convert("RGBA")
    OUT.mkdir(parents=True, exist_ok=True)
    tags = []
    for cw, ch, ratio in DEVICES:
        for orient, (w, h) in (("portrait", (cw, ch)), ("landscape", (ch, cw))):
            name = f"launch-{w * ratio}x{h * ratio}.png"
            screen(w * ratio, h * ratio, mark).save(OUT / name, optimize=True)
            tags.append(f'<link rel="apple-touch-startup-image" href="assets/launch/{name}" media="(device-width: {cw}px) and (device-height: {ch}px) '
                        f'and (-webkit-device-pixel-ratio: {ratio}) and (orientation: {orient})">')
    # maskable icon: the mark at 80% on a full-bleed background (the platform crops to a circle or squircle)
    icon = Image.new("RGBA", (512, 512), (*BG, 255))
    icon.alpha_composite(glow(512, 512, 256, 256, 260, (98, 70, 190), 120))
    inner = mark.resize((410, 410), Image.LANCZOS)
    icon.alpha_composite(inner, (51, 51))
    icon.convert("RGB").save(ROOT / "assets" / "icon-maskable-512.png", optimize=True)
    print("\n".join(tags))


if __name__ == "__main__":
    main()
