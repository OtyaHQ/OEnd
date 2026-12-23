import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("source_release", Path(__file__).resolve().parents[1] / "scripts" / "portable_source_release.py")
kit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(kit)


class SourceKitTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.output = self.root / "out"
        self.output.mkdir(mode=0o700)
        self.clones = {}
        self.commits = {}
        for index, name in enumerate(kit.REPOS):
            repo = self.root / f"repo-{index}"
            repo.mkdir()
            self.git(repo, "init", "-q")
            (repo / "source.txt").write_text("synthetic " + name)
            self.git(repo, "add", "source.txt")
            self.git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "fixture")
            (repo / ".env").write_text("untracked synthetic secret")
            self.clones[name] = str(repo)
            self.commits[name] = self.git(repo, "rev-parse", "HEAD").strip()

    def git(self, repo, *args):
        return subprocess.check_output(["git", "-C", str(repo), *args], text=True)

    def test_create_verify_and_reject_changed_bytes(self):
        path = kit.create_kit(self.output, self.clones, self.commits)
        self.assertTrue(kit.verify_kit(path, self.commits))
        with kit.tarfile.open(path / "OEnd.tar") as archive:
            self.assertEqual(archive.getnames(), ["source.txt"])
        with (path / "OEnd.tar").open("ab") as file:
            file.write(b"modified")
        with self.assertRaisesRegex(ValueError, "size/digest"):
            kit.verify_kit(path, self.commits)

    def test_refuses_wrong_commit_and_cleans_partial_output(self):
        self.commits["Atlas-Otya"] = "main"
        with self.assertRaisesRegex(ValueError, "full lowercase"):
            kit.create_kit(self.output, self.clones, self.commits)
        self.assertEqual(list(self.output.iterdir()), [])

    def test_requires_independently_expected_commit(self):
        path = kit.create_kit(self.output, self.clones, self.commits)
        other = dict(self.commits, OEnd="0" * 40)
        with self.assertRaisesRegex(ValueError, "identity"):
            kit.verify_kit(path, other)

    def test_rejects_export_ignored_tracked_files(self):
        repo = self.clones["OEnd"]
        (Path(repo) / ".gitattributes").write_text("source.txt export-ignore\n")
        self.git(repo, "add", ".gitattributes")
        self.git(repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "export-ignore")
        self.commits["OEnd"] = self.git(repo, "rev-parse", "HEAD").strip()
        with self.assertRaisesRegex(ValueError, "omits tracked"):
            kit.create_kit(self.output, self.clones, self.commits)
        self.assertEqual(list(self.output.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
