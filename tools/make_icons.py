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
NOCK = (0.86, 0.15)


def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def arrow(u, v):
    ax, ay = TIP
    bx, by = NOCK
    dx, dy = bx - ax, by - ay
    length = math.hypot(dx, dy)
    t = ((u - ax) * dx + (v - ay) * dy) / (length * length)
    perp = abs((u - ax) * dy - (v - ay) * dx) / length
    if t < 0 or t > 1.0:
        return None
    if t > 0.70:
        half = 0.065 * (t - 0.70) / 0.30 if t < 0.97 else 0.065
        if perp < half and t < 0.985:
            return CRIMSON if t < 0.93 else GOLD_HI
    if perp < 0.014:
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
