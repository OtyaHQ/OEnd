#!/usr/bin/env python3
"""Read-only code-health inventory. This tool never edits or deletes files."""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

EXCLUDED = {".git", ".next", ".open-next", ".venv", "__pycache__", "build", "coverage", "dist", "node_modules", "vendor"}
SUFFIXES = {".cjs", ".css", ".html", ".js", ".jsx", ".mjs", ".py", ".scss", ".sh", ".toml", ".ts", ".tsx", ".yaml", ".yml"}
LOCKS = {"package-lock.json", "pnpm-lock.yaml", "yarn.lock", "uv.lock"}
REDIRECT = re.compile(r"\b(?:permanentRedirect|redirect)\s*\(")
GONE = re.compile(r"\b410\b|\bstatus\s*:\s*Gone\b", re.I)
LEGACY = re.compile(r"(?:^|[-_/.])(legacy|deprecated|retired|rollback|obsolete)(?:$|[-_/.])", re.I)
MARKER = re.compile(r"\b(TODO|FIXME|XXX|HACK)\b")
MAX_ROWS = 60


def audit(root: Path) -> dict:
    rows = {"redirect_aliases": [], "retired_routes": [], "legacy_paths": [], "large_files": [], "maintenance_markers": []}
    scanned = 0
    for path in root.rglob("*"):
        if not path.is_file() or path.name in LOCKS:
            continue
        relative = path.relative_to(root)
        if any(part in EXCLUDED for part in relative.parts) or path.suffix.lower() not in SUFFIXES:
            continue
        scanned += 1
        try:
            size = path.stat().st_size
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        lines = text.splitlines()
        name = relative.as_posix()

        if path.name.startswith("page.") and size <= 360 and REDIRECT.search(text):
            rows["redirect_aliases"].append({"path": name, "bytes": size, "action": "Check links and traffic before removal; likely a compatibility redirect."})
        if GONE.search(text) and ("/api/" in f"/{name}" or path.name.startswith("route.")):
            rows["retired_routes"].append({"path": name, "bytes": size, "action": "Keep until clients have migrated; confirm with request logs."})
        if LEGACY.search(name):
            rows["legacy_paths"].append({"path": name, "bytes": size, "action": "Trace imports, workflow references, routes and bindings before change."})
        if size >= 18000 or len(lines) >= 550:
            rows["large_files"].append({"path": name, "bytes": size, "lines": len(lines), "action": "Consider extracting cohesive modules while preserving contracts and tests."})

        for number, line in enumerate(lines, 1):
            if not re.match(r"\s*(?:#|//|/\*|\*)", line):
                continue
            for match in MARKER.finditer(line):
                if len(rows["maintenance_markers"]) < MAX_ROWS:
                    rows["maintenance_markers"].append({"path": name, "line": number, "marker": match.group(1)})

    for values in rows.values():
        values.sort(key=lambda item: (item["path"], item.get("line", 0)))
    counts = {key: len(values) for key, values in rows.items()}
    return {
        "schema_version": 1,
        "mode": "read-only",
        "files_scanned": scanned,
        "counts": counts,
        **{key: values[:MAX_ROWS] for key, values in rows.items()},
        "safety": {"files_modified": False, "files_deleted": False, "automatic_deletion_allowed": False},
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd())
    parser.add_argument("--format", choices=("text", "json"), default="text")
    args = parser.parse_args()
    if not args.root.is_dir():
        parser.error(f"not a directory: {args.root}")
    report = audit(args.root.resolve())
    if args.format == "json":
        print(json.dumps(report, indent=2, sort_keys=True))
    else:
        print("Otya code-health audit (read-only)")
        print(f"Files scanned: {report['files_scanned']}")
        for key, count in report["counts"].items():
            print(f"{key.replace('_', ' ').title()}: {count}")
        print("No files were changed or deleted. Review references and traffic before cleanup.")
        for key in ("large_files", "legacy_paths", "redirect_aliases", "retired_routes"):
            if report[key]:
                print(f"\n{key.replace('_', ' ').title()}:")
                for item in report[key][:20]:
                    print(f"- {item['path']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
