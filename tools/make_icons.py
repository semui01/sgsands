#!/usr/bin/env python3
"""Generate the PWA icons: a flat golden-hour illustration of the three towers and the SkyPark.
usage: python3 tools/make_icons.py   (needs Pillow + numpy) -> icons/icon-{180,192,512}.png, icons/icon-maskable-512.png"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 1024
H0 = int(S * 0.70)          # horizon / waterline


def lerp(a, b, t):
    return a + (b - a) * t


def background():
    stops = [(0.00, (16, 24, 52)), (0.38, (60, 52, 112)), (0.58, (212, 112, 112)), (0.70, (255, 178, 98)), (0.7001, (24, 32, 62)), (1.0, (8, 12, 28))]
    ys = np.linspace(0, 1, S)
    img = np.zeros((S, S, 3), dtype=np.float32)
    for c in range(3):
        img[:, :, c] = np.interp(ys, [s[0] for s in stops], [s[1][c] for s in stops])[:, None]
    yy, xx = np.mgrid[0:S, 0:S]
    d = np.hypot(xx - S / 2, (yy - H0) * 1.2) / (S * 0.46)
    glow = np.exp(-d ** 2) * 0.55
    glow[H0:] *= 0.5
    sun = np.array([255, 190, 112], dtype=np.float32)
    img = img * (1 - glow[:, :, None]) + sun * glow[:, :, None]
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))


def towers_layer(k=1.0, cy0=520):
    """RGBA layer with the resort silhouette; k scales it about (512, cy0) (smaller for the maskable safe zone)."""
    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    def P(x, y):
        return (512 + (x - 512) * k, cy0 + (y - cy0) * k)
    y0, yt = H0, H0 - 400
    for i in range(3):
        cx = 512 + (i - 1) * 215
        shade = [(cx - 105, y0), (cx + 105, y0), (cx + 26, yt), (cx - 26, yt)]
        d.polygon([P(*p) for p in shade], fill=(206, 128, 104, 255))
        lit = [(cx - 105, y0), (cx - 46, y0), (cx, yt + 72), (cx, yt), (cx - 26, yt)]
        d.polygon([P(*p) for p in lit], fill=(255, 216, 164, 255))
        void = [(cx - 46, y0), (cx + 46, y0), (cx, yt + 72)]
        d.polygon([P(*p) for p in void], fill=(30, 38, 74, 255))
        for r in range(7):                                        # a few lit windows in the atrium
            wy = y0 - 40 - r * 38
            wx = cx + ((r * 37) % 21) - 10
            d.rectangle([P(wx - 5, wy)[0], P(wx, wy - 8)[1], P(wx + 5, wy)[0], P(wx, wy)[1]], fill=(255, 205, 130, 230))
    # SkyPark: a long lens, pointed cantilever on the left, planted top edge
    xl, xr, yc = 118, 918, yt - 10
    top, bot, green = [], [], []
    for n in range(0, 101):
        t = n / 100
        th = 26 * (np.sin(np.pi * t) ** 0.55) * (0.55 + 0.45 * t)
        x = xl + (xr - xl) * t
        top.append(P(x, yc - th)); bot.append(P(x, yc + 0.55 * th)); green.append(P(x, yc - th - 7 * np.sin(np.pi * t) ** 0.5))
    d.polygon(top + bot[::-1], fill=(244, 240, 232, 255))
    d.polygon(green + top[::-1], fill=(84, 122, 74, 255))
    return layer


def compose(maskable=False):
    bg = background().convert('RGBA')
    k = 0.70 if maskable else 1.0
    lay = towers_layer(k=k, cy0=H0 - 120)
    # reflection in the water
    mirror = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    mirror.paste(lay.transpose(Image.FLIP_TOP_BOTTOM), (0, 2 * H0 - S))
    wm = Image.new('L', (S, S), 0); ImageDraw.Draw(wm).rectangle([0, H0 + 2, S, S], fill=255)
    a = mirror.split()[3].point(lambda v: int(v * 0.30)); a = Image.composite(a, Image.new('L', (S, S), 0), wm)
    mirror.putalpha(a); mirror = mirror.filter(ImageFilter.GaussianBlur(5))
    bg.alpha_composite(mirror)
    bg.alpha_composite(lay)
    if not maskable:                                   # rounded corners for "any" icons
        m = Image.new('L', (S, S), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=255)
        bg.putalpha(m)
    return bg


if __name__ == '__main__':
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'icons'); os.makedirs(out, exist_ok=True)
    full, mask = compose(False), compose(True)
    for n in (180, 192, 512):
        full.resize((n, n), Image.LANCZOS).save(os.path.join(out, f'icon-{n}.png'), optimize=True)
    mask.convert('RGB').resize((512, 512), Image.LANCZOS).save(os.path.join(out, 'icon-maskable-512.png'), optimize=True)
    print('icons written to', os.path.normpath(out))
