"""Makes the maps in public/art/ (not kept in the repository) from the VASSAL module: python3 -I tools/maps.py <module>/images

They keep their size, because the hexes are placed in their pixels. The operational map is drawn on fifteen sheets and
Bloody Hill on two, each on paper of its own shade: here they are brought to one shade, the ink left as it is, and the
bright labels are toned down to the map's inks. Needs numpy, Pillow and opencv-python-headless.
"""
import os
import sys
import cv2
import numpy as np

module = sys.argv[1]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "art")
os.makedirs(out, exist_ok=True)


def one_paper(im, like, reach=61):
    """Every place's own paper color, found between the ink strokes, brought to the map's usual one."""
    usual = np.median(im[like].reshape(-1, 3).astype(float), 0)
    light = cv2.dilate(im, np.ones((7, 7), np.uint8)).astype(int)
    paper = (np.abs(im.astype(int) - usual).max(2) < 26) & ((light - im).max(2) < 9)
    paper = cv2.erode(paper.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
    # Where there is ink, water or a label, the nearest paper speaks for the place; the median keeps a join sharp.
    _, near = cv2.distanceTransformWithLabels((~paper).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    of = np.zeros((near.max() + 1, 3), np.uint8)
    of[near[paper]] = im[paper]
    shade = cv2.medianBlur(of[near], reach)
    return np.clip(im * (usual / shade), 0, 255).astype(np.uint8)


def heal(im, x0, x1, y0, y1):
    """The hairline left where two sheets met, looked for in this strip, takes the color of the paper beside it; ink stays."""
    strip = im[y0:y1, x0:x1]
    upright = y1 - y0 > x1 - x0
    lines = strip.transpose(1, 0, 2) if upright else strip
    usual = np.median(lines.reshape(-1, 3).astype(float), 0)
    for line in lines:
        own = np.median(line, 0)
        if np.abs(own - usual).max() < 3:
            continue
        flat = np.abs(line - own).max(1) < 22
        line[flat] = np.clip(line[flat] + (usual - own), 0, 255)
    return im


def soften(im, bright, tone):
    """A label's bright ground becomes a wash; its lettering stays ink. Colors are blue, green, red."""
    near = (np.abs(im.astype(int) - bright).max(2) < 45).astype(np.uint8)
    near = cv2.morphologyEx(near, cv2.MORPH_CLOSE, np.ones((13, 13), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(near)
    for i in range(1, n):
        if stats[i, 4] < 3000:
            continue
        at = cv2.dilate((lab == i).astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
        k = np.clip(im[at].max(1) / max(bright), 0, 1)[:, None]
        im[at] = np.array([16, 26, 38]) * (1 - k) + np.array(tone) * k
    return im


def load(*names):
    for n in names:
        p = os.path.join(module, n)
        if os.path.exists(p):
            return cv2.imread(p)[:, :, :3]
    sys.exit(f"no picture {names}")


def save(name, im):
    cv2.imwrite(os.path.join(out, name + ".webp"), im, [cv2.IMWRITE_WEBP_QUALITY, 84])


om = load("GMACW-WC-OMNH.png")[:2304, :3470].copy()
om = one_paper(om, np.s_[1700:2200, 2250:2700])
for line in [(1400, 1416, 1545, 2304), (1412, 2180, 680, 698), (2184, 2925, 680, 698), (2935, 3470, 680, 698), (2184, 2925, 1534, 1552), (2922, 2940, 0, 685), (640, 656, 1545, 2304), (2172, 2188, 1545, 2304), (2868, 2888, 1545, 2304)]:
    om = heal(om, *line)
om = soften(om, (245, 180, 85), (194, 176, 150))
om = soften(om, (100, 100, 250), (138, 160, 214))
save("om", om)
for name, source in {"bloody": "Bloody Hill", "clearing": "Clearing", "rugged": "Rugged", "creek": "Wilsons Creek"}.items():
    im = load(source + ".png", source + ".jpg")[:2048, :2240].copy()
    if name == "bloody":
        im = one_paper(im, np.s_[1130:1290, 1010:1180], 91)
    save(name, im)
print("maps made")
