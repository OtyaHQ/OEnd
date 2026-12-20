"""Verify every imported file matches its recorded snapshot; run before cutover."""
import hashlib
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / "docs/repository-imports.json").read_text())
for record in manifest["imports"]:
    prefix = root / record["destination"]
    bad = []
    for name, expected in record["files"].items():
        path = prefix / name
        expected = record.get("patches", {}).get(name, {}).get("destinationSha256", expected)
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != expected:
            bad.append(name)
    if bad:
        raise SystemExit(f"Import mismatch in {record['repository']}: {bad}")
    print(f"Verified {record['repository']} at {record['commit']}: {len(record['files'])} files ({len(record.get('patches', {}))} documented patches)")
