"""Makes a model small to download: rounds positions to a tenth of a millimetre, stores normals and light-map coordinates in fewer bits
(KHR_mesh_quantization, which three.js reads without a decoder), then writes every number as its difference from the one before, low
bytes first and high bytes after, which zips to less than half of what the plain file does. materials.ts, unpack() puts it back together.
  python models/pack_glb.py in.glb public/models/name.pack.gz
In the file, before zipping: the length of the description, the description (the GLB's own JSON, plus `pack`: a list of
[bytes in each number, numbers in a row, rows, steps in one unit or 0, high bytes kept] for each block), then the blocks."""
import gzip, json, struct, sys
import numpy as np

src, dst = sys.argv[1:3]; raw = open(src, "rb").read(); n = struct.unpack("<I", raw[12:16])[0]; g = json.loads(raw[20:20 + n]); blob = raw[28 + n:]
T = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}; W = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
def read(i):
    a = g["accessors"][i]; v = g["bufferViews"][a["bufferView"]]; t = np.dtype(T[a["componentType"]]); w = W[a["type"]]; o = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    if v.get("byteStride", t.itemsize * w) != t.itemsize * w: sys.exit("interleaved buffers are not handled")
    return np.frombuffer(blob, t, a["count"] * w, o).reshape(-1, w)
use = {}
for m in g["meshes"]:
    for p in m["primitives"]:
        for k, i in p["attributes"].items(): use[i] = k
        if "indices" in p: use[p["indices"]] = "INDEX"
views, out, pos, pack, planes = [], [], 0, [], []
for i, a in enumerate(g["accessors"]):
    if a["componentType"] not in T or a["type"] not in W: sys.exit("unknown accessor")
    d, k, v = read(i), use.get(i, ""), {}
    if k == "NORMAL": q = np.round(d * 127).clip(-127, 127).astype("i1"); d = np.concatenate([q, np.zeros((len(q), 1), "i1")], 1); a.update(componentType=5120, normalized=True); v["byteStride"] = 4; a.pop("min", 0); a.pop("max", 0)
    elif k == "POSITION": d = (np.round(d * 8192) / 8192).astype("<f4"); a["min"], a["max"] = d.min(0).tolist(), d.max(0).tolist()
    elif k.startswith("TEXCOORD") and k != "TEXCOORD_0" and abs(d).max() <= 1: u = d.min() >= 0; d = np.round(d * (65535 if u else 32767)).astype("<u2" if u else "<i2"); a.update(componentType=5123 if u else 5122, normalized=True); a.pop("min", 0); a.pop("max", 0)
    elif k.startswith("TEXCOORD"): d = (np.round(d * 2048) / 2048).astype("<f4")
    elif k.startswith("COLOR") and a["componentType"] == 5126: d = (np.round(d * 1024) / 1024).astype("<f4")
    unit = 0
    if d.dtype == "<f4": unit = 8192 if k == "POSITION" else 2048 if k.startswith("TEXCOORD") else 1024 if k.startswith("COLOR") else 0; x = np.round(d * unit).astype("<i4") if unit else np.ascontiguousarray(d).view("<i4")
    else: x = d.astype("<i4")
    if unit and not np.array_equal((x / unit).astype("<f4"), d): sys.exit("a number did not survive the rounding")
    z = np.diff(x, axis=0, prepend=0); z = ((z << 1) ^ (z >> 31)).astype("<u4").T.reshape(-1); keep = max(1, (int(z.max()).bit_length() + 7) // 8); pack.append([d.dtype.itemsize, d.shape[1], len(d), unit, keep]); planes += [(z >> 8 * p & 255).astype("u1").tobytes() for p in range(keep)]
    b = np.ascontiguousarray(d).tobytes(); pad = -len(b) % 4; a["bufferView"] = i; a.pop("byteOffset", 0); views.append({"buffer": 0, "byteOffset": pos, "byteLength": len(b), **v, "target": 34963 if k == "INDEX" else 34962}); out.append(b + b"\0" * pad); pos += len(b) + pad
if g.get("images"): sys.exit("textures belong in public/scene, not in the model")
g["bufferViews"], g["buffers"] = views, [{"byteLength": pos}]
for k in ("extensionsUsed", "extensionsRequired"): g[k] = sorted({*g.get(k, []), "KHR_mesh_quantization"})
g["pack"] = pack; j = json.dumps(g, separators=(",", ":")).encode(); f = struct.pack("<I", len(j)) + j + b"".join(planes)
with open(dst, "wb") as h: h.write(gzip.compress(f, 9, mtime=0))
print(f"{len(raw) / 1e6:.2f} MB -> {len(open(dst, 'rb').read()) / 1e6:.2f} MB")
