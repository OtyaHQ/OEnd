#!/usr/bin/env bash
set -euo pipefail

python3 - <<'PY'
from pathlib import Path
import re

android = Path("android")
settings = [
    candidate
    for candidate in (android / "settings.gradle", android / "settings.gradle.kts")
    if candidate.is_file()
]
if len(settings) != 1:
    raise SystemExit(
        "Expected exactly one generated Android settings.gradle(.kts), found: "
        + ", ".join(str(path) for path in settings)
    )

settings_path = settings[0]
content = settings_path.read_text()
agp_pattern = re.compile(
    r'(id\s*(?:\(\s*)?["\']com\.android\.application["\']\s*\)?'
    r'\s+version\s+["\'])[^"\']+(["\'])'
)
content, agp_count = agp_pattern.subn(r"\g<1>9.3.1\g<2>", content)
if agp_count != 1:
    raise SystemExit(
        f"Expected one com.android.application plugin version in {settings_path}; "
        f"found {agp_count}"
    )

# Flutter 3.50 uses built-in Kotlin by default. If the generated template
# explicitly applies the Kotlin Gradle Plugin, keep it at the supported level.
kgp_pattern = re.compile(
    r'(id\s*(?:\(\s*)?["\'](?:org\.jetbrains\.kotlin\.android|kotlin-android)["\']'
    r'\s*\)?\s+version\s+["\'])[^"\']+(["\'])'
)
content, kgp_count = kgp_pattern.subn(r"\g<1>2.4.20\g<2>", content)
settings_path.write_text(content)

wrapper = android / "gradle" / "wrapper" / "gradle-wrapper.properties"
if not wrapper.is_file():
    raise SystemExit(f"Missing Gradle wrapper properties: {wrapper}")
wrapper_content = wrapper.read_text()
wrapper_content, wrapper_count = re.subn(
    r"gradle-[0-9.]+-(?:all|bin)\.zip",
    "gradle-9.5.0-all.zip",
    wrapper_content,
)
if wrapper_count != 1:
    raise SystemExit(
        f"Expected one Gradle distribution URL in {wrapper}; found {wrapper_count}"
    )
wrapper.write_text(wrapper_content)

if "9.3.1" not in settings_path.read_text():
    raise SystemExit("Android Gradle Plugin did not resolve to 9.3.1")
if "gradle-9.5.0-all.zip" not in wrapper.read_text():
    raise SystemExit("Gradle wrapper did not resolve to 9.5.0")
print(
    f"Android toolchain pinned: AGP 9.3.1, Gradle 9.5.0"
    + (", KGP 2.4.20" if kgp_count else ", built-in Kotlin")
)
PY
