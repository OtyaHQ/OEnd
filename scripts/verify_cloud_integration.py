"""Read-only project and Android app identity preflight; no config or IAM mutations."""
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

GCP = "https://cloudresourcemanager.googleapis.com/v3/projects/"
FIREBASE = "https://firebase.googleapis.com/v1beta1/projects/"
TARGETS = (
    ("Otya Client", "otya-client-prod", "183017965338",
     "1:183017965338:android:6eff43f5a283c440138ea3", ("com.otya.client",)),
)
# Historical identities are retained only for an explicit local retirement audit.
# CI does not require access to retired product projects.
LEGACY_TARGETS = (
    ("OEnd legacy", "otya-player", "82776565585",
     "1:82776565585:android:085cf9b4eecb76e9535570",
     ("com.otyaplayer.app", "com.otya.omyplay")),
    ("Omy Play", "omyplay-otya-prod", "181484175543",
     "1:181484175543:android:b7eae0234df6eb7e370d32", ("com.otya.omyplay",)),
    ("OPoint", None, "364659191146",
     "1:364659191146:android:159ab2c76deafd5628c913", ("com.otya.opoint",)),
)


class VerificationError(Exception):
    """A safe diagnostic that never contains an API response or credential."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def get_json(url, token):
    request = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}",
                                                   "Accept": "application/json"})
    try:
        with urllib.request.build_opener(NoRedirect()).open(request, timeout=15) as response:
            raw = response.read(262145)
        if len(raw) > 262144:
            raise VerificationError("Response exceeded limit")
        data = json.loads(raw)
        if not isinstance(data, dict):
            raise VerificationError("Invalid response shape")
        return data
    except urllib.error.HTTPError as exc:
        raise VerificationError(f"Provider returned HTTP {exc.code}") from None
    except (OSError, ValueError):
        raise VerificationError("Provider unavailable or malformed response") from None


def require(condition, message):
    if not condition:
        raise VerificationError(message)


def verify(get, *, include_legacy=False):
    project = get(GCP + "433947905280")
    require(project.get("name") == "projects/433947905280"
            and project.get("projectId") == "otya-hq"
            and project.get("state") == "ACTIVE", "Otya HQ project identity/state mismatch")
    results = [{"product": "Otya HQ", "projectId": "otya-hq", "projectNumber": "433947905280"}]
    for product, expected_id, number, app_id, packages in TARGETS + (LEGACY_TARGETS if include_legacy else ()):
        project = get(FIREBASE + number)
        actual_id = project.get("projectId")
        require(isinstance(actual_id, str) and re.fullmatch(r"[a-z][a-z0-9-]{4,29}", actual_id)
                and project.get("projectNumber") == number
                and project.get("state") == "ACTIVE"
                and (expected_id is None or actual_id == expected_id),
                f"{product}: Firebase project identity/state mismatch")
        app = get(FIREBASE + number + "/androidApps/" + urllib.parse.quote(app_id, safe=""))
        require(app.get("appId") == app_id and app.get("projectId") == actual_id
                and app.get("packageName") in packages and app.get("state") == "ACTIVE",
                f"{product}: Android app registration mismatch")
        results.append({"product": product, "projectId": actual_id, "projectNumber": number,
                        "androidAppId": app_id, "packageName": app["packageName"]})
    require(len({result["projectId"] for result in results}) == len(results),
            "Expected distinct cloud projects")
    return results


def main(argv=()):
    try:
        require(list(argv) in ([], ["--include-legacy"]), "Unsupported preflight option")
        include_legacy = bool(argv)
        require(not include_legacy or os.environ.get("GITHUB_ACTIONS") != "true",
                "Legacy identity inventory requires an explicitly authorized local session")
        # CI uses a short-lived, scoped federated token. Only local operators may
        # fall back to their existing gcloud session; never log either token.
        token = os.environ.get("GCP_PREFLIGHT_ACCESS_TOKEN", "")
        if not token:
            require(os.environ.get("GITHUB_ACTIONS") != "true", "Federated access token required in CI")
            auth = subprocess.run(["gcloud", "auth", "print-access-token", "--quiet"],
                                  capture_output=True, text=True, timeout=30, check=True)
            token = auth.stdout.strip()
        require(bool(token) and not any(c.isspace() for c in token), "No usable access token")
        results = verify(lambda url: get_json(url, token), include_legacy=include_legacy)
        if os.environ.get("GITHUB_ACTIONS") == "true" or os.environ.get("OTYA_PREFLIGHT_SUMMARY_ONLY") == "true":
            print(json.dumps({"identityChecks": "passed", "verifiedProjectCount": len(results)}))
        else:
            print(json.dumps({"identityChecks": "passed", "projects": results}, indent=2))
        print("Identity only: verify signing, App Check, OAuth, "
              "runtime federation and staging journeys before release.")
        return 0
    except (OSError, subprocess.SubprocessError):
        print("Authentication unavailable: use an authorized read-only gcloud session.", file=sys.stderr)
    except VerificationError as exc:
        print(f"Cloud preflight failed: {exc}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
