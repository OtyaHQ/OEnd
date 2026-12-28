import io
import os
import unittest
from contextlib import redirect_stdout, redirect_stderr
from unittest.mock import patch
from scripts import verify_cloud_integration as preflight
from scripts.verify_cloud_integration import GCP, FIREBASE, TARGETS, LEGACY_TARGETS, VerificationError, verify
from urllib.parse import quote


class CloudPreflightTest(unittest.TestCase):
    def setUp(self):
        self.responses = {GCP + "433947905280": {
            "name": "projects/433947905280", "projectId": "otya-hq", "state": "ACTIVE"}}
        self.app_urls = []
        for label, project, number, app, packages in TARGETS + LEGACY_TARGETS:
            project = project or "verified-opoint"
            self.responses[FIREBASE + number] = {
                "projectId": project, "projectNumber": number, "state": "ACTIVE"}
            url = FIREBASE + number + "/androidApps/" + quote(app, safe="")
            self.responses[url] = {"appId": app, "projectId": project,
                                   "packageName": packages[0], "state": "ACTIVE"}
            self.app_urls.append(url)

    def test_all_exact_project_and_app_ids(self):
        results = verify(self.responses.__getitem__)
        self.assertEqual(len(results), 2)
        self.assertEqual(results[-1]["projectId"], "otya-client-prod")
        self.assertEqual(results[-1]["packageName"], "com.otya.client")

    def test_default_checks_only_active_identity_and_excludes_legacy_projects(self):
        seen = []
        def get(url):
            seen.append(url)
            return self.responses[url]
        verify(get)
        self.assertEqual(seen, [GCP + "433947905280", FIREBASE + "183017965338", self.app_urls[0]])

    def test_explicit_local_legacy_inventory_is_preserved(self):
        results = verify(self.responses.__getitem__, include_legacy=True)
        self.assertEqual(len(results), 5)
        self.assertEqual(results[-1]["projectId"], "verified-opoint")

    def test_ci_cannot_expand_to_retired_project_inventory(self):
        with patch.dict(os.environ, {"GITHUB_ACTIONS": "true", "GCP_PREFLIGHT_ACCESS_TOKEN": "synthetic"}, clear=True), \
                patch.object(preflight, "get_json") as get, redirect_stderr(io.StringIO()):
            self.assertEqual(preflight.main(["--include-legacy"]), 1)
            get.assert_not_called()

    def test_wrong_hq_number(self):
        self.responses[GCP + "433947905280"]["name"] = "projects/123"
        with self.assertRaises(VerificationError):
            verify(self.responses.__getitem__)

    def test_wrong_firebase_project(self):
        self.responses[FIREBASE + "183017965338"]["projectId"] = "wrong-project"
        with self.assertRaises(VerificationError):
            verify(self.responses.__getitem__)

    def test_wrong_package(self):
        self.responses[self.app_urls[0]]["packageName"] = "com.otya.omyplay"
        with self.assertRaises(VerificationError):
            verify(self.responses.__getitem__)

    def test_removed_app(self):
        self.responses[self.app_urls[0]]["state"] = "DELETED"
        with self.assertRaises(VerificationError):
            verify(self.responses.__getitem__)

    def test_wrong_project_association(self):
        self.responses[self.app_urls[0]]["projectId"] = "otya-player"
        with self.assertRaises(VerificationError):
            verify(self.responses.__getitem__)


    def test_ci_never_falls_back_to_operator_credentials(self):
        with patch.dict(os.environ, {"GITHUB_ACTIONS": "true"}, clear=True), \
                patch.object(preflight.subprocess, "run") as run, redirect_stderr(io.StringIO()):
            self.assertEqual(preflight.main(), 1)
            run.assert_not_called()

    def test_ci_prints_count_without_raw_project_metadata(self):
        output = io.StringIO()
        with patch.dict(os.environ, {"GITHUB_ACTIONS": "true", "GCP_PREFLIGHT_ACCESS_TOKEN": "synthetic"}, clear=True), \
                patch.object(preflight, "get_json", side_effect=lambda url, token: self.responses[url]), \
                redirect_stdout(output):
            self.assertEqual(preflight.main(), 0)
        self.assertIn('"verifiedProjectCount": 2', output.getvalue())
        self.assertNotIn("otya-client-prod", output.getvalue())
        self.assertNotIn("synthetic", output.getvalue())


if __name__ == "__main__":
    unittest.main()
