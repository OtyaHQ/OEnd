"""Mock-only recovery tests; no provider network or real SQL data."""
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import tomllib
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import offsite_recovery as recovery


class AWS:
    def __init__(self, cfg):
        self.cfg = cfg
        self.calls = []
        self.stored = b""
        self.fail = None

    def __call__(self, service, op, args, region):
        self.calls.append((service, op, args, region))
        if op == "get-caller-identity":
            return {"Account": "000000000000" if self.fail == "account" else self.cfg["account"]}
        assert args[:4] == ["--bucket", self.cfg["bucket"], "--expected-bucket-owner", self.cfg["account"]]
        assert region == self.cfg["region"]
        if op == "get-bucket-versioning":
            return {"Status": "Suspended" if self.fail == "versioning" else "Enabled"}
        if op == "get-public-access-block":
            return {"PublicAccessBlockConfiguration": {f: self.fail != "public" for f in recovery.BLOCK_PUBLIC_FLAGS}}
        if op == "get-object-lock-configuration":
            return {"ObjectLockConfiguration": {
                "ObjectLockEnabled": "Enabled",
                "Rule": {"DefaultRetention": {"Mode": "GOVERNANCE", "Days": 30}}
                if self.fail != "lock" else {},
            }}
        if op == "put-object":
            self.stored = Path(args[args.index("--body") + 1]).read_bytes()
            assert args[args.index("--if-none-match") + 1] == "*"
            assert args[args.index("--ssekms-key-id") + 1] == self.cfg["kms_key"]
            assert args[args.index("--checksum-sha256") + 1] == self.checksum()
            return {"VersionId": "null" if self.fail == "put-version" else "version-1",
                    "ChecksumSHA256": "bad" if self.fail == "put-digest" else self.checksum()}
        if op in {"head-object", "get-object"}:
            assert args[args.index("--version-id") + 1] == "version-1"
            assert args[args.index("--checksum-mode") + 1] == "ENABLED"
            if op == "get-object":
                Path(args[-1]).write_bytes(b"X" * len(self.stored) if self.fail == "corrupt" else self.stored)
            return {"VersionId": "wrong" if self.fail == "wrong-version" else "version-1",
                    "ContentLength": len(self.stored),
                    "ChecksumSHA256": self.checksum(),
                    "ServerSideEncryption": "aws:kms",
                    "SSEKMSKeyId": "wrong" if self.fail == "kms" else self.cfg["kms_key"],
                    "ObjectLockMode": "GOVERNANCE",
                    "ObjectLockRetainUntilDate": "2000-01-01T00:00:00Z" if self.fail == "expired" else "2099-01-01T00:00:00Z"}
        raise AssertionError(op)

    def checksum(self):
        return base64.b64encode(hashlib.sha256(self.stored).digest()).decode()


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.data = b"CREATE TABLE sample(id INTEGER); INSERT INTO sample VALUES (1);"
        self.source = self.root / "export.sql"
        self.source.write_bytes(self.data)
        self.receipt = self.root / "trusted-receipt.json"
        self.output = self.root / "recovered.sql"
        self.spec = recovery.digest_spec("opoint-prod-db", hashlib.sha256(self.data).hexdigest(), len(self.data))
        self.cfg = recovery.aws_config("example-recovery-bucket", "123456789012", "eu-west-1",
                                       "arn:aws:kms:eu-west-1:123456789012:key/example")
        self.aws = AWS(self.cfg)

    def publish(self):
        return recovery.publish(self.source, self.spec, self.cfg, self.receipt, self.aws)

    def test_publish_and_independent_recover(self):
        receipt = self.publish()
        self.assertEqual(receipt["version"], "version-1")
        self.assertEqual(self.receipt.stat().st_mode & 0o777, 0o600)
        self.source.unlink()
        recovery.recover(self.receipt, self.output, self.cfg, self.aws)
        self.assertEqual(self.output.read_bytes(), self.data)
        self.assertEqual(self.output.stat().st_mode & 0o777, 0o600)
        self.assertEqual([c[1] for c in self.aws.calls],
                         ["get-caller-identity", "get-bucket-versioning", "get-public-access-block",
                          "get-object-lock-configuration", "put-object", "head-object", "get-object",
                          "get-caller-identity", "head-object", "get-object"])

    def test_unsafe_destination_never_uploads(self):
        for failure in ("account", "versioning", "public", "lock"):
            with self.subTest(failure=failure):
                self.aws = AWS(self.cfg)
                self.aws.fail = failure
                with self.assertRaises(recovery.RecoveryError):
                    self.publish()
                self.assertNotIn("put-object", [c[1] for c in self.aws.calls])
                self.assertFalse(self.receipt.exists())

    def test_wrong_source_never_calls_aws(self):
        self.source.write_bytes(b"not an approved archive")
        with self.assertRaises(recovery.RecoveryError):
            self.publish()
        self.assertEqual(self.aws.calls, [])

    def test_wrong_digest_same_size_never_calls_aws(self):
        self.source.write_bytes(b"x" * len(self.data))
        with self.assertRaises(recovery.RecoveryError):
            self.publish()
        self.assertEqual(self.aws.calls, [])

    def test_failed_upload_or_readback_never_issues_receipt(self):
        for failure in ("put-version", "put-digest", "wrong-version", "kms", "expired", "corrupt"):
            with self.subTest(failure=failure):
                self.aws = AWS(self.cfg)
                self.aws.fail = failure
                with self.assertRaises(recovery.RecoveryError):
                    self.publish()
                self.assertFalse(self.receipt.exists())

    def test_retired_archives_are_readable_but_never_new_publish_targets(self):
        old = "omy-prod-db"
        with self.assertRaises(recovery.RecoveryError):
            recovery.digest_spec(old, self.spec["sha256"], self.spec["bytes"])
        spec = recovery.digest_spec(old, self.spec["sha256"], self.spec["bytes"], allow_retired=True)
        with self.assertRaises(recovery.RecoveryError):
            recovery.publish(self.source, spec, self.cfg, self.receipt, self.aws)
        self.assertFalse(self.receipt.exists())
        self.receipt.write_text(json.dumps({
            "format": 1, **spec, **self.cfg, "key": recovery.object_key(spec),
            "version": "version-1"
        }))
        restored, version = recovery.load_receipt(self.receipt, self.cfg)
        self.assertEqual(restored, spec)
        self.assertEqual(version, "version-1")

    def test_tampered_receipt_cannot_redirect_download(self):
        self.publish()
        original = json.loads(self.receipt.read_text())
        for field, value in (("bucket", "other-bucket"), ("key", "../secret"), ("database", "unknown"), ("database", []),
                             ("kms_key", "wrong"), ("bytes", 999999999)):
            with self.subTest(field=field):
                self.receipt.write_text(json.dumps({**original, field: value}))
                before = len(self.aws.calls)
                with self.assertRaises(recovery.RecoveryError):
                    recovery.recover(self.receipt, self.output, self.cfg, self.aws)
                self.assertEqual(len(self.aws.calls), before)
                self.assertFalse(self.output.exists())

    def test_corrupt_recovery_leaves_no_output(self):
        self.publish()
        self.aws.fail = "corrupt"
        with self.assertRaises(recovery.RecoveryError):
            recovery.recover(self.receipt, self.output, self.cfg, self.aws)
        self.assertFalse(self.output.exists())

    def test_existing_local_outputs_never_overwritten(self):
        self.publish()
        before = len(self.aws.calls)
        with self.assertRaises(recovery.RecoveryError):
            self.publish()
        self.output.write_bytes(b"existing")
        with self.assertRaises(recovery.RecoveryError):
            recovery.recover(self.receipt, self.output, self.cfg, self.aws)
        self.assertEqual(self.output.read_bytes(), b"existing")
        self.assertEqual(len(self.aws.calls), before)

    def test_symlink_source_rejected(self):
        link = self.root / "alias.sql"
        link.symlink_to(self.source)
        with self.assertRaises(recovery.RecoveryError):
            recovery.publish(link, self.spec, self.cfg, self.receipt, self.aws)
        self.assertEqual(self.aws.calls, [])

    def test_target_inventory_matches_backup_config(self):
        config = Path(__file__).resolve().parents[1] / "wrangler.obackup.toml"
        names = {d["database_name"] for d in tomllib.loads(config.read_text())["d1_databases"]}
        self.assertEqual(recovery.TARGETS, names)

    @patch.object(recovery.subprocess, "run")
    def test_aws_cli_ignores_custom_endpoints_and_sanitizes_errors(self, run):
        run.return_value = subprocess.CompletedProcess([], 0, stdout="{}", stderr="")
        with patch.dict(os.environ, {"AWS_ENDPOINT_URL": "https://example.invalid"}):
            recovery.run_aws("sts", "get-caller-identity", [], "eu-west-1")
        call = run.call_args
        self.assertEqual(call.kwargs["env"]["AWS_IGNORE_CONFIGURED_ENDPOINT_URLS"], "true")
        self.assertEqual(call.kwargs["env"]["AWS_MAX_ATTEMPTS"], "1")
        self.assertNotIn("--endpoint-url", call.args[0])
        run.side_effect = subprocess.CalledProcessError(1, [], stderr="do not expose secret")
        with self.assertRaises(recovery.RecoveryError) as error:
            recovery.run_aws("sts", "get-caller-identity", [], "eu-west-1")
        self.assertNotIn("do not expose secret", str(error.exception))


if __name__ == "__main__":
    unittest.main()
