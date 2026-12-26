#!/usr/bin/env python3
"""Publish and recover verified SQL snapshots using an independent AWS account.

No Cloudflare credentials, database connection, package installation, or deploy
is required. All remote operations are explicit CLI invocations by an operator.
"""
import argparse
import base64
import datetime as dt
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile

MAX_BYTES = 512 * 1024 * 1024
TARGETS = frozenset({
    "otya-end-db", "otya-id-db", "o-prod-db", "opoint-prod-db",
    "otya-store-db", "otya-auth-db",
})
RETIRED_ARCHIVE_TARGETS = frozenset({"omy-prod-db", "omy-play-prod-db"})
BLOCK_PUBLIC_FLAGS = (
    "BlockPublicAcls", "IgnorePublicAcls", "BlockPublicPolicy", "RestrictPublicBuckets",
)
PREFIX = "otya-recovery/v1/sql/"


class RecoveryError(Exception):
    """Sanitized operator error; never includes SQL rows or provider responses."""


def require(condition, message):
    if not condition:
        raise RecoveryError(message)


def digest_spec(database, sha256, size, *, allow_retired=False):
    allowed = TARGETS | RETIRED_ARCHIVE_TARGETS if allow_retired else TARGETS
    require(isinstance(database, str) and database in allowed, "Unknown database target.")
    require(isinstance(sha256, str) and re.fullmatch(r"[0-9a-f]{64}", sha256), "Invalid SHA-256.")
    require(type(size) is int and 0 < size <= MAX_BYTES, "Invalid archive size.")
    return {"database": database, "sha256": sha256, "bytes": size}


def aws_config(bucket, account, region, kms_key):
    require(isinstance(bucket, str) and re.fullmatch(r"[a-z0-9][a-z0-9-]{1,61}[a-z0-9]", bucket),
            "Use a general-purpose AWS bucket name without dots.")
    require(isinstance(account, str) and re.fullmatch(r"[0-9]{12}", account), "Invalid backup account ID.")
    require(isinstance(region, str) and re.fullmatch(r"[a-z]{2}(?:-[a-z0-9]+)+-[0-9]+", region),
            "Invalid AWS region.")
    require(isinstance(kms_key, str) and re.fullmatch(
        rf"arn:aws:kms:{re.escape(region)}:{re.escape(account)}:key/[a-zA-Z0-9-]+", kms_key
    ), "Use the recovery account's regional customer-managed KMS key ARN.")
    return {"bucket": bucket, "account": account, "region": region, "kms_key": kms_key}


def checksum_b64(spec):
    return base64.b64encode(bytes.fromhex(spec["sha256"])).decode("ascii")


def object_key(spec):
    return f'{PREFIX}{spec["database"]}/{spec["sha256"]}.sql'


def verify_file(path, spec, staged=None):
    """Hash a bounded regular file, optionally copying to a private staging file."""
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0)
    try:
        with os.fdopen(os.open(path, flags), "rb") as src:
            info = os.fstat(src.fileno())
            require(stat.S_ISREG(info.st_mode) and info.st_size == spec["bytes"],
                    "Archive is not a regular file of the expected size.")
            hash_value = hashlib.sha256()
            total = 0
            dst = open(staged, "xb") if staged is not None else None
            try:
                if dst:
                    os.fchmod(dst.fileno(), 0o600)
                while block := src.read(1024 * 1024):
                    total += len(block)
                    require(total <= spec["bytes"], "Archive exceeded expected size.")
                    hash_value.update(block)
                    if dst:
                        dst.write(block)
            finally:
                if dst:
                    dst.close()
            require(total == spec["bytes"] and hmac.compare_digest(hash_value.hexdigest(), spec["sha256"]),
                    "Archive checksum or byte count mismatch.")
    except OSError:
        raise RecoveryError("Could not read or stage the local archive.") from None


