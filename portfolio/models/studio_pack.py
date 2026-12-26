"""Studio renders -> public/studio: each layer cut to what is in it (webp, with a half size for phones), and the desk as one small file.
python models/studio_pack.py <temp folder>"""
import gzip, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
S, OUT = Path(sys.argv[1]), Path(__file__).resolve().parents[1] / "public/studio"; OUT.mkdir(parents=True, exist_ok=True)
v = json.loads((S / "view.json").read_text()); X0, X1, Z0, Z1 = v["rect"]; view = {"eye": v["eye"], "layers": {}}
def save(im, name, q): im.save(OUT / f"{name}.webp", quality=q, method=6, exact=False); im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(OUT / f"{name}_s.webp", quality=q, method=6)
# name: distance from the eye (m), quality, how much of the full size to keep
for name, far, q, k in (("city", 170, 80, 1), ("street", 60, 82, 1), ("room", 0, 86, 1), ("far", 5.65, 86, 1), ("near", 3.5, 88, 1)):
    im = Image.open(S / f"{name}.png").convert("RGBA"); W, H = im.size; a = np.asarray(im.getchannel("A"))
    if name in ("city", "street"):   # only what the window can show, with a little to spare
        x, y = lambda t: int((t - X0) / (X1 - X0) * W), lambda t: int((Z1 - t) / (Z1 - Z0) * H); box = (x(-.46), y(.2), x(.24), y(-.09))
    else: xs, ys = np.where(a.max(0) > 0)[0], np.where(a.max(1) > 0)[0]; box = (max(0, xs[0] - 2), max(0, ys[0] - 2), min(W, xs[-1] + 3), min(H, ys[-1] + 3))
    im = im.crop(box)
    if name == "city": sky = Image.new("RGBA", im.size); p = sky.load(); [p.__setitem__((i, j), tuple(int(a + (b - a) * j / im.height) for a, b in zip((150, 193, 232), (222, 232, 238))) + (255,)) for j in range(im.height) for i in range(im.width)]; sky.alpha_composite(im); im = sky.convert("RGB")
    view["layers"][name] = {"far": far, "rect": [round(t, 5) for t in (X0 + box[0] / W * (X1 - X0), X0 + box[2] / W * (X1 - X0), Z1 - box[3] / H * (Z1 - Z0), Z1 - box[1] / H * (Z1 - Z0))]}; save(im, name, q); print(name, im.size)
a = np.asarray(Image.open(S / "desk.png").convert("RGB"), float) / 255; a = np.where(a.max(2, keepdims=True) > .003, (a ** 2.2 + (.118, .092, .068)) ** (1 / 2.2), a)   # the sheen a bake leaves out, measured against the full render
save(Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype("uint8")), "desk", 88)
# the desk: points shared where they match, positions as 32-bit floats, texture places as 16-bit
d = np.load(S / "desk.npz"); u16 = np.round(d["u"] * 65535).astype("uint16"); key = np.concatenate([np.round(d["p"] * 1e5).astype("int64"), u16.astype("int64")], 1); _, first, ix = np.unique(key, axis=0, return_index=True, return_inverse=True)
view["desk"] = {"points": int(len(first)), "corners": int(len(ix))}; (OUT / "desk.bin.gz").write_bytes(gzip.compress(d["p"][first].astype("<f4").tobytes() + ix.reshape(-1).astype("<u4").tobytes() + u16[first].astype("<u2").tobytes(), 9, mtime=0))
(OUT / "view.json").write_text(json.dumps(view)); print(sum(f.stat().st_size for f in OUT.iterdir()) // 1024, "KB,", sum(f.stat().st_size for f in OUT.glob("*") if "_s" not in f.name) // 1024, "KB at full size")
