"""Generate the painted orbital harbor. Run with uv run --with pillow --with numpy art/sky.py."""
from math import cos, pi, sin
from pathlib import Path
from random import Random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

out = Path(__file__).resolve().parents[1] / "public" / "cosmos"
out.mkdir(parents=True, exist_ok=True)
w, h = 2400, 1500
rng = np.random.default_rng(37)
rand = Random(21)
y, x = np.indices((h, w), dtype=np.float32)
x /= w
y /= h


def noise(cols, rows):
    pixels = rng.standard_normal((rows, cols), dtype=np.float32)
    return np.asarray(Image.fromarray(pixels).resize((w, h), Image.Resampling.BICUBIC))


def turbulence(layers):
    return sum(noise(nx, ny) * gain for nx, ny, gain in layers)


def bloom(cx, cy, rx, ry):
    return np.exp(-(((x - cx) / rx)**2 + ((y - cy) / ry)**2))


def mix(a, b, strength):
    t = np.clip(strength, 0, 1)[:, :, None]
    return a * (1-t) + np.array(b, dtype=np.float32) * t


def paint(field):
    return Image.fromarray(np.uint8(np.clip(field, 0, 255)))


def streak(field, lean, curve):
    # Shear the paint along the arc of the sky.
    rows = np.int32((y + lean * x + curve * np.sin(5*x))*h) % h
    return field[rows, np.arange(w)]


clouds = turbulence([(7, 8, .64), (14, 22, .46), (27, 45, .29), (66, 96, .19),
                     (182, 270, .10), (390, 580, .055), (950, 960, .03)])
brush = streak(turbulence([(38, 163, .65), (112, 622, .42), (203, 1050, .24)]), .46, -.085)
mist = streak(clouds, .35, -.081) + .15 * brush
sky = mix([5, 11, 27], [24, 50, 79], y * 1.9 + .09 * mist)
sky = mix(sky, [17, 119, 142], bloom(.1, .305, .26, .37) * (.91 + .26*mist))
sky = mix(sky, [57, 32, 83], bloom(.94, .18, .39, .31) * (.83 + .21*mist))
for cx, cy, rx, ry, low, high in [
    (.16, .57, .42, .24, (40, 137, 166), (143, 240, 225)),
    (.78, .46, .39, .17, (153, 75, 101), (255, 156, 105)),
    (.46, .64, .41, .195, (200, 116, 83), (255, 211, 131)),
]:
    mass = bloom(cx, cy, rx, ry) * (1.06 + .26 * mist)
    sky = mix(sky, low, mass)
    sky = mix(sky, high, (mass-.81)*2)

band = y - (.87-.65*x) + mist*.039
sky = mix(sky, [160, 107, 151], np.exp(-(band/.15)**2)*x*.67)
sky = mix(sky, [255, 177, 120], np.exp(-(band/.055)**2)*x*.76)
sky = mix(sky, [255, 230, 166], np.exp(-(band/.009)**2)*x*.64)
sky = mix(sky, [4, 16, 32], bloom(.487, .15, .23, .27)*.88)
sky = mix(sky, [10, 19, 39], np.clip((y-.54)*4, 0, 1))

# Backlit ice giant, weather bands and a narrow sunlit limb.
dx, dy = (x+.034)*w/h, y-.146
d = np.hypot(dx, dy)
rim = np.exp(-((d-.329)/.046)**2) * np.clip(2.15*dx+1.6*dy, 0, 1)
sky = mix(sky, [88, 225, 250], rim*.66)
ice = streak(clouds, -.48, .083)
globe = mix([6, 16, 34], [31, 112, 143], (d/.33)**4 * (1 + .21*ice))
globe = mix(globe, [94, 209, 207], np.power(np.clip(d/.33, 0, 1), 13) * (.84+.14*ice))
globe = mix(globe, [217, 255, 240], np.exp(-np.abs(d-.33)*370))
sky = mix(sky, globe, (.331-d)*1000)
canvas = paint(sky)
draw = ImageDraw.Draw(canvas, "RGBA")
for _ in range(3400):
    sx, sy = rand.randrange(w), rand.randrange(int(.66*h))
    if d[sy, sx] < .331:
        continue
    radius = rand.choices([.5, 1, 1.8, 3], weights=[53, 40, 6, 1])[0]
    draw.ellipse((sx-radius, sy-radius, sx+radius, sy+radius),
                 fill=(255, 233, 202, rand.randrange(55, 225)))
    if radius >= 3:
        draw.line((sx-11, sy, sx+11, sy), (255, 239, 176, 146), 2)
        draw.line((sx, sy-16, sx, sy+16), (255, 221, 141, 150), 2)