def run_aws(service, operation, args, region):
    """No shell, custom endpoint, automatic prompting, or raw provider output."""
    env = dict(os.environ)
    env["AWS_IGNORE_CONFIGURED_ENDPOINT_URLS"] = "true"
    env["AWS_PAGER"] = ""
    env["AWS_CLI_AUTO_PROMPT"] = "off"
    env["AWS_MAX_ATTEMPTS"] = "1"
    try:
        output = subprocess.run(
            ["aws", service, operation, *args, "--region", region, "--output", "json", "--no-cli-pager"],
            env=env, capture_output=True, check=True, timeout=1800, text=True,
        )
        value = json.loads(output.stdout)
        require(isinstance(value, dict), "AWS returned unexpected metadata.")
        return value
    except (OSError, subprocess.SubprocessError, ValueError):
        raise RecoveryError(f"AWS {operation} failed; inspect privately before retrying.") from None


def aws_call(run, cfg, operation, args=()):
    return run("s3api", operation, [
        "--bucket", cfg["bucket"], "--expected-bucket-owner", cfg["account"], *args
    ], cfg["region"])


def assert_account(run, cfg):
    identity = run("sts", "get-caller-identity", [], cfg["region"])
    require(identity.get("Account") == cfg["account"], "AWS identity is not in the recovery account.")


def preflight(run, cfg):
    assert_account(run, cfg)
    require(aws_call(run, cfg, "get-bucket-versioning").get("Status") == "Enabled",
            "Recovery bucket must have versioning enabled.")
    public = aws_call(run, cfg, "get-public-access-block").get("PublicAccessBlockConfiguration", {})
    require(all(public.get(flag) is True for flag in BLOCK_PUBLIC_FLAGS),
            "All four bucket public-access blocks must be enabled.")
    lock = aws_call(run, cfg, "get-object-lock-configuration").get("ObjectLockConfiguration", {})
    retention = lock.get("Rule", {}).get("DefaultRetention", {})
    require(lock.get("ObjectLockEnabled") == "Enabled" and retention.get("Mode") in {"GOVERNANCE", "COMPLIANCE"}
            and any(type(retention.get(unit)) is int and retention[unit] > 0 for unit in ("Days", "Years")),
            "Recovery bucket needs an approved default Object Lock retention policy.")


def write_exclusive(path, content):
    try:
        with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as stream:
            stream.write(content)
    except OSError:
        raise RecoveryError("Could not write new local receipt; never overwrite an existing file.") from None


def validate_version(version):
    require(isinstance(version, str) and version not in {"", "null"} and len(version) <= 1024
            and not any(ord(char) < 32 for char in version), "AWS returned no usable object version.")
    return version


def check_object(metadata, cfg, spec, version, require_lock=False):
    require(metadata.get("VersionId") == version, "Object version mismatch.")
    require(metadata.get("ContentLength") == spec["bytes"], "Object length mismatch.")
    require(metadata.get("ChecksumSHA256") == checksum_b64(spec), "Object checksum metadata mismatch.")
    require(metadata.get("ServerSideEncryption") == "aws:kms"
            and metadata.get("SSEKMSKeyId") == cfg["kms_key"], "Object encryption key mismatch.")
    if require_lock:
        require(metadata.get("ObjectLockMode") in {"GOVERNANCE", "COMPLIANCE"},
                "Published object has no retention mode.")
        try:
            until = dt.datetime.fromisoformat(metadata["ObjectLockRetainUntilDate"].replace("Z", "+00:00"))
            require(until > dt.datetime.now(dt.timezone.utc), "Object retention expired.")
        except (KeyError, TypeError, ValueError, AttributeError):
            raise RecoveryError("Object retention date unavailable.") from None


def download(run, cfg, spec, version, destination, require_lock=False):
    head = aws_call(run, cfg, "head-object", [
        "--key", object_key(spec), "--version-id", version, "--checksum-mode", "ENABLED",
    ])
    check_object(head, cfg, spec, version, require_lock)
    metadata = aws_call(run, cfg, "get-object", [
        "--key", object_key(spec), "--version-id", version, "--checksum-mode", "ENABLED",
        str(destination),
    ])
    check_object(metadata, cfg, spec, version, require_lock)
    verify_file(destination, spec)


