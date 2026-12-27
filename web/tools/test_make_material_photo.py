"""Tests for make_material_photo.py on made-up pictures: python web/tools/test_make_material_photo.py"""
import pathlib
import sys
import tempfile
import unittest
import zipfile

import numpy as np
from PIL import Image

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import make_material_photo as M  # noqa: E402


class Photo(unittest.TestCase):
    def setUp(self):
        self.box = tempfile.TemporaryDirectory()
        self.addCleanup(self.box.cleanup)
        self.dir = pathlib.Path(self.box.name)

    def test_names(self):
        for name, kind in {'Wood049_1K-JPG_Color.jpg': 'color', 'curly_teddy_natural_diff_1k.jpg': 'color', 'Oak_BaseColor.png': 'color',
                           'Wood049_1K-JPG_Displacement.jpg': 'height', 'x_height.png': 'height', 'x_Roughness.jpg': 'rough',
                           'Wood049_1K-JPG_NormalGL.jpg': None, 'Wood049.png': None, 'Wood049_1K-JPG.blend': None}.items():
            self.assertEqual(M.which(name), kind, name)

    def make(self, *kinds):
        """Left half light, high, and smooth; right half dark, low, and rough."""
        for kind, (left, right) in {'Color': ((200, 150, 100), (100, 50, 20)), 'Height': (220, 30), 'Roughness': (60, 160)}.items():
            if kind in kinds:
                im = Image.new('RGB' if kind == 'Color' else 'L', (64, 64), left)
                im.paste(right, (32, 0, 64, 64))
                im.save(self.dir / f'made_{kind}.png')

    def squares(self, name='made'):
        a = np.asarray(Image.open(self.dir / f'{name}.webp').convert('L'), float) / 255
        self.assertEqual(a.shape, (M.SIZE, M.SIZE * 3))
        return [(q[:, 100].mean(), q[:, 400].mean()) for q in np.split(a, 3, axis=1)]

    def test_folder(self):
        self.make('Color', 'Height', 'Roughness')
        self.assertEqual(M.main([str(self.dir), 'made', '--out', str(self.dir)]), 0)
        pattern, height, shine = self.squares()
        self.assertTrue(pattern[0] < 0.1 and pattern[1] > 0.9, pattern)       # dark is the second color
        self.assertTrue(height[0] > 0.9 and height[1] < 0.1, height)
        self.assertTrue(shine[0] > 0.6 and shine[1] < 0.4, shine)             # rough is not shiny

    def test_softer(self):
        self.make('Color', 'Height')
        M.main([str(self.dir), 'made', '--out', str(self.dir), '--bumps', '0.2'])
        _, height, shine = self.squares()
        self.assertTrue(0.05 < height[0] - height[1] < 0.35, height)
        self.assertTrue(all(abs(x - 0.5) < 0.05 for x in shine), shine)       # no roughness: as the material says

    def test_zip_and_no_color(self):
        self.make('Color', 'Height')
        with zipfile.ZipFile(self.dir / 'set.zip', 'w') as z:
            for p in self.dir.glob('*.png'):
                z.write(p, p.name)
        self.assertEqual(M.main([str(self.dir / 'set.zip'), 'zipped', '--out', str(self.dir)]), 0)
        self.assertEqual(len(self.squares('zipped')), 3)
        (self.dir / 'made_Color.png').unlink()
        self.assertEqual(M.main([str(self.dir), 'none', '--out', str(self.dir)]), 1)
        self.assertFalse((self.dir / 'none.webp').exists())


if __name__ == '__main__':
    unittest.main()
