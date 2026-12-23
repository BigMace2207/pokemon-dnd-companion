"""Baked .npy maps -> webp for the web. python models/encode_bake.py <bake folder>
light.webp is sRGB-encoded irradiance divided by SCALE; materials.ts multiplies SCALE back in."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
SCALE = 6.0
src, out = Path(sys.argv[1]), Path(__file__).resolve().parents[1] / "public/scene"
l = np.clip(np.load(src / "light.npy").astype("float32") / SCALE, 0, 1)
print("light percentiles 50/90/99/99.9 (x scale):", [round(float(x) * SCALE, 3) for x in np.percentile(l.max(2), (50, 90, 99, 99.9))])
s = np.where(l <= .0031308, l * 12.92, 1.055 * np.maximum(l, 1e-9) ** (1 / 2.4) - .055)
Image.fromarray((s * 255 + .5).astype("uint8")).save(out / "light.webp", quality=90, method=6)
Image.fromarray((np.clip(np.load(src / "ao.npy").astype("float32"), 0, 1) * 255).astype("uint8")).convert("L").save(out / "ao.webp", quality=82, method=6)
