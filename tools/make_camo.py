"""Draws the seamless woodland camo tile used by the Treestand theme.

    python3 tools/make_camo.py   -> writes css/camo.svg
"""
import math
import os
import random

SIZE = 260
random.seed(7)
LAYERS = [  # color, blob count, size range
    ('#5a5530', 9, (38, 70)),   # khaki-brown
    ('#2f3a22', 11, (32, 62)),  # forest
    ('#6e5b3c', 8, (22, 44)),   # earth
    ('#181d12', 10, (12, 28)),  # black twigs
]


def blob(cx, cy, r):
    n = random.randint(7, 10)
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n + random.uniform(-0.25, 0.25)
        rr = r * random.uniform(0.55, 1.15)
        # stretch sideways, like leaf camo
        pts.append((cx + math.cos(a) * rr * 1.5, cy + math.sin(a) * rr * 0.8))
    d = []
    for i in range(n):  # Catmull-Rom through the points, as cubic Beziers
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        if i == 0:
            d.append(f'M{p1[0]:.0f} {p1[1]:.0f}')
        d.append(f'C{c1[0]:.0f} {c1[1]:.0f} {c2[0]:.0f} {c2[1]:.0f} {p2[0]:.0f} {p2[1]:.0f}')
    return ''.join(d) + 'Z'


parts = [f"<svg xmlns='http://www.w3.org/2000/svg' width='{SIZE}' height='{SIZE}' viewBox='0 0 {SIZE} {SIZE}'>",
         f"<rect width='{SIZE}' height='{SIZE}' fill='#424428'/>"]
for color, count, (lo, hi) in LAYERS:
    paths = []
    for _ in range(count):
        cx, cy, r = random.uniform(0, SIZE), random.uniform(0, SIZE), random.uniform(lo, hi)
        # repeat across the edges so the tile is seamless
        for dx in (-SIZE, 0, SIZE):
            for dy in (-SIZE, 0, SIZE):
                if -hi * 2 < cx + dx < SIZE + hi * 2 and -hi * 2 < cy + dy < SIZE + hi * 2:
                    state = random.getstate()
                    random.seed(int(cx * 1000 + cy))
                    paths.append(blob(cx + dx, cy + dy, r))
                    random.setstate(state)
    parts.append(f"<path fill='{color}' d='{''.join(paths)}'/>")
parts.append('</svg>')
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'css', 'camo.svg')
with open(out, 'w') as f:
    f.write(''.join(parts))
print('wrote', out)