def publish(source, spec, cfg, receipt_path, run=run_aws):
    require(isinstance(spec, dict), "Invalid archive specification.")
    spec = digest_spec(spec.get("database"), spec.get("sha256"), spec.get("bytes"))
    require(not os.path.lexists(receipt_path), "Receipt path already exists.")
    require(Path(receipt_path).parent.is_dir(), "Receipt parent directory does not exist.")
    # Snapshot source into a private directory so it cannot change after hashing.
    with tempfile.TemporaryDirectory(prefix="otya-offsite-") as tmp:
        staged = Path(tmp) / "archive.sql"
        verify_file(source, spec, staged)
        preflight(run, cfg)
        result = aws_call(run, cfg, "put-object", [
            "--key", object_key(spec), "--body", str(staged),
            "--content-type", "application/sql", "--if-none-match", "*",
            "--checksum-algorithm", "SHA256", "--checksum-sha256", checksum_b64(spec),
            "--server-side-encryption", "aws:kms", "--ssekms-key-id", cfg["kms_key"],
        ])
        version = validate_version(result.get("VersionId"))
        require(result.get("ChecksumSHA256") == checksum_b64(spec), "Upload checksum not confirmed.")
        download(run, cfg, spec, version, Path(tmp) / "verified.sql", require_lock=True)
        receipt = {"format": 1, **spec, **cfg, "key": object_key(spec), "version": version,
                   "verified_at": dt.datetime.now(dt.timezone.utc).isoformat()}
        write_exclusive(receipt_path, (json.dumps(receipt, indent=2) + "\n").encode())
        return receipt


def load_receipt(path, cfg):
    try:
        with open(path, "rb") as stream:
            raw = stream.read(16385)
        require(len(raw) <= 16384, "Receipt exceeds size limit.")
        receipt = json.loads(raw)
        require(isinstance(receipt, dict) and receipt.get("format") == 1, "Unsupported receipt format.")
        spec = digest_spec(receipt.get("database"), receipt.get("sha256"), receipt.get("bytes"), allow_retired=True)
        require(all(receipt.get(k) == v for k, v in cfg.items()), "Receipt does not match approved AWS destination.")
        require(receipt.get("key") == object_key(spec), "Receipt object key mismatch.")
        version = validate_version(receipt.get("version"))
        return spec, version
    except (OSError, UnicodeError, ValueError):
        raise RecoveryError("Invalid or unreadable receipt.") from None


def recover(receipt_path, output, cfg, run=run_aws):
    spec, version = load_receipt(receipt_path, cfg)
    output = Path(output)
    require(not os.path.lexists(output), "Recovery output already exists.")
    assert_account(run, cfg)
    try:
        # Stage within the output filesystem; hard-link atomically without overwrite.
        with tempfile.TemporaryDirectory(prefix=".otya-recovery-", dir=output.parent) as tmp:
            staged = Path(tmp) / "archive.sql"
            download(run, cfg, spec, version, staged)
            staged.chmod(0o600)
            os.link(staged, output)
    except OSError:
        raise RecoveryError("Could not create new verified recovery file.") from None
    return spec


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="mode", required=True)
    for label in ("publish", "recover"):
        cmd = modes.add_parser(label)
        for arg in ("bucket", "account", "region", "kms-key", "receipt"):
            cmd.add_argument("--" + arg, required=True)
        if label == "publish":
            cmd.add_argument("--source", required=True)
            cmd.add_argument("--database", required=True, choices=sorted(TARGETS))
            cmd.add_argument("--sha256", required=True)
            cmd.add_argument("--bytes", required=True, type=int)
        else:
            cmd.add_argument("--output", required=True)
    args = parser.parse_args(argv)
    os.umask(0o077)
    try:
        cfg = aws_config(args.bucket, args.account, args.region, args.kms_key)
        if args.mode == "publish":
            spec = digest_spec(args.database, args.sha256, args.bytes)
            publish(args.source, spec, cfg, args.receipt)
            print("Verified retention-protected offsite SQL copy; retain the receipt independently. Not a restore certification.")
        else:
            recover(args.receipt, args.output, cfg)
            print("Verified local SQL archive recovered. No database import or production change performed.")
        return 0
    except RecoveryError as exc:
        print(f"Offsite recovery: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
