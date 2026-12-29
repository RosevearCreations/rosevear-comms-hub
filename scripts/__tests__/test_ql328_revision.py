"""Run via python3 scripts/__tests__/test_ql328_revision.py without network."""
import os
import runpy
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

verify = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'ql328-public-asset-parity.py'))['verify']


class WorkerParity(unittest.TestCase):
    def check_release(self, revisions, corrupt=False):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            (root / 'assets').mkdir()
            index = '/assets/index-example.js /assets/index-example.css'
            (root / 'index.html').write_text(index)
            for name in index.split():
                (root / name[1:]).write_bytes(b'expected')

            def download(path):
                if path == '/':
                    return index.encode()
                if path == '/build432-source-commit.json':
                    return ('{"commit":"' + revisions.pop(0) + '"}').encode()
                return b'corrupt' if corrupt else b'expected'

            with patch.dict(verify.__globals__, DIST=root, download=download), \
                    patch.dict(os.environ, GITHUB_SHA='a'*40), patch('time.sleep'), patch('builtins.print'):
                verify()
            self.assertEqual(revisions, [])

    def test_exact(self):
        self.check_release(['a'*40]*2)

    def test_stale_invalid_or_changing_revision(self):
        for sequence in [['b'*40], ['bad'], ['0'*40], ['a'*40, 'b'*40]]:
            with self.subTest(sequence=sequence), self.assertRaises(SystemExit):
                self.check_release(sequence*15)

    def test_corrupt_assets(self):
        with self.assertRaises(SystemExit):
            self.check_release(['a'*40]*15, corrupt=True)


if __name__ == '__main__':
    unittest.main()
