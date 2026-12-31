"""Makes the game's pictures from the VASSAL module: python3 -I tools/art.py <module>/images <folder of force markers>

Writes public/art/ (not kept in the repository; it ships to the site only). Maps keep their size, because the hexes are
placed in their pixels. Brigade markers are cut to their hexagon.
"""
import os
import sys
from PIL import Image, ImageDraw

module, markers = sys.argv[1], sys.argv[2]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "art")
os.makedirs(out, exist_ok=True)


def find(folder, *names):
    for n in names:
        for ext in (".png", ".jpg"):
            p = os.path.join(folder, n + ext)
            if os.path.exists(p):
                return p
    sys.exit(f"no picture {names} in {folder}")


for name, source in {"om": "GMACW-WC-OMNH", "bloody": "Bloody Hill", "clearing": "Clearing", "rugged": "Rugged", "creek": "Wilsons Creek"}.items():
    im = Image.open(find(module, source)).convert("RGB")
    if name != "om":
        im = im.crop((0, 0, 2240, 2048))
    else:
        im = im.crop((0, 0, 3470, 2304))
    im.save(os.path.join(out, name + ".webp"), quality=82, method=6)

n = 0
for f in sorted(os.listdir(module)):
    stem = f[:-4]
    if f.endswith(".png") and stem.split(".")[0] in ("1B", "2B", "3B", "4B", "MCB", "ARKST", "MSG") and ".C" in stem:
        Image.open(os.path.join(module, f)).convert("RGBA").resize((150, 150), Image.LANCZOS).save(os.path.join(out, stem + ".webp"), quality=86, method=6)
        n += 1

for stem in ["AoW", "WA", "AKST", "MSG", "AoW1BDE", "AoW2BDE", "AoW3BDE", "AoW4BDE", "WAMCB", "AKST345", "MSG2D", "MSG3D", "MSG4D", "MSG6D", "MSG7D", "AoWDis", "Cdis"]:
    im = Image.open(find(markers, stem)).convert("RGB")
    # The hexagon is the picture less its black ground.
    box = im.convert("L").point(lambda v: 255 if v > 40 else 0).getbbox()
    im = im.crop(box)
    w, h = im.size
    mask = Image.new("L", (w * 2, h * 2), 0)
    ImageDraw.Draw(mask).polygon([(w * x / 2, h * y / 2) for x, y in ((1, 0), (3, 0), (4, 2), (3, 4), (1, 4), (0, 2))], fill=255)
    im = im.convert("RGBA")
    im.putalpha(mask.resize((w, h), Image.LANCZOS))
    im.resize((260, round(260 * h / w)), Image.LANCZOS).save(os.path.join(out, "force-" + stem + ".webp"), quality=86, method=6)
print(n, "counters")
