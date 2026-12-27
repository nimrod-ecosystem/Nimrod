"""The pictures in Through history (history_pictures.py): the list as it stands, and that dropping one takes its file and credit."""
import json
import tempfile
import unittest
from pathlib import Path

import history_pictures as H


class Pictures(unittest.TestCase):
    def test_every_picture_has_its_credit_license_and_item(self):
        self.assertEqual(H.problems(), [])

    def test_drop_takes_the_file_and_the_credit(self):
        out, lst = H.OUT, H.LIST
        with tempfile.TemporaryDirectory() as t:
            H.OUT, H.LIST = Path(t), Path(t) / 'pictures.json'
            try:
                for k in 'ab':
                    (H.OUT / f'{k}.jpg').write_bytes(b'x')
                H.LIST.write_text(json.dumps({'pictures': [{'key': 'a'}, {'key': 'b'}]}), encoding='utf-8')
                H.drop(['a'])
                self.assertEqual([p['key'] for p in H.read()['pictures']], ['b'])
                self.assertEqual([f.name for f in H.OUT.glob('*.jpg')], ['b.jpg'])
                with self.assertRaises(SystemExit):
                    H.drop(['nobody'])
            finally:
                H.OUT, H.LIST = out, lst


if __name__ == '__main__':
    unittest.main()
