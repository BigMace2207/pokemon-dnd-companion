"""Draws the two whiteboards for the studio. python models/studio_art.py <temp folder>"""
import math, random, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
R, out, S = random.Random(4), Path(sys.argv[1]), 2
F = lambda n: ImageFont.truetype("C:/Windows/Fonts/Inkfree.ttf", n * S)
INK, BLUE, RED, GREEN = "#2b2f36", "#2458b8", "#c23b2e", "#2f7d4f"

def board(w, h):
    im = Image.new("RGB", (w * S, h * S), "#f6f7f5"); d = ImageDraw.Draw(im)
    for _ in range(46): x, y = R.randrange(w), R.randrange(h); d.line([(x * S, y * S), ((x + R.randrange(30, 160)) * S, (y + R.randrange(-14, 14)) * S)], fill="#eef0ee", width=R.randrange(6, 26) * S)   # wiped off, not quite
    return im.filter(ImageFilter.GaussianBlur(3)), None
def pen(d, pts, c=INK, w=4, close=False):
    """A hand-drawn line: straight pieces with a little wobble."""
    pts = pts + pts[:1] if close else pts
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        n = max(2, int(math.hypot(x1 - x0, y1 - y0) / 14)); q = [((x0 + (x1 - x0) * i / n + R.uniform(-.9, .9)) * S, (y0 + (y1 - y0) * i / n + R.uniform(-.9, .9)) * S) for i in range(n + 1)]
        d.line(q, fill=c, width=round(w * S * 1.35), joint="curve")
def say(d, x, y, t, n=30, c=INK): d.text((x * S, y * S), t, font=F(n), fill=c)
def arrow(d, a, b, c=INK):
    pen(d, [a, b], c); t = math.atan2(b[1] - a[1], b[0] - a[0]); [pen(d, [b, (b[0] - 18 * math.cos(t + s), b[1] - 18 * math.sin(t + s))], c) for s in (-.5, .5)]

# sketches: the hut, the way in, and the lamp and fog notes
im, _ = board(1000, 720); d = ImageDraw.Draw(im)
say(d, 40, 26, "Swamp hut", 52); pen(d, [(42, 92), (300, 90)], RED, 5)
hut = lambda x, y, k: [(x + a * k, y - b * k) for a, b in ((-2.5, .6), (-2.5, 3.2), (-3.2, 2.85), (0, 4.7), (3.2, 2.85), (2.5, 3.2), (2.5, .6))]
pen(d, hut(290, 470, 68), INK, 5); pen(d, [(86, 430), (494, 430)], INK, 5); pen(d, [(252, 430), (252, 292), (328, 292), (328, 430)], INK)
for x in (158, 368): pen(d, [(x, 304), (x + 54, 304), (x + 54, 358), (x, 358)], INK, 4, True); pen(d, [(x + 27, 304), (x + 27, 358)], INK, 3); pen(d, [(x, 331), (x + 54, 331)], INK, 3)
for x in (100, 208, 372, 480): pen(d, [(x, 432), (x, 486)], INK)
for i in range(4): pen(d, [(60 + j * 24, 500 + i * 14 + 5 * math.sin(j + i)) for j in range(20)], BLUE, 3)
say(d, 92, 566, "every object = a project", 34, BLUE); arrow(d, (250, 560), (286, 400), BLUE)
pen(d, [(600, 120), (940, 120), (940, 392), (600, 392)], INK, 5, True); say(d, 610, 74, "Room plan", 34)
pen(d, [(614, 134), (704, 134), (704, 214), (614, 214)], INK, 3, True); say(d, 626, 156, "bed", 24); pen(d, [(736, 134), (836, 134), (836, 160), (736, 160)], INK, 3, True); say(d, 766, 166, "TV", 24)
pen(d, [(842, 250), (922, 250), (922, 330), (842, 330)], INK, 3, True); say(d, 848, 276, "table", 24); pen(d, [(742, 392), (800, 392)], "#f6f7f5", 9); say(d, 744, 402, "door", 24)
arrow(d, (770, 480), (770, 370), RED); arrow(d, (770, 360), (776, 236), RED); say(d, 806, 440, "camera", 26, RED)
say(d, 600, 520, "fog near the water only", 30, GREEN); say(d, 600, 566, "lamps warm, moon cold", 30, GREEN); say(d, 600, 612, "bake the light once", 30, GREEN)
for y in (538, 584, 630): pen(d, [(574, y), (581, y + 8), (592, y - 9)], GREEN, 4)
im.save(out / "board_a.png")

# the task board
im, _ = board(1000, 720); d = ImageDraw.Draw(im)
for i, t in enumerate(("To do", "Doing", "Done")): say(d, 44 + i * 326, 24, t, 46)
for x in (330, 656): pen(d, [(x, 24), (x, 696)], INK, 4)
pen(d, [(24, 92), (976, 92)], INK, 4)
notes = [(0, "phone layout"), (0, "sound for\nthe door"), (0, "credits page"), (1, "blueprint\nchange"), (1, "workbook"), (2, "hut model"), (2, "baked light"), (2, "TV menu"), (2, "rocking chair\ncollision"), (2, "fireflies"), (2, "D&D figures")]
n = [0, 0, 0]
for col, t in notes:
    k = n[col]; n[col] += 1; w = 136; x, y = 44 + col * 326 + (k % 2) * 146 + R.uniform(-5, 5), 118 + (k // 2) * 176 + R.uniform(-6, 6); a = Image.new("RGBA", (w * S + 40, w * S + 40), (0, 0, 0, 0)); g = ImageDraw.Draw(a)
    g.rectangle([20, 20, 20 + w * S, 20 + w * S], fill=("#f7d95c", "#f4a7b0", "#9fd3e6", "#b9dc9a")[(k * 2 + col) % 4]); g.multiline_text((34, 40), t, font=F(23), fill=INK, spacing=8); a = a.rotate(R.uniform(-4, 4), Image.BICUBIC); sh = Image.new("RGBA", a.size, (60, 60, 60, 255)); sh.putalpha(a.getchannel("A").point(lambda v: v // 4)); im.paste(sh, (int(x * S) + 4, int(y * S) + 7), sh); im.paste(a, (int(x * S), int(y * S)), a)
im.save(out / "board_b.png")
