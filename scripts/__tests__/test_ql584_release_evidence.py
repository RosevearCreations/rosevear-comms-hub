import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("release", Path(__file__).resolve().parents[1] / "ql584-release-evidence.py")
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


class ReleaseEvidence(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.expected, self.rollback = "a"*40, "b"*40
        for p in release.INPUTS:
            self.write(p, "fixture")
        self.write("app/dist/index.html", '<script src="/assets/index-abc.js"></script><link href="/assets/index-def.css">')
        self.write("app/dist/assets/index-abc.js", "js")
        self.write("app/dist/assets/index-def.css", "css")
        self.write("app/dist/build432-source-commit.json", '{"commit":"' + self.expected + '"}')

    def write(self, name, value):
        p = self.root / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(value)

    def capture(self):
        return release.manifest(self.root, self.expected, self.rollback)

    def test_deterministic_offline(self):
        a = self.capture()
        self.assertEqual(a, self.capture())
        self.assertFalse(a["production_verified"])
        self.assertEqual(len(a["inputs"]["package-lock.json"]), 64)

    def test_changed_bytes_change_hash(self):
        a = self.capture()
        self.write("app/dist/assets/index-abc.js", "different")
        self.assertNotEqual(a["assets"], self.capture()["assets"])

    def test_wrong_revision(self):
        self.write("app/dist/build432-source-commit.json", '{"commit":"' + self.rollback + '"}')
        with self.assertRaises(ValueError):
            self.capture()

    def test_missing_asset(self):
        (self.root / "app/dist/assets/index-abc.js").unlink()
        with self.assertRaises(ValueError):
            self.capture()

    def test_missing_lock(self):
        (self.root / "app/package-lock.json").unlink()
        with self.assertRaises(ValueError):
            self.capture()

    def test_missing_root_lock(self):
        (self.root / "package-lock.json").unlink()
        with self.assertRaises(ValueError):
            self.capture()

    def test_rollback_invalid(self):
        self.rollback = self.expected
        with self.assertRaises(ValueError):
            self.capture()

    def test_symlink_escape(self):
        p = self.root / "app/dist/assets/index-abc.js"
        p.unlink()
        p.symlink_to(__file__)
        with self.assertRaises(ValueError):
            self.capture()

    def test_wrong_asset_count(self):
        self.write("app/dist/index.html", "/assets/index-abc.js")
        with self.assertRaises(ValueError):
            self.capture()


    def fetch_fixture(self, name, limit):
        return (self.root / "app/dist" / name).read_bytes()

    def test_public_bytes_match_never_certifies_production(self):
        result = release.compare_public(self.root, self.capture(), self.fetch_fixture)
        self.assertEqual(result["state"], "PUBLIC_BYTES_MATCH")
        self.assertFalse(result["production_verified"])
        self.assertFalse(result["rollback_verified"])

    def test_stale_public_marker_denied(self):
        def fetch(name, limit):
            if name == "build432-source-commit.json":
                return ('{"commit":"' + self.rollback + '"}').encode()
            return self.fetch_fixture(name, limit)
        with self.assertRaisesRegex(ValueError, "public release mismatch"):
            release.compare_public(self.root, self.capture(), fetch)

    def test_revision_changes_during_observation(self):
        counts = []
        def fetch(name, limit):
            if name == "build432-source-commit.json":
                counts.append(name)
                if len(counts) == 2:
                    return b"stale"
            return self.fetch_fixture(name, limit)
        with self.assertRaisesRegex(ValueError, "public release mismatch"):
            release.compare_public(self.root, self.capture(), fetch)

    def test_forged_local_claim_denied(self):
        capture = self.capture()
        capture["production_verified"] = True
        with self.assertRaisesRegex(ValueError, "local release changed"):
            release.compare_public(self.root, capture, self.fetch_fixture)

    def test_public_asset_tamper_denied(self):
        def fetch(name, limit):
            return b"xx" if name.endswith(".js") else self.fetch_fixture(name, limit)
        with self.assertRaisesRegex(ValueError, "public release mismatch"):
            release.compare_public(self.root, self.capture(), fetch)

    def test_unexpected_url_denied_before_network(self):
        for path in ["https://untrusted.invalid", "../index.html", "assets/index-abc.js?x=1"]:
            with self.assertRaisesRegex(ValueError, "unexpected public path"):
                release.fetch_public(path, 100)

    def test_local_release_changes_during_observation(self):
        def fetch(name, limit):
            self.write("app/package-lock.json", "changed")
            return self.fetch_fixture(name, limit)
        with self.assertRaisesRegex(ValueError, "local release changed during"):
            release.compare_public(self.root, self.capture(), fetch)


if __name__ == "__main__":
    unittest.main()


