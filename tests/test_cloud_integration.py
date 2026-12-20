import unittest
from scripts.verify_cloud_integration import GCP, FIREBASE, TARGETS, VerificationError, verify
from urllib.parse import quote


class CloudPreflightTest(unittest.TestCase):
    def setUp(self):
        self.responses = {GCP + "433947905280": {
            "name": "projects/433947905280", "projectId": "otya-hq", "state": "ACTIVE"}}
        self.app_urls = []
        for label, project, number, app, packages in TARGETS:
            project = project or "verified-opoint"
            self.responses[FIREBASE + number] = {
                "projectId": project, "projectNumber": number, "state": "ACTIVE"}
            url = FIREBASE + number + "/androidApps/" + quote(app, safe="")
            self.responses[url] = {"appId": app, "projectId": project,
                                   "packageName": packages[0], "state": "ACTIVE"}
            self.app_urls.append(url)

    def test_all_exact_project_and_app_ids(self):
        results = verify(self.responses.__getitem__)
        self.assertEqual(len(results), 4)
        self.assertEqual(results[-1]["projectId"], "verified-opoint")

    def test_wrong_hq_number(self):
        self.responses[GCP + "433947905280"]["name"] = "projects/123"
        with self.assertRaises(VerificationError):
            verify(self.responses.__getitem__)

    def test_wrong_firebase_project(self):
        self.responses[FIREBASE + "181484175543"]["projectId"] = "wrong-project"
        with self.assertRaises(VerificationError):
            verify(self.responses.__getitem__)

    def test_wrong_package(self):
        self.responses[self.app_urls[2]]["packageName"] = "com.otya.omyplay"
        with self.assertRaises(VerificationError):
            verify(self.responses.__getitem__)

    def test_removed_app(self):
        self.responses[self.app_urls[0]]["state"] = "DELETED"
        with self.assertRaises(VerificationError):
            verify(self.responses.__getitem__)

    def test_wrong_project_association(self):
        self.responses[self.app_urls[1]]["projectId"] = "otya-player"
        with self.assertRaises(VerificationError):
            verify(self.responses.__getitem__)


if __name__ == "__main__":
    unittest.main()
