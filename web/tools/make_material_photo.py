"""make_material_photo.py - a material from a library (or baked in Blender) made into the one small file the site uses (row 2.834).

Libraries such as ambientCG and Poly Haven, and Blender's own bake, give a material as a set of pictures: its color, its height
(also called displacement), and its roughness. materials.js wants three gray squares side by side: how much of the second color,
how high, and how shiny. This makes one from the other. Give it a folder, or a zip as the libraries send it:

    python web/tools/make_material_photo.py E:/nimrod_downloads/material_photos/Wood049/Wood049_1K-JPG.zip oak

It writes web/client/design-assets/materials/oak.webp and says the material's own two colors. Say `photo: 'oak.webp'` in
materials.js, and put its source and license in ATTRIBUTIONS.md BEFORE committing it.

Left behind, on purpose: the normal map (the height already gives the bumps), the shadow map, and all but two of the colors.
"""
import argparse
import io
import pathlib
import re
import sys
import zipfile

import numpy as np
from PIL import Image

OUT = pathlib.Path(__file__).resolve().parents[1] / 'client' / 'design-assets' / 'materials'
SIZE = 512          # materials.js PHOTO_SIZE: scene3d.js keeps every tile of a scene at one size
QUALITY = 60          # of 100. Beside 82 the six look the same on the page, at two thirds of the size (looked at 2026-12-26)
# The endings the libraries and Blender use, by what the picture is.
KINDS = {
    'color': r'colou?r|base_?colou?r|albedo|diff(use)?|col',
    'height': r'disp(lacement)?|height|bump',
    'rough': r'rough(ness)?',
}
PICTURE = re.compile(r'\.(jpe?g|png|webp|tiff?)$', re.I)


def which(name: str):
    """'color', 'height', 'rough', or None for a picture this has no use for."""
    if not PICTURE.search(name):
        return None
    words = re.split(r'[_\-. ]+', PICTURE.sub('', pathlib.PurePosixPath(name).name).lower())
    for word in reversed(words):                       # the kind is near the end: brown_rough_wood_diff_1k is a color
        for kind, ends in KINDS.items():
            if re.fullmatch(ends, word):
                return kind
    return None


def pictures(source: pathlib.Path) -> dict:
    """{ kind: an open picture } from a folder or a zip. The first of each kind counts."""
    found = {}
    if source.is_dir():
        names = [(p.name, p.read_bytes) for p in sorted(source.iterdir()) if p.is_file()]
    else:
        z = zipfile.ZipFile(source)
        names = [(n, lambda n=n: z.read(n)) for n in sorted(z.namelist())]
    for name, read in names:
        kind = which(name)
        if kind and kind not in found:
            found[kind] = Image.open(io.BytesIO(read()))
    return found


def gray(picture) -> np.ndarray:
    """0 to 1. A 16-bit height picture keeps its range, which Pillow's own change to gray would cut off."""
    a = np.asarray(picture.convert('F') if picture.mode.startswith('I') else picture.convert('L'), dtype=float)
    return a / (65535.0 if a.max() > 255 else 255.0)


def spread(a: np.ndarray) -> np.ndarray:
    """Stretched to use the whole range. The darkest and lightest 2% may run over, so one odd dot does not flatten the rest."""
    lo, hi = np.percentile(a, [2, 98])
    return np.clip((a - lo) / (hi - lo), 0, 1) if hi - lo > 1e-6 else np.zeros_like(a)


def strip(found: dict, bumps: float = 1):
    """(the picture, the main color, the second color). A set with no height is flat, and with no roughness evenly shiny."""
    rgb = np.asarray(found['color'].convert('RGB').resize((SIZE, SIZE), Image.LANCZOS), dtype=float)
    light = rgb @ np.array([0.2126, 0.7152, 0.0722])
    dark = 1 - spread(light)
    square = lambda k: np.asarray(Image.fromarray(gray(found[k]).astype('float32')).resize((SIZE, SIZE), Image.LANCZOS))
    high = spread(square('height')) if 'height' in found else np.zeros_like(dark)
    high = high.mean() + bumps * (high - high.mean())
    shine = np.full_like(dark, 0.5)
    if 'rough' in found:
        r = square('rough')
        shine = np.clip(0.5 + r.mean() - r, 0, 1)      # half is "as the material says", and rough is the other way round
    ends = [rgb[dark <= np.percentile(dark, 20)].mean(0), rgb[dark >= np.percentile(dark, 80)].mean(0)]
    three = np.concatenate([dark, high, shine], axis=1)
    return Image.fromarray(np.uint8(np.round(three * 255))), *('#%02x%02x%02x' % tuple(int(round(c)) for c in e) for e in ends)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Make a material's pictures into the one file materials.js uses.")
    ap.add_argument('source', type=pathlib.Path, help='a folder of pictures, or the zip a library sends')
    ap.add_argument('name', help="the material's name in materials.js, such as oak")
    ap.add_argument('--bumps', type=float, default=1, help='less than 1 for a smooth thing: a height picture is stretched to its whole '
                    'range whatever it is of, so the scratches on steel come out as deep as the gaps in gravel')
    ap.add_argument('--out', type=pathlib.Path, default=OUT)
    a = ap.parse_args(argv)
    if not re.fullmatch(r'[a-z][a-z0-9_]*', a.name):
        print('the name is lowercase letters, numbers, and _')
        return 2
    found = pictures(a.source)
    if 'color' not in found:
        print(f'{a.source}: no color picture (its name should end in Color, BaseColor, Albedo, or diff)')
        return 1
    picture, one, two = strip(found, min(1, max(0, a.bumps)))
    a.out.mkdir(parents=True, exist_ok=True)
    to = a.out / f'{a.name}.webp'
    picture.save(to, quality=QUALITY, method=6)
    missing = [k for k in KINDS if k not in found]
    print(f"{to.name}: {to.stat().st_size // 1024} KB, its own colors {one} and {two}" + (f"; no {' or '.join(missing)} picture" if missing else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main())
