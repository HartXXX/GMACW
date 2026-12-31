"""Takes the soldiers, flags and typeface out of the owner's Canva designs, each exported as PowerPoint (which keeps every
layer apart): python3 -I tools/layers.py <Union template.pptx> <McCulloch template.pptx> <markers.pptx> <folder>

The folder is what tools/counters.mjs draws from. None of it goes in this public repository. Soldiers of the Union face
left and those of the Confederacy right, as on the owner's counters.
"""
import io
import os
import struct
import sys
import zipfile
from PIL import Image

union, southern, markers, out = sys.argv[1:5]
os.makedirs(out, exist_ok=True)
PICTURES = {
    "usa": (union, 2), "usa-r": (union, 3), "usa-o": (union, 4), "usa-w": (union, 5),
    "csa": (southern, 2), "csa-r": (southern, 3), "csa-o": (southern, 5), "csa-w": (southern, 6),
    "flag-usa": (markers, 1), "flag-csa": (markers, 2),
}
for name, (source, n) in PICTURES.items():
    with zipfile.ZipFile(source) as z:
        im = Image.open(io.BytesIO(z.read(f"ppt/media/image{n}.png"))).convert("RGBA")
    im = im.crop(im.getchannel("A").point(lambda v: 255 if v > 30 else 0).getbbox())
    if name in ("usa-r", "usa-o", "csa-o"):
        im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    im.save(os.path.join(out, name + ".png"))
with zipfile.ZipFile(markers) as z:
    held = z.read(next(n for n in z.namelist() if n.startswith("ppt/fonts/")))
size, flags = struct.unpack("<I", held[4:8])[0], struct.unpack("<I", held[12:16])[0]
if flags & 4:
    sys.exit("the typeface is packed: export the design again")
open(os.path.join(out, "press.ttf"), "wb").write(held[-size:])
print("layers taken out")
