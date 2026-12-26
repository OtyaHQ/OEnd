#!/usr/bin/env python3
"""Verified, write-once local SQL copy on an operator-controlled encrypted volume.

No network, AWS, Cloudflare, or database import. Encryption and off-host
isolation are external requirements, not provided or verified by this script.
"""
import argparse
import os
from pathlib import Path
import stat
import tempfile
from offsite_recovery import RecoveryError, TARGETS, RETIRED_ARCHIVE_TARGETS, digest_spec, require, verify_file


def private_directory(path):
    path = Path(os.path.abspath(path))
    require(path.resolve(strict=True) == path, "Symlinked directory paths are not accepted.")
    info = path.stat()
    require(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid() and not info.st_mode & 0o077,
            "Use an existing operator-owned private 0700 directory.")
    return path


def archive_name(spec):
    return f'{spec["database"]}-{spec["sha256"]}.sql'


def copy_new(source, destination, spec):
    # Stage on the destination filesystem; only a verified complete file
    # becomes visible at its final name. Link fails if that name exists.
    destination = Path(destination)
    parent = private_directory(destination.parent)
    require(not os.path.lexists(destination), "Destination already exists; no overwrite.")
    try:
        with tempfile.TemporaryDirectory(prefix=".otya-archive-", dir=parent) as temp:
            staged = Path(temp) / "archive.sql"
            verify_file(source, spec, staged)
            with staged.open("rb") as file:
                os.fsync(file.fileno())
            os.link(staged, destination)
            fd = os.open(parent, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)
    except OSError:
        raise RecoveryError("Local archive copy failed. Inspect the destination privately before retrying.") from None
    verify_file(destination, spec)


def publish(source, vault, database, sha256, size):
    spec = digest_spec(database, sha256, size)
    destination = private_directory(vault) / archive_name(spec)
    copy_new(source, destination, spec)
    return destination


def recover(vault, output, database, sha256, size):
    spec = digest_spec(database, sha256, size, allow_retired=True)
    source = private_directory(vault) / archive_name(spec)
    copy_new(source, output, spec)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="mode", required=True)
    for mode in ("publish", "recover"):
        cmd = modes.add_parser(mode)
        cmd.add_argument("--vault", required=True)
        cmd.add_argument("--database", choices=sorted(TARGETS | RETIRED_ARCHIVE_TARGETS if mode == "recover" else TARGETS), required=True)
        cmd.add_argument("--sha256", required=True)
        cmd.add_argument("--bytes", required=True, type=int)
        cmd.add_argument("--acknowledge-encrypted-volume", action="store_true", required=True)
        cmd.add_argument("--source" if mode == "publish" else "--output", required=True)
    args = parser.parse_args(argv)
    os.umask(0o077)
    try:
        values = (args.database, args.sha256, args.bytes)
        if args.mode == "publish":
            publish(args.source, args.vault, *values)
        else:
            recover(args.vault, args.output, *values)
        print("Verified local archive copy; no database import. Volume encryption is operator-managed.")
        return 0
    except (RecoveryError, OSError):
        print("Local archive rejected or unavailable; inspect private paths and expected digest before retrying.")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
