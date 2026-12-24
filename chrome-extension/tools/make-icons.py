"""Render the extension icons (icons/icon{16,32,48,128}.png) with no dependencies.

Usage: python tools/make-icons.py
The design is a rounded slate square with a teal clock face and hands.
"""
import math
import os
import struct
import zlib

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons")
SIZES = [16, 32, 48, 128]
SS = 4  # supersampling factor per axis

TOP = (30, 41, 59)       # #1e293b
BOTTOM = (15, 23, 42)    # #0f172a
TEAL = (45, 212, 191)    # #2dd4bf
WHITE = (255, 255, 255)



def in_round_rect(x, y, r):
    cx = min(max(x, r), 1 - r)
    cy = min(max(y, r), 1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def seg_dist(px, py, a, b):
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def render(size):
    stroke = 0.09 if size >= 48 else 0.12
    rows = []
    for j in range(size):
        row = bytearray()
        for i in range(size):
            acc = [0.0, 0.0, 0.0, 0.0]
            for sj in range(SS):
                for si in range(SS):
                    x = (i + (si + 0.5) / SS) / size
                    y = (j + (sj + 0.5) / SS) / size
                    if not in_round_rect(x, y, 0.22):
                        continue
                    t = y
                    col = tuple(TOP[k] * (1 - t) + BOTTOM[k] * t for k in range(3))
                    r = math.hypot(x - 0.5, y - 0.53)
                    ring = 0.29 <= r <= 0.29 + stroke
                    hands = seg_dist(x, y, (0.5, 0.53), (0.5, 0.33)) <= stroke / 2 or seg_dist(x, y, (0.5, 0.53), (0.64, 0.6)) <= stroke / 2
                    knob = seg_dist(x, y, (0.44, 0.15), (0.56, 0.15)) <= stroke / 2
                    if ring or knob:
                        col = TEAL
                    elif hands:
                        col = WHITE
                    acc[0] += col[0]
                    acc[1] += col[1]
                    acc[2] += col[2]
                    acc[3] += 255
            n = SS * SS
            a = acc[3] / n
            if a > 0:
                row += bytes([round(acc[0] / (acc[3] / 255)), round(acc[1] / (acc[3] / 255)), round(acc[2] / (acc[3] / 255)), round(a)])
            else:
                row += bytes([0, 0, 0, 0])
        rows.append(bytes(row))
    return rows


def write_png(path, size, rows):
    raw = b"".join(b"\x00" + r for r in rows)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


if __name__ == "__main__":
    os.makedirs(ROOT, exist_ok=True)
    for s in SIZES:
        write_png(os.path.join(ROOT, f"icon{s}.png"), s, render(s))
        print(f"icons/icon{s}.png")
