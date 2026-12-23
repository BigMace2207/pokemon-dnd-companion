"""cv/sheet.png (from `npm run cv`) -> public/scene/cv.webp, slightly aged."""
from pathlib import Path
from PIL import Image, ImageChops
P = Path(__file__).resolve().parents[1]
im = Image.open(P / "cv/sheet.png").convert("RGB"); ImageChops.multiply(im, Image.new("RGB", im.size, "#f8f1e2")).resize((1024, 1448), Image.LANCZOS).save(P / "public/scene/cv.webp", quality=84, method=6)
