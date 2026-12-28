"""
The light the glass reflects: a photo studio painted onto a sphere (white
softboxes, blue and lavender walls, a dark floor for contrast).
    python3 docs/blender/studio.py assets/glass/studio.webp
"""
import sys, numpy as np
from PIL import Image
W, H = 512, 256
u, v = np.meshgrid((np.arange(W) + .5) / W, (np.arange(H) + .5) / H)
az, el = (u - .5) * 360, 90 - v * 180          # 0° = towards the visitor, right is positive
hexc = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]) ** 2
def ramp(x, stops):
    xs = [s[0] for s in stops]; cs = np.array([hexc(s[1]) for s in stops])
    return np.stack([np.interp(x, xs, cs[:, k]) for k in range(3)], -1)
img = ramp(el, [(-90, '#16236b'), (-45, '#2743b8'), (-12, '#5d7df2'), (8, '#a9bdff'), (40, '#dfe7ff'), (90, '#ffffff')])
side = ramp(az, [(-180, '#7f8cff'), (-90, '#3f7bff'), (0, '#ffffff'), (90, '#8b62ea'), (180, '#7f8cff')])
img = img * (.45 + .75 * side)
def card(a, e, w, h, soft, col, power):
    global img
    d = (az - a + 180) % 360 - 180
    m = np.clip((w / 2 - np.abs(d * np.cos(np.radians(e)))) / soft + .5, 0, 1) * np.clip((h / 2 - np.abs(el - e)) / soft + .5, 0, 1)
    m = (m * m * (3 - 2 * m))[..., None]
    img = img * (1 - m) + hexc(col) * power * m
card(-46, -2, 20, 120, 8, '#16268a', .55)       # dark flags: they draw the edges
card(38, 0, 16, 110, 8, '#2a1f86', .55)
card(-6, 54, 84, 30, 7, '#ffffff', 4.0)         # overhead softbox
card(-80, 8, 24, 92, 7, '#ffffff', 3.4)         # tall strip on the left
card(66, 14, 11, 84, 5, '#f3edff', 3.2)         # thin strip on the right
card(118, -8, 40, 50, 14, '#9b5de5', 1.6)       # violet wall behind right
card(-140, -4, 44, 60, 16, '#38b2ff', 1.5)      # sky-blue wall behind left
card(180, 30, 60, 26, 10, '#ffffff', 2.2)       # a window behind
card(4, -58, 60, 20, 12, '#7fa2ff', 1.3)        # bounce from the floor
s = np.sqrt(np.clip(img / 4, 0, 1))             # decoded as 4·s² in the shader
Image.fromarray((s * 255 + .5).astype('u1')).save(sys.argv[1], quality=92, method=6)
Image.fromarray((np.clip(np.sqrt(np.clip(img, 0, 1)), 0, 1) * 255).astype('u1')).resize((1024, 512)).save(sys.argv[2]) if len(sys.argv) > 2 else None
