"""The hex grid of all five maps: flat-topped hexes 110 pixels apart, columns and rows counted from 0 at the top left,
odd columns half a hex higher. Checked by drawing it over every map."""
def center(c, r): return 96 + 110 * c, (54 if c % 2 else 109) + 110 * r
def corners(c, r):
    x, y = center(c, r)
    return [(x - 73.3, y), (x - 36.7, y - 55), (x + 36.7, y - 55), (x + 73.3, y), (x + 36.7, y + 55), (x - 36.7, y + 55)]
def neighbors(c, r):
    s = -1 if c % 2 else 0
    return [(c, r - 1), (c + 1, r + s), (c + 1, r + s + 1), (c, r + 1), (c - 1, r + s + 1), (c - 1, r + s)]
def cube(c, r):
    q = c; z = r - (c + (c & 1)) // 2; return q, z
def distance(a, b):
    (q, z), (p, w) = cube(*a), cube(*b); return max(abs(q - p), abs(z - w), abs(q + z - p - w))
def om_hexes():
    """Hexes in play on the operational map: the compass fills the lower right corner."""
    return [(c, r) for c in range(31) for r in range(20) if c <= 24 or r <= 8]
def tm_hexes(): return [(c, r) for c in range(20) for r in range(19 if c % 2 else 18)]
