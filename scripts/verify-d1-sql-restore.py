#!/usr/bin/env python3
"""Rehearse a private SQL archive in an isolated, disposable SQLite database.
Never accepts a network destination and never prints archive contents.
"""
import os
import sqlite3
import stat
import sys
import tempfile
import time
from pathlib import Path

MAX_BYTES = 512 * 1024 * 1024

class RestoreError(Exception):
    pass

def verify_archive(path):
    path = Path(path)
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or not 0 < info.st_size <= MAX_BYTES:
        raise RestoreError("archive size or type rejected")
    with tempfile.TemporaryDirectory(prefix="otya-sql-restore-") as directory:
        db = sqlite3.connect(str(Path(directory) / "restore.sqlite"))
        try:
            db.enable_load_extension(False)
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("PRAGMA trusted_schema=OFF")
            db.execute("PRAGMA max_page_count=262144")
            db.setlimit(sqlite3.SQLITE_LIMIT_SQL_LENGTH, 16 * 1024 * 1024)
            forbidden = {sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH, sqlite3.SQLITE_CREATE_VTABLE, sqlite3.SQLITE_DROP_VTABLE}
            safe_pragmas = {"foreign_keys", "defer_foreign_keys", "application_id", "user_version", "integrity_check", "foreign_key_check"}
            def authorizer(action, arg1, arg2, database, source):
                if action in forbidden:
                    return sqlite3.SQLITE_DENY
                if action == sqlite3.SQLITE_PRAGMA and (arg1 or "").lower() not in safe_pragmas:
                    return sqlite3.SQLITE_DENY
                if action == sqlite3.SQLITE_FUNCTION and (arg2 or "").lower() in {"load_extension", "readfile", "writefile", "fts3_tokenizer"}:
                    return sqlite3.SQLITE_DENY
                return sqlite3.SQLITE_OK
            db.set_authorizer(authorizer)
            deadline = time.monotonic() + 60
            db.set_progress_handler(lambda: int(time.monotonic() > deadline), 10000)
            try:
                with path.open("r", encoding="utf-8") as archive:
                    db.executescript(archive.read(MAX_BYTES + 1))
                if db.in_transaction:
                    raise RestoreError("archive contains unfinished transaction")
                tables = db.execute("SELECT count(*) FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchone()[0]
                if tables < 1:
                    raise RestoreError("restored application schema is empty")
                if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise RestoreError("restored SQLite integrity check failed")
                if db.execute("PRAGMA foreign_key_check").fetchone() is not None:
                    raise RestoreError("restored foreign key consistency check failed")
                return tables
            except (sqlite3.Error, UnicodeError) as error:
                # Error text can contain real data; classify without echoing it.
                raise RestoreError("archive could not be restored safely") from None
        finally:
            db.close()

def main():
    if len(sys.argv) < 2:
        print("Usage: verify-d1-sql-restore.py <private archive.sql> ...", file=sys.stderr)
        return 2
    for index, path in enumerate(sys.argv[1:], 1):
        try:
            count = verify_archive(path)
        except (RestoreError, OSError):
            print(f"Archive {index}: isolated restore failed", file=sys.stderr)
            return 1
        print(f"Archive {index}: isolated SQLite integrity and foreign key checks passed ({count} tables).")
    return 0

if __name__ == "__main__":
    os.umask(0o077)
    raise SystemExit(main())
