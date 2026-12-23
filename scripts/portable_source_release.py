"""Local-only source recovery kit for the three Otya repositories.

No credentials, network calls, deployment, git history export, production data
or private dependencies. The caller supplies exact reviewed local commit IDs.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import tempfile

REPOS = ("OEnd", "Atlas-Otya", ".github")
GIT_ENV = dict(os.environ, GIT_TERMINAL_PROMPT="0", GIT_NO_LAZY_FETCH="1")
SHA = re.compile(r"[0-9a-f]{40}")


def git(repo, *args, **kwargs):
    return subprocess.run(["git", "-C", str(repo), *args], check=True,
                          env=GIT_ENV, **kwargs)


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def archive_name(repo):
    return ("organization-github" if repo == ".github" else repo) + ".tar"


def validate_archive(path, commit, tracked=None):
    # Git writes the commit ID into the tar's global PAX header.
    with tarfile.open(path, "r:") as archive:
        if archive.pax_headers.get("comment") != commit:
            raise ValueError("Archive commit identity mismatch: " + path.name)
        # No extraction here. Reject unsupported/suspicious member kinds and
        # traversal paths; symlinks require manual review before extraction.
        seen = set()
        observed = set()
        for member in archive:
            name = Path(member.name)
            if name.is_absolute() or ".." in name.parts or member.name in seen:
                raise ValueError("Unexpected archive path: " + path.name)
            if not (member.isfile() or member.isdir() or member.issym()):
                raise ValueError("Unsupported archive member: " + path.name)
            if member.issym():
                target = Path(member.linkname)
                if target.is_absolute() or ".." in target.parts:
                    raise ValueError("Unsafe archive symlink: " + path.name)
            seen.add(member.name)
            if tracked is not None and not member.isdir():
                expected = tracked.get(member.name)
                if expected is None:
                    raise ValueError("Archive adds untracked file: " + member.name)
                if member.issym():
                    data = member.linkname.encode("utf-8")
                    blob = hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()
                    mode = b"120000"
                else:
                    hash_ = hashlib.sha1(b"blob " + str(member.size).encode() + b"\0")
                    file = archive.extractfile(member)
                    with file:
                        while chunk := file.read(1024 * 1024):
                            hash_.update(chunk)
                    blob = hash_.hexdigest()
                    mode = b"100755" if member.mode & 0o111 else b"100644"
                if expected != (mode, blob):
                    raise ValueError("Archive content or mode differs from reviewed Git blob: " + member.name)
                observed.add(member.name)
        if tracked is not None and set(tracked) != observed:
            raise ValueError("Archive omits tracked files (export-ignore or incomplete tree): " + path.name)
        return seen


def read_commit_tree(repo, commit):
    if not SHA.fullmatch(commit):
        raise ValueError("A full lowercase 40-character commit SHA is required")
    actual = git(repo, "rev-parse", "--verify", commit + "^{commit}",
                 capture_output=True, text=True).stdout.strip()
    if actual != commit:
        raise ValueError("Expected an exact commit, not a tag")
    listing = git(repo, "ls-tree", "-r", "-z", commit, capture_output=True).stdout
    paths = {}
    for record in listing.split(b"\0"):
        if not record:
            continue
        metadata, raw_name = record.split(b"\t", 1)
        if metadata.startswith(b"160000 "):
            raise ValueError("Submodules must be archived separately: " + str(repo))
        mode, kind, oid = metadata.split(b" ")
        if kind != b"blob":
            raise ValueError("Unsupported Git tree entry")
        paths[raw_name.decode("utf-8")] = (mode, oid.decode("ascii"))
    # Refuse Git LFS pointer-only archives rather than claiming to have the asset.
    result = subprocess.run(["git", "-C", str(repo), "grep", "-l", "-F",
                             "version https://git-lfs.github.com/spec/v1", commit, "--"],
                            env=GIT_ENV, capture_output=True)
    if result.returncode != 1:
        raise ValueError("LFS pointer detected or tree could not be checked: " + str(repo))
    return paths


def create_kit(parent, clones, commits):
    parent = Path(parent)
    if not parent.is_dir() or parent.is_symlink() or parent.stat().st_mode & 0o077:
        raise ValueError("Output parent must be an existing private directory (0700)")
    if set(clones) != set(REPOS) or set(commits) != set(REPOS):
        raise ValueError("Exactly the three named Otya repositories are required")
    target = Path(tempfile.mkdtemp(prefix="otya-source-", dir=parent))
    try:
        records = {}
        for name in REPOS:
            repo = Path(clones[name]).resolve(strict=True)
            commit = commits[name]
            paths = read_commit_tree(repo, commit)
            filename = archive_name(name)
            path = target / filename
            with path.open("xb") as file:
                git(repo, "archive", "--format=tar", commit, stdout=file)
            validate_archive(path, commit, tracked=paths)
            records[name] = {"commit": commit, "archive": filename, "sha256": digest(path), "bytes": path.stat().st_size}
        manifest = {"schema": 1, "kind": "otya-source-only", "repositories": records}
        (target / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        verify_kit(target, expected=commits)
        return target
    except BaseException:
        shutil.rmtree(target)
        raise


def verify_kit(directory, expected):
    directory = Path(directory)
    manifest_file = directory / "manifest.json"
    if manifest_file.is_symlink() or not manifest_file.is_file():
        raise ValueError("Expected regular manifest")
    manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
    records = manifest.get("repositories", {})
    if manifest.get("schema") != 1 or manifest.get("kind") != "otya-source-only" or set(records) != set(REPOS) or set(expected) != set(REPOS):
        raise ValueError("Unexpected release manifest")
    for repo in REPOS:
        record = records[repo]
        commit = expected[repo]
        if not SHA.fullmatch(commit) or record.get("commit") != commit or record.get("archive") != archive_name(repo):
            raise ValueError("Unexpected repository identity: " + repo)
        path = directory / archive_name(repo)
        if path.is_symlink() or not path.is_file() or path.stat().st_size != record.get("bytes") or digest(path) != record.get("sha256"):
            raise ValueError("Archive size/digest mismatch: " + repo)
        validate_archive(path, commit)
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    create = commands.add_parser("create")
    create.add_argument("--output-parent", type=Path, required=True)
    create.add_argument("--clones-json", required=True, help="JSON object mapping names to local clone directories")
    create.add_argument("--commits-json", required=True, help="JSON object mapping names to reviewed full SHA IDs")
    verify = commands.add_parser("verify")
    verify.add_argument("directory", type=Path)
    verify.add_argument("--commits-json", required=True)
    args = parser.parse_args()
    commits = json.loads(args.commits_json)
    if args.command == "create":
        print(create_kit(args.output_parent, json.loads(args.clones_json), commits))
    else:
        verify_kit(args.directory, commits)
        print("Source archive integrity and commit identity verified; not a signed or runnable release")


if __name__ == "__main__":
    main()