for scale in (1, 1.1, 1.13):
    draw.arc((-1050, -65*scale, 910*scale, 579*scale), 5, 119, (140, 243, 255, 96), 2)


def tower(cx, base, height, width, tint):
    top = base-height
    warm = (255, 181, 94, 212)
    shadow = tuple(int(v*.6) for v in tint)
    draw.polygon([(cx-width, base), (cx-width*.48, top+height*.26), (cx, top),
                  (cx+width*.49, top+height*.29), (cx+width*.83, base)], tint)
    draw.polygon([(cx, top), (cx+width*.49, top+height*.29),
                  (cx+width*.83, base), (cx+width*.09, base)], shadow)
    draw.line((cx, top+height*.3, cx, top-height*.18), tint, max(1, int(width*.07)))
    for frac in [.34, .43, .81]:
        a = top+height*frac
        draw.polygon([(cx-width*.9, a), (cx+width*.9, a), (cx+width*.5, a+height*.04),
                      (cx-width*.5, a+height*.04)], shadow)
        draw.line((cx-width*.88, a, cx-width*.05, a), warm, 2)
    if width > 22:
        draw.ellipse((cx-width*1.1, top+height*.14, cx+width*1.1, top+height*.48),
                     outline=tint, width=5)
        draw.line((cx-width*.25, top+height*.3, cx, top+height*.12), warm, 3)
    for _ in range(int(height/18)):
        wx = cx+rand.uniform(-.42, .42)*width
        wy = top+rand.uniform(.49, .97)*height
        draw.line((wx, wy, wx, wy+height*.017), warm, 2)


for layer, (base, tint) in enumerate([(.64, (58, 61, 92)), (.71, (30, 39, 63)), (.79, (12, 21, 38))]):
    # A valley frames the playable area. Strongest silhouettes sit at the edges.
    pts = []
    for step in range(121):
        u = step / 120
        v = base - (.23+.02*layer) * abs(2*u-1)**3 + rand.uniform(-.023, .023)
        pts.append((u*w, v*h))
    for i, (cx, base_y) in enumerate(pts):
        if i < 24 or i > 96:
            tower(cx, base_y+50, rand.uniform(61, 204), rand.uniform(8, 22), tint)
    if layer == 1:
        for u, length, width in [(.086, 412, 41), (.15, 270, 23), (.88, 360, 37), (.937, 561, 53), (.987, 307, 28)]:
            tower(w*u, h*.59, length, width, tint)
    draw.polygon([(0,h), *pts, (w,h)], fill=tint)
    for px, py in pts:
        draw.polygon([(px, py), (px+rand.randint(10,62), py+rand.randint(0,78)),
                      (px+rand.randint(-92,48), py+rand.randint(99,285))],
                     fill=rand.choice([(12,18,38,117), (76,96,140,69), (157,113,121,47)]))
        if px < w*.26 or px > w*.74:
            for _ in range(9):
                lx, ly = px+rand.randrange(-20,20), py+rand.randrange(15,127)
                draw.line((lx,ly,lx+rand.randrange(1,13),ly),
                          fill=(255,rand.randrange(141,221),107,rand.randrange(50,216)), width=2)

for _ in range(75):
    cx = rand.choice([rand.uniform(.01, .26), rand.uniform(.77, .98)])*w
    cy = rand.uniform(.125, .493)*h
    rad = rand.triangular(3,42,4)
    hull = [(cx+rad*cos(a*pi/3)*rand.uniform(.72,1.3), cy+rad*.72*sin(a*pi/3)) for a in range(6)]
    draw.polygon(hull, (10,22,46,228))
    draw.polygon([hull[1], hull[2], hull[3], (cx,cy)], (67,80,106,182))
    draw.line([hull[0], hull[1], hull[2]], (255,193,114,130), 2)

rgb = np.asarray(canvas, dtype=np.float32)
rgb = mix(rgb, [5, 11, 21], np.clip((y-.61)*3.1, 0, .93))
rgb = mix(rgb, [3, 10, 21], bloom(.5,.53,.31,.22)*.54)
rgb += (brush*3.4 + rng.normal(0, 2.4, (h,w)))[:, :, None]
paint(rgb).save(out / "harbor.webp", quality=91)
grain = np.uint8(np.clip(130+brush*40+rng.normal(0,24,(h,w)),0,255))
Image.fromarray(grain[:600,:600]).filter(ImageFilter.GaussianBlur(.35)).save(out / "grain.webp", quality=82)
