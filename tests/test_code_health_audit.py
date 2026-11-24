from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from scripts.audit_code_health import audit


class CodeHealthAuditTests(unittest.TestCase):
    def test_reports_candidates_without_modifying_files(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            alias = root / "src" / "app" / "old-page" / "page.tsx"
            alias.parent.mkdir(parents=True)
            alias.write_text("import { redirect } from 'next/navigation'\nredirect('/new')\n", encoding="utf-8")
            tombstone = root / "src" / "app" / "api" / "retired" / "route.ts"
            tombstone.parent.mkdir(parents=True)
            tombstone.write_text("return Response.json({}, { status: 410 })\n", encoding="utf-8")
            legacy = root / "scripts" / "remove-legacy-handler.sh"
            legacy.parent.mkdir(parents=True)
            legacy.write_text("#!/bin/sh\necho review\n", encoding="utf-8")
            large = root / "src" / "large.py"
            large.parent.mkdir(parents=True, exist_ok=True)
            large.write_text("value = 1\n" * 600, encoding="utf-8")
            ignored = root / "node_modules" / "ignored.js"
            ignored.parent.mkdir(parents=True)
            ignored.write_text("redirect('/x')\n", encoding="utf-8")

            tracked = (alias, tombstone, legacy, large, ignored)
            before = {path: path.read_bytes() for path in tracked}
            report = audit(root)
            after = {path: path.read_bytes() for path in tracked}

            self.assertEqual(report["counts"]["redirect_aliases"], 1)
            self.assertEqual(report["counts"]["retired_routes"], 1)
            self.assertEqual(report["counts"]["legacy_paths"], 2)
            self.assertEqual(report["counts"]["large_files"], 1)
            self.assertFalse(report["safety"]["files_modified"])
            self.assertFalse(report["safety"]["automatic_deletion_allowed"])
            self.assertEqual(before, after)

    def test_empty_repository_has_zero_counts(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            report = audit(Path(directory))
            self.assertEqual(report["files_scanned"], 0)
            self.assertTrue(all(value == 0 for value in report["counts"].values()))


if __name__ == "__main__":
    unittest.main()
