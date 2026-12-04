"""Paste the stove area (with its four painted pans) of the Gemini kitchen mockup into the Taco Truck background.

Usage: python3 -I tools/taco_source/paste_mockup_stove.py <mockup.png 2752x1536> [in.webp] [out.webp] [preview.png]
Defaults: in = tools/taco_source/kitchen_front_before_stove.webp, out = public/assets/taco/background/kitchen_front.webp.
The mockup is registered to the background (same 2752 x 1536 frame). Only the stove box is replaced; the window alpha is kept.
The game no longer draws its own empty pans (TacoViews hides the idle base pan); cooking pans are still drawn over these.
"""
import sys
import numpy as np
import cv2
from PIL import Image

mock = Image.open(sys.argv[1]).convert('RGB')
SRC = sys.argv[2] if len(sys.argv) > 2 else 'tools/taco_source/kitchen_front_before_stove.webp'
DST = sys.argv[3] if len(sys.argv) > 3 else 'public/assets/taco/background/kitchen_front.webp'
PREV = sys.argv[4] if len(sys.argv) > 4 else None
base = Image.open(SRC).convert('RGBA')
assert mock.size == base.size, (mock.size, base.size)
X0, Y0, X1, Y1 = 1994, 650, 2540, 922
m = np.zeros((base.height, base.width), np.uint8)
m[Y0:Y1, X0:X1] = 255
m = cv2.GaussianBlur(m, (0, 0), 3).astype(np.float32) / 255
a = np.array(base.convert('RGB')).astype(np.float32)
b = np.array(mock).astype(np.float32)
out = Image.fromarray(np.clip(a * (1 - m[..., None]) + b * m[..., None], 0, 255).astype(np.uint8)).convert('RGBA')
out.putalpha(base.getchannel('A'))
out.save(DST, 'WEBP', quality=93, method=6)
print('saved', DST)
if PREV:
    out.convert('RGB').crop((1950, 590, 2752, 1100)).save(PREV)
