"""Rebuild public/assets/pizza/atlases/pizza_icons.webp (order-bubble icons) from the 3D plated pizzas, so bubbles show the same art as the plates.
The atlas JSON is left as it is: every icon is drawn inside the same frame rectangle as before."""
import json, os
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..')
A = os.path.join(ROOT, 'public/assets/pizza/atlases')

def main():
    plated = Image.open(os.path.join(A, 'pizza_plated.webp')).convert('RGBA')
    pj = json.load(open(os.path.join(A, 'pizza_plated.atlas.json')))['frames']
    icons = json.load(open(os.path.join(A, 'pizza_icons.atlas.json')))
    out = Image.new('RGBA', (icons['meta']['size']['w'], icons['meta']['size']['h']), (0, 0, 0, 0))
    for name, f in icons['frames'].items():
        r = pj[name]['frame']
        pic = plated.crop((r['x'], r['y'], r['x'] + r['w'], r['y'] + r['h']))
        bb = pic.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
        pic = pic.crop(bb)
        fw, fh = f['frame']['w'], f['frame']['h']
        k = min((fw - 4) / pic.width, (fh - 4) / pic.height)
        pic = pic.resize((max(1, round(pic.width * k)), max(1, round(pic.height * k))), Image.LANCZOS)
        out.paste(pic, (f['frame']['x'] + (fw - pic.width) // 2, f['frame']['y'] + (fh - pic.height) // 2), pic)
    out.save(os.path.join(A, 'pizza_icons.webp'), quality=92, method=6)

if __name__ == '__main__':
    main()
