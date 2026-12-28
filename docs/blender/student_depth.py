"""How near each part of the student in the first screen's photo is, drawn by hand.

    python3 docs/blender/student_depth.py        (numpy + Pillow; Blender is not needed)

image/header_img.webp  ->  assets/glass/student-depth.webp

White is near, black is far. The stage (src/modules/stage) bends the photo by
this picture, so her face, the book and the backpack move by different amounts
when the pointer moves. Draw it again if the photo changes: the shapes below
are in the coordinates of a 683 px wide copy of the photo.
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

PHOTO, OUT = 'image/header_img.webp', 'assets/glass/student-depth.webp'
W, H = 160, 240
S = W / 683

photo = Image.open(PHOTO).convert('RGBA')
alpha = np.asarray(photo.getchannel('A').resize((W, H), Image.LANCZOS), float) / 255
inside = (alpha > 0.5).astype(float)


def filtered(layer, f):
    return np.asarray(Image.fromarray((layer * 255).astype('u1')).filter(f), float) / 255


# a soft body: the deeper inside the outline, the nearer
body, core = np.zeros((H, W)), inside.copy()
for _ in range(33):
    core = filtered(core, ImageFilter.MinFilter(3))
    body += core
depth = 0.34 + 0.26 * np.sqrt(body / 33)


def add(shape, points, amount, blur):
    """Brings one part forward (or, with a negative amount, back)."""
    global depth
    layer = Image.new('L', (W * 4, H * 4), 0)
    getattr(ImageDraw.Draw(layer), shape)([(x * S * 4, y * S * 4) for x, y in points], fill=255)
    layer = layer.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(blur))
    depth = depth + np.asarray(layer, float) / 255 * amount


add('ellipse', ((268, 110), (412, 330)), 0.16, 5)                                # face
add('ellipse', ((318, 205), (362, 262)), 0.10, 2.5)                              # nose
add('polygon', ((292, 450), (492, 482), (470, 632), (262, 618)), 0.24, 1.6)      # the book
add('ellipse', ((212, 600), (330, 720)), 0.22, 4)                                # hands
add('ellipse', ((250, 650), (470, 770)), 0.14, 8)
add('polygon', ((500, 500), (640, 560), (640, 800), (480, 800)), -0.16, 8)       # the backpack is behind
depth = np.clip(depth, 0, 1)

# carry the values at the edge outwards, or the outline tears when it moves
known, value = inside.copy(), depth * inside


def neighbours(layer):
    p = np.pad(layer, 1, mode='edge')
    return sum(p[1 + i:1 + i + H, 1 + j:1 + j + W] for i in (-1, 0, 1) for j in (-1, 0, 1))


for _ in range(40):
    total, count = neighbours(value), neighbours(known)
    fresh = (known < 0.5) & (count > 0)
    value[fresh] = (total / np.maximum(count, 1e-6))[fresh]
    known[fresh] = 1

picture = Image.fromarray((np.clip(value, 0, 1) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(1.2))
picture.convert('RGB').save(OUT, quality=90, method=6)
