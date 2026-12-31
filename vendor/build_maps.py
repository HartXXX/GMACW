"""Map data for the game from the module's pictures (unpacked in the folder given as the first argument, never committed).

  python3 -I vendor/build_maps.py <module>/images [--review <folder>]

Writes src/data/maps.json: the hexes each map has, roads and battle grid of the operational map, and the terrain of the
four tactical maps ('.' normal, 'd' difficult, 't' treacherous; one string for each column). Slopes are measured by the
ink in a hex, the creek by its blue. --review draws what was read over the maps, to be looked at."""
import json, os, sys
from collections import Counter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image, ImageDraw
from hexgrid import center, corners, neighbors, distance, om_hexes, tm_hexes
Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.abspath(__file__)); IMG = sys.argv[1]
REVIEW = sys.argv[sys.argv.index("--review") + 1] if "--review" in sys.argv else None
FIX = json.load(open(os.path.join(HERE, "map_corrections.json")))

def load(name):
    im = Image.open(os.path.join(IMG, name)).convert("RGB"); return im, np.asarray(im).astype(int)
def masks(im, hexes, w, h):
    for hx in hexes:
        p = corners(*hx); x0, y0 = max(0, int(min(q[0] for q in p))), max(0, int(min(q[1] for q in p)))
        x1, y1 = min(w, int(max(q[0] for q in p)) + 1), min(h, int(max(q[1] for q in p)) + 1)
        m = Image.new("1", (x1 - x0, y1 - y0)); ImageDraw.Draw(m).polygon([(a - x0, b - y0) for a, b in p], fill=1)
        yield hx, (slice(y0, y1), slice(x0, x1)), np.asarray(m)
def share(layer, im, hexes, w, h): return {hx: float(layer[s][m].mean()) for hx, s, m in masks(im, hexes, w, h)}
def smooth(g):
    for _ in range(3):
        n = dict(g)
        for h, t in g.items():
            k = Counter(g[x] for x in neighbors(*h) if x in g); top, cnt = k.most_common(1)[0]
            if top != t and k[t] <= 1 and cnt >= max(3, sum(k.values()) - 2): n[h] = top
        g = n
    return g

def tactical(name, kind):
    im, a = load(name + ".png"); R, G, B = a[..., 0], a[..., 1], a[..., 2]; L = (R + G + B) / 3; hx = tm_hexes()
    green = G > R + 6
    brown = share((R - B > 55) & (L < 175), im, hx, 2242, 2046)
    if kind == "creek":
        blue = share((B - R > 12) | ((abs(R - G) < 14) & (abs(G - B) < 16) & (L > 140) & (L < 200) & (G >= R)), im, hx, 2242, 2046)
        g = {h: "t" if blue[h] >= .08 else "d" if brown[h] >= .07 else "." for h in hx}
    elif kind == "clearing": g = {h: "d" if brown[h] >= .07 else "." for h in hx}
    elif kind == "hill": g = smooth({h: "t" if brown[h] >= .20 else "d" if brown[h] >= .035 else "." for h in hx})
    else:
        dark = share((L < 140) & ~green, im, hx, 2242, 2046); tree = share(green & (L < 165) & (G > B + 10), im, hx, 2242, 2046)
        g = smooth({h: "t" if dark[h] >= .165 else "d" if dark[h] >= .03 or tree[h] >= .03 else "." for h in hx})
    for h, t in FIX["terrain"].get(name, {}).items(): g[tuple(map(int, h.split(",")))] = t
    if REVIEW:
        o = Image.new("RGBA", im.size); d = ImageDraw.Draw(o)
        for h, t in g.items(): d.polygon(corners(*h), fill={".": (0, 0, 0, 0), "d": (255, 200, 0, 95), "t": (220, 0, 60, 110)}[t], outline=(0, 60, 200, 255))
        Image.alpha_composite(im.convert("RGBA"), o).convert("RGB").crop((0, 0, 2260, 2048)).resize((1300, 1178)).save(os.path.join(REVIEW, name.replace(" ", "") + ".jpg"))
    return ["".join(g[c, r] for r in range(19 if c % 2 else 18)) for c in range(20)]

def operational():
    im, a = load("GMACW-WC-OMNH.png"); R, G, B = a[..., 0], a[..., 1], a[..., 2]; L = (R + G + B) / 3; hx = om_hexes(); k = 3500 / 1900
    near = Image.new("1", im.size); d = ImageDraw.Draw(near)
    for n, p in json.load(open(os.path.join(HERE, "roads.json"))).items():
        if n != "note": d.line([(x * k, y * k) for x, y in p], fill=1, width=66)
    # A road is a dark grey-brown line; the slopes are redder, the creek bluer.
    ink = (L < 125) & (R - B < 45) & (R >= B) & np.asarray(near)
    count = {h: int(ink[s][m].sum()) for h, s, m in masks(im, hx, 3447, 2253)}
    roads = {h for h in hx if count[h] >= 90}
    for h in FIX["roads"]["add"]: roads.add(tuple(map(int, h.split(","))))
    for h in FIX["roads"]["drop"]: roads.discard(tuple(map(int, h.split(","))))
    slope = share((R - B > 45) & (L < 175), im, hx, 3447, 2253)
    creek = {tuple(map(int, h.split(","))) for h in FIX["creek"]}; hill = [(17, 6), (17, 7)]
    grid = {}
    for h in hx:
        if min(distance(h, x) for x in hill) <= 3: t = "B"
        elif min(distance(h, x) for x in creek) <= 1: t = "W"
        else: t = "R" if slope[h] >= .10 else "C"
        grid[h] = t
    if REVIEW:
        o = Image.new("RGBA", im.size); d = ImageDraw.Draw(o)
        for h in hx: d.polygon(corners(*h), fill={"B": (220, 0, 60, 70), "W": (0, 90, 220, 70), "R": (120, 80, 0, 90), "C": (0, 0, 0, 0)}[grid[h]], outline=(0, 60, 200, 255), width=2)
        for h in roads: x, y = center(*h); d.ellipse((x - 16, y - 16, x + 16, y + 16), fill=(0, 0, 0, 230))
        Image.alpha_composite(im.convert("RGBA"), o).convert("RGB").crop((0, 0, 3500, 2304)).resize((1900, 1251)).save(os.path.join(REVIEW, "om.jpg"), quality=88)
    rows = lambda c: 20 if c <= 24 else 9
    return {"grid": ["".join(grid[c, r] for r in range(rows(c))) for c in range(31)], "roads": ["".join("#" if (c, r) in roads else "." for r in range(rows(c))) for c in range(31)]}

out = {"om": operational(), "tm": {"bloody": tactical("Bloody Hill", "hill"), "clearing": tactical("Clearing", "clearing"), "rugged": tactical("Rugged", "rugged"), "creek": tactical("Wilsons Creek", "creek")}}
path = os.path.join(HERE, "..", "src", "data", "maps.json"); os.makedirs(os.path.dirname(path), exist_ok=True)
open(path, "w").write(json.dumps(out, indent=1) + "\n"); print("written", path)
