"""Repaint the Taco Truck stove top (flat dark fill) like the Gemini mockup: dark steel, centre seam, soft sheen, four burner glows with a few flame glints.

Usage: python3 -I tools/taco_source/paint_stove.py [in.webp] [out.webp] [preview.png]
Defaults: in = tools/taco_source/kitchen_front_before_stove.webp, out = public/assets/taco/background/kitchen_front.webp.
Only the stove-top polygon is touched; the window alpha and everything else stay as they were. The pan sprites are drawn over
the burners in game, so each burner shows as a ring + flame peeking out around its pan.
"""
import sys
import numpy as np
import cv2
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else 'tools/taco_source/kitchen_front_before_stove.webp'
DST = sys.argv[2] if len(sys.argv) > 2 else 'public/assets/taco/background/kitchen_front.webp'
PREV = sys.argv[3] if len(sys.argv) > 3 else None
img = Image.open(SRC).convert('RGBA')
W, H = img.size
rgb = np.array(img.convert('RGB')).astype(np.float32)
alpha = np.array(img.getchannel('A'))
# --- vent: the old pan removal left two dark fan-shaped smudges across the slats above the burners; tile a clean slat strip over them
VY0, VY1 = 674, 731
STRIP = rgb[VY0:VY1, 1968:2040].copy()
for vx0, vx1 in ((2046, 2200), (2294, 2434)):
    w = vx1 - vx0
    tile = np.concatenate([STRIP] * (w // STRIP.shape[1] + 1), axis=1)[:, :w]
    fm = np.ones((VY1 - VY0, w), np.float32)
    f = 6
    for i in range(f):
        fm[:, i] = fm[:, w - 1 - i] = (i + 1) / (f + 1)
    fm[:3] *= np.linspace(0.3, 1, 3)[:, None]
    rgb[VY0:VY1, vx0:vx1] = rgb[VY0:VY1, vx0:vx1] * (1 - fm[..., None]) + tile * fm[..., None]
SS = 2  # supersample for the painted layer
# stove-top polygon in full-res px, and the four burners (cx, cy, rx, ry): front-left, front-right, back-left, back-right
POLY = np.array([(2002, 737), (2428, 733), (2496, 880), (2514, 914), (2030, 917)], np.float32)
BURNERS = [(2124, 850, 104, 60), (2382, 848, 104, 60), (2112, 733, 90, 52), (2387, 733, 90, 52)]
X0, Y0, X1, Y1 = 1990, 720, 2530, 925
cw, ch = (X1 - X0) * SS, (Y1 - Y0) * SS
yy, xx = np.mgrid[0:ch, 0:cw].astype(np.float32)
fx, fy = xx / cw, yy / ch
# --- base steel: dark violet, lighter toward the back and the left (the kitchen light comes from the left)
base = np.zeros((ch, cw, 3), np.float32)
top, bot = np.array([78, 70, 104], np.float32), np.array([52, 46, 76], np.float32)
base[:] = top * (1 - fy[..., None]) + bot * fy[..., None]
base += (1 - fx[..., None]) * np.array([16, 12, 20], np.float32)
# soft lavender sheen band running diagonally, plus a faint front-edge highlight
sheen = np.exp(-(((fx - 0.28) - (fy - 0.5) * 0.45) ** 2) / 0.012)[..., None] * np.array([22, 18, 34], np.float32)
base += sheen
base += np.exp(-((1 - fy) ** 2) / 0.0015)[..., None] * np.array([18, 16, 26], np.float32)
layer = np.clip(base, 0, 255).astype(np.uint8)

def P(x, y):
    return (int(round((x - X0) * SS)), int(round((y - Y0) * SS)))
def ell(im, cx, cy, rx, ry, col, thick=-1):
    cv2.ellipse(im, P(cx, cy), (int(rx * SS), int(ry * SS)), 0, 0, 360, col, thick, cv2.LINE_AA)
# --- centre seam between the two hob plates
cv2.line(layer, P(2222, 733), P(2284, 917), (30, 26, 44), 3 * SS, cv2.LINE_AA)
cv2.line(layer, P(2225, 733), P(2287, 917), (120, 112, 150), 1 * SS, cv2.LINE_AA)
glow = np.zeros((ch, cw, 3), np.float32)
# Like the Gemini mockup: a plain dark top; each burner is only a soft shadow with a warm glow and a few flame glints that
# peek out under the pan's lower rim (the pan sprites cover the rest).
for i, (cx, cy, rx, ry) in enumerate(BURNERS):
    shade = np.zeros((ch, cw), np.float32)
    cv2.ellipse(shade, P(cx, cy + 6), (int(rx * 1.02 * SS), int(ry * 1.0 * SS)), 0, 0, 360, 1.0, -1, cv2.LINE_AA)
    shade = cv2.GaussianBlur(shade, (0, 0), 7 * SS)[..., None]
    layer = (layer.astype(np.float32) * (1 - 0.35 * shade)).astype(np.uint8)
    cv2.ellipse(glow, P(cx, cy + ry * 0.62), (int(rx * 0.55 * SS), int(ry * 0.12 * SS)), 0, 0, 360, (255, 110, 20), -1, cv2.LINE_AA)
    for k in range(0):
        a = np.pi * (0.2 + 0.6 * k / 5)  # lower arc only
        px, py = cx + np.cos(a) * rx * 0.72, cy + np.sin(a) * ry * 0.78
        cv2.ellipse(layer, P(px, py), (int(5 * SS), int(2.6 * SS)), np.degrees(a) - 90, 0, 360, (255, 170, 50), -1, cv2.LINE_AA)
        cv2.ellipse(layer, P(px, py), (int(2.6 * SS), int(1.3 * SS)), np.degrees(a) - 90, 0, 360, (255, 232, 140), -1, cv2.LINE_AA)
glow = cv2.GaussianBlur(glow, (0, 0), 10 * SS)
layer = np.clip(layer.astype(np.float32) + glow * 0.22, 0, 255)
# a light vignette toward the edges so the top sits inside its frame
vig = 1 - 0.18 * (np.abs(fx - 0.5) * 2) ** 3
layer = np.clip(layer * vig[..., None], 0, 255)
layer = cv2.resize(layer.astype(np.uint8), (X1 - X0, Y1 - Y0), interpolation=cv2.INTER_AREA).astype(np.float32)
# --- composite through the stove-top polygon (feathered)
mask = np.zeros((H, W), np.uint8)
cv2.fillPoly(mask, [POLY.astype(np.int32)], 255, cv2.LINE_AA)
mask = cv2.GaussianBlur(mask, (0, 0), 1.4).astype(np.float32) / 255
m = mask[Y0:Y1, X0:X1, None]
rgb[Y0:Y1, X0:X1] = rgb[Y0:Y1, X0:X1] * (1 - m) + layer * m
out = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).convert('RGBA')
out.putalpha(Image.fromarray(alpha))
out.save(DST, 'WEBP', quality=93, method=6)
print('saved', DST)
if PREV:
    out.convert('RGB').crop((1950, 590, 2752, 1100)).save(PREV)
