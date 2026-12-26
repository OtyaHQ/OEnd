import hashlib
from pathlib import Path
import sys
import tempfile
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from local_recovery_archive import publish, recover
from offsite_recovery import RecoveryError


class LocalRecoveryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.vault = self.root / "vault"
        self.vault.mkdir(mode=0o700)
        self.source = self.root / "source.sql"
        self.payload = b"CREATE TABLE synthetic(id INTEGER);"
        self.source.write_bytes(self.payload)
        self.args = ("otya-id-db", hashlib.sha256(self.payload).hexdigest(), len(self.payload))
        self.output = self.root / "restored.sql"

    def test_copy_and_recover_without_network_or_overwrite(self):
        stored = publish(self.source, self.vault, *self.args)
        self.assertEqual(stored.read_bytes(), self.payload)
        self.assertEqual(stored.stat().st_mode & 0o777, 0o600)
        with self.assertRaises(RecoveryError):
            publish(self.source, self.vault, *self.args)
        self.source.unlink()
        recover(self.vault, self.output, *self.args)
        self.assertEqual(self.output.read_bytes(), self.payload)
        with self.assertRaises(RecoveryError):
            recover(self.vault, self.output, *self.args)

    def test_retired_archives_can_be_recovered_but_not_published(self):
        database = "omy-play-prod-db"
        args = (database, self.args[1], self.args[2])
        with self.assertRaises(RecoveryError):
            publish(self.source, self.vault, *args)
        stored = self.vault / f"{database}-{self.args[1]}.sql"
        stored.write_bytes(self.payload)
        stored.chmod(0o600)
        recover(self.vault, self.output, *args)
        self.assertEqual(self.output.read_bytes(), self.payload)

    def test_corruption_leaves_no_recovered_output(self):
        stored = publish(self.source, self.vault, *self.args)
        stored.write_bytes(b"x" * len(self.payload))
        with self.assertRaises(RecoveryError):
            recover(self.vault, self.output, *self.args)
        self.assertFalse(self.output.exists())

    def test_insecure_vault_and_symlink_refused(self):
        self.vault.chmod(0o755)
        with self.assertRaises(RecoveryError):
            publish(self.source, self.vault, *self.args)
        self.vault.chmod(0o700)
        alias = self.root / "alias"
        alias.symlink_to(self.vault, target_is_directory=True)
        with self.assertRaises(RecoveryError):
            publish(self.source, alias, *self.args)
        alias.unlink()
        alias.symlink_to(self.source)
        with self.assertRaises(RecoveryError):
            publish(alias, self.vault, *self.args)

    def test_wrong_digest_never_creates_archive(self):
        with self.assertRaises(RecoveryError):
            publish(self.source, self.vault, self.args[0], "0" * 64, self.args[2])
        self.assertEqual(list(self.vault.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
