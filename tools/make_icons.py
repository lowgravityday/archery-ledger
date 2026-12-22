"""Draws the app icon (a gilded target struck by an arrow, on forest green).

Pure standard library, so it runs with the system python3:
    python3 tools/make_icons.py
"""
import math
import os
import struct
import zlib

TOP = (34, 66, 38)
BOTTOM = (10, 24, 14)
GOLD = (201, 162, 74)
GOLD_HI = (240, 213, 138)
WHITE = (244, 241, 230)
BLACK = (30, 30, 30)
BLUE = (47, 128, 196)
RED = (214, 58, 44)
YELLOW = (243, 197, 49)
WOOD = (92, 64, 36)
CRIMSON = (142, 42, 34)

CX, CY, R = 0.47, 0.55, 0.33
TIP = (0.50, 0.52)
NOCK = (0.88, 0.13)
VANE = (150, 36, 30)
VANE_DARK = (98, 22, 18)
VANE_LINE = (122, 28, 24)
NOCK_COL = (238, 214, 140)

SHAFT = 0.012          # half-width of the shaft
VANE_H = 0.058         # how far each vane stands off the shaft
VANE_FROM, VANE_TO = 0.64, 0.92   # where the vanes sit along the arrow (0 tip, 1 nock)


def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def vane_height(a):
    """Side-on profile of one vane: a rounded front rising to full height."""
    if a < 0.62:
        return VANE_H * math.sqrt(a / 0.62)
    return VANE_H


def in_vane(a, h_off):
    """a: 0..1 along the vane (front to back); h_off: distance out from the shaft."""
    if a < 0 or h_off < 0:
        return False
    # The back edge is swept: the outer tip reaches further back than the root.
    if a > 0.86 + 0.14 * min(h_off / VANE_H, 1):
        return False
    return h_off <= vane_height(min(a, 1))


def arrow(u, v):
    ax, ay = TIP
    bx, by = NOCK
    dx, dy = bx - ax, by - ay
    length = math.hypot(dx, dy)
    t = ((u - ax) * dx + (v - ay) * dy) / (length * length)
    perp = abs((u - ax) * dy - (v - ay) * dx) / length
    if t < 0 or t > 1.0:
        return None
    along = t * length

    # Nock: a light cap with a notch cut into the end for the string.
    if t > 0.955:
        if t > 0.985 and perp < 0.006:
            return None
        if perp < SHAFT * 1.35:
            return NOCK_COL
        return None

    # Two vanes, one each side of the shaft, with a hairline gap at the root.
    span = VANE_TO - VANE_FROM
    a = (t - VANE_FROM) / span
    h_off = perp - SHAFT - 0.003
    if in_vane(a, h_off):
        e = 0.0045
        edge = (not in_vane(a, h_off + e)) or (not in_vane(a - e / (span * length), h_off)) \
            or (not in_vane(a + e / (span * length), h_off))
        if edge:
            return VANE_DARK
        # Feather barbs: fine lines slanting back from the shaft.
        if ((along - h_off * 1.4) / 0.011) % 1 < 0.28:
            return VANE_LINE
        return VANE

    if perp < SHAFT:
        return WOOD
    return None


def colour_at(x, y, size):
    u, v = x / size, y / size
    a = arrow(u, v)
    if a:
        return a
    r = math.hypot(u - CX, v - CY)
    if r < R:
        k = r / R
        if k > 0.92:
            return GOLD if k < 0.97 else GOLD_HI
        k /= 0.92
        for edge, col in ((0.2, YELLOW), (0.4, RED), (0.6, BLUE), (0.8, BLACK), (1.01, WHITE)):
            if k < edge:
                return col
    if R <= r < R + 0.02:
        return (5, 12, 7)  # shadow around the face
    return lerp(TOP, BOTTOM, v)


def png(size, path, samples=3):
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            acc = [0, 0, 0]
            for sy in range(samples):
                for sx in range(samples):
                    c = colour_at(x + (sx + 0.5) / samples, y + (sy + 0.5) / samples, size)
                    for i in range(3):
                        acc[i] += c[i]
            n = samples * samples
            row.extend(round(v / n) for v in acc)
        rows.append(bytes(row))
    raw = b''.join(rows)

    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)

    out = b'\x89PNG\r\n\x1a\n'
    out += chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0))
    out += chunk(b'IDAT', zlib.compress(raw, 9))
    out += chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(out)


if __name__ == '__main__':
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'icons')
    for size in (180, 192, 512):
        png(size, os.path.join(here, f'icon-{size}.png'))
        print('wrote', size)
