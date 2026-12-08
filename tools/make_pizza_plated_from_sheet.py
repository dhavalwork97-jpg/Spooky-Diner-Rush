"""Build public/assets/pizza/atlases/pizza_plated.webp from the owner's 3D pizza sheet (tools/pizza_source/pizza_sheet_3d.webp, 12 pizzas on green)."""
import json, os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = os.path.join(os.path.dirname(__file__), '..')
SRC = os.path.join(ROOT, 'tools/pizza_source/pizza_sheet_3d.webp')
OUT = os.path.join(ROOT, 'public/assets/pizza/atlases')
FW, FH = 359, 260          # frame (was 287x208); same 718:520 ratio the views expect
BW, BH = 309, 210          # body ellipse in the frame (was 247x168 at 287x208)
NAMES = {  # (row, col) -> frame name
    (0, 0): 'cheese', (0, 1): 'pepperoni', (0, 2): 'mushroom',
    (1, 0): 'veggie', (1, 1): 'margherita',
    (2, 0): 'supreme', (2, 1): 'hawaiian', (2, 2): 'bbq_chicken',
    (3, 0): 'white', (3, 2): 'spicy',
}

def key(rgb):
    """Only the green that is connected to the sheet border is background, so green spinach inside a pizza is kept."""
    r, g, b = [rgb[..., i].astype(float) for i in range(3)]
    d = g - np.maximum(r, b)
    lab, n = ndi.label(d > 25)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(border))
    near = ndi.binary_dilation(bg, iterations=3)
    soft = np.clip(1 - (d - 25) / 55, 0, 1)
    alpha = np.where(bg, 0, np.where(near, soft, 1.0))
    gg = np.where(near, np.minimum(g, np.maximum(r, b) + 8), g)  # despill at the edge only
    out = np.stack([r, gg, b], -1).clip(0, 255).astype(np.uint8)
    return out, (alpha * 255).astype(np.uint8)

def main():
    im = np.array(Image.open(SRC).convert('RGB'))
    rgb, alpha = key(im)
    mask = ndi.binary_opening(alpha > 128, iterations=6)
    lab, n = ndi.label(mask)
    sizes = ndi.sum(mask, lab, range(1, n + 1))
    keep = [i + 1 for i in np.argsort(sizes)[::-1][:12]]
    boxes = []
    for i in keep:
        ys, xs = np.where(lab == i)
        boxes.append((ys.min(), ys.max(), xs.min(), xs.max(), i))
    boxes.sort(key=lambda b: (b[0] + b[1]) / 2)
    rows = [sorted(boxes[r * 3:(r + 1) * 3], key=lambda b: b[2]) for r in range(4)]
    cols = 5
    names = list(NAMES.items())
    atlas = Image.new('RGBA', (cols * (FW + 4), 2 * (FH + 4)), (0, 0, 0, 0))
    frames = {}
    for k, ((r, c), name) in enumerate(names):
        y0, y1, x0, x1, i = rows[r][c]
        # dilate the component a little so the soft key edge is kept, then crop
        m = ndi.binary_dilation(lab == i, iterations=6)
        a = np.where(m, alpha, 0).astype(np.uint8)
        crop = Image.fromarray(np.dstack([rgb, a])).crop((x0 - 8, y0 - 8, x1 + 9, y1 + 9))
        bb = crop.getchannel('A').point(lambda v: 255 if v > 128 else 0).getbbox()
        crop = crop.crop(bb).resize((BW, BH), Image.LANCZOS)
        frame = Image.new('RGBA', (FW, FH), (0, 0, 0, 0))
        # soft contact shadow under the body
        sh = Image.new('L', (FW, FH), 0)
        __import__('PIL.ImageDraw', fromlist=['x']).Draw(sh).ellipse(((FW - BW) // 2 + 4, 35, (FW + BW) // 2 + 4, 35 + BH), fill=255)
        sh = sh.filter(__import__('PIL.ImageFilter', fromlist=['x']).GaussianBlur(7)).point(lambda v: int(v * 0.35))
        shadow = Image.new('RGBA', (FW, FH), (0, 0, 0, 0)); shadow.putalpha(sh)
        frame = Image.alpha_composite(frame, shadow)
        frame.alpha_composite(crop, ((FW - BW) // 2, 25))
        ax, ay = (k % cols) * (FW + 4) + 2, (k // cols) * (FH + 4) + 2
        atlas.alpha_composite(frame, (ax, ay))
        frames[name] = {'frame': {'x': ax, 'y': ay, 'w': FW, 'h': FH}, 'sourceSize': {'w': FW, 'h': FH}}
    atlas.save(os.path.join(OUT, 'pizza_plated.webp'), quality=92, method=6)
    meta = {'image': 'pizza_plated.webp', 'size': {'w': atlas.width, 'h': atlas.height}, 'bodyW': BW, 'bodyH': BH}
    json.dump({'frames': frames, 'meta': meta}, open(os.path.join(OUT, 'pizza_plated.atlas.json'), 'w'))
    print('frames', list(frames), atlas.size)

main()
