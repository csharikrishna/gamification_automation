#!/usr/bin/env python3
"""Build and verify a portable, manifest-bound review ZIP (Python 3 stdlib only)."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
import zipfile

ROOT_DOCS = {"README.md", "REVIEW_MANIFEST.json"}


def digest(stream):
    sha = hashlib.sha256()
    size = 0
    while chunk := stream.read(1024 * 1024):
        sha.update(chunk)
        size += len(chunk)
    return size, sha.hexdigest()


def safe_name(name):
    if not isinstance(name, str) or not name or "\\" in name:
        raise ValueError(f"Nonportable archive path: {name!r}")
    parts = name.split("/")
    if any(not re.fullmatch(r"[A-Za-z0-9_.-]+", p) or p in {".", ".."} or
           p.endswith(".") or p.split(".")[0].upper() in
           {"CON", "PRN", "AUX", "NUL", *[f"COM{i}" for i in range(1, 10)],
            *[f"LPT{i}" for i in range(1, 10)]} for p in parts):
        raise ValueError(f"Unsafe archive path: {name!r}")
    return name


def inventory(manifest):
    rows = manifest["fileInventory"]
    if not isinstance(rows, list) or not rows:
        raise ValueError("Missing inventory")
    result = {}
    names = {x.casefold() for x in ROOT_DOCS}
    for row in rows:
        name = safe_name(row["path"])
        if name.casefold() in names or "/" not in name:
            raise ValueError(f"Duplicate or unexpected entry: {name}")
        if (type(row["bytes"]) is not int or row["bytes"] <= 0 or
                not re.fullmatch(r"[0-9a-f]{64}", row["sha256"])):
            raise ValueError(f"Invalid inventory metadata: {name}")
        names.add(name.casefold())
        result[name] = (row["bytes"], row["sha256"])
    return result


def verify_archive(archive):
    with zipfile.ZipFile(archive) as z:
        infos = z.infolist()
        names = [safe_name(info.filename) for info in infos]
        if len(set(n.casefold() for n in names)) != len(names):
            raise ValueError("Duplicate archive names")
        if any(info.is_dir() or ((info.external_attr >> 16) & 0o170000) == 0o120000
               for info in infos):
            raise ValueError("Directory or symlink entry is not allowed")
        expected = inventory(json.loads(z.read("REVIEW_MANIFEST.json")))
        if set(names) != set(expected) | ROOT_DOCS:
            raise ValueError("Archive entries differ from manifest")
        for name, proof in expected.items():
            with z.open(name) as stream:
                if digest(stream) != proof:
                    raise ValueError(f"Hash or size mismatch: {name}")
        for name in ROOT_DOCS:
            with z.open(name) as stream:
                if digest(stream)[0] == 0:
                    raise ValueError(f"Empty root document: {name}")
    return len(expected)


def create_archive(source, destination):
    source = Path(source).resolve(strict=True)
    destination = Path(destination).resolve()
    if not source.is_dir() or destination.suffix.lower() != ".zip":
        raise ValueError("Expected a review directory and a new .zip destination")
    if destination.exists() or source in destination.parents:
        raise ValueError("Destination must be new and outside the review directory")
    expected = inventory(json.loads((source / "REVIEW_MANIFEST.json").read_text(encoding="utf-8")))
    names = sorted(set(expected) | ROOT_DOCS)
    actual = set()
    for file in source.rglob("*"):
        if file.is_symlink():
            raise ValueError(f"Symlink is not allowed: {file}")
        if file.is_file():
            actual.add(safe_name(file.relative_to(source).as_posix()))
        elif not file.is_dir():
            raise ValueError(f"Unexpected filesystem entry: {file}")
    if actual != set(names):
        raise ValueError("Review directory contains missing or unlisted files")
    destination.parent.mkdir(parents=True, exist_ok=True)
    fd, temp = tempfile.mkstemp(prefix=".review-", suffix=".zip", dir=destination.parent)
    os.close(fd)
    try:
        with zipfile.ZipFile(temp, "w", allowZip64=True, compresslevel=3) as z:
            for name in names:
                file = source / name
                method = zipfile.ZIP_STORED if file.suffix.lower() in {".mp4", ".jpg", ".jpeg", ".png"} else zipfile.ZIP_DEFLATED
                z.write(file, arcname=name, compress_type=method)
        count = verify_archive(temp)
        # Publish without replacing an existing archive. Hard links are supported on NTFS
        # and common Linux filesystems; fail safely on unsupported filesystems.
        os.link(temp, destination)
        return count
    finally:
        Path(temp).unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("paths", nargs="+")
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    try:
        if args.verify and len(args.paths) == 1:
            archive = Path(args.paths[0])
            count = verify_archive(archive)
        elif not args.verify and len(args.paths) == 2:
            archive = Path(args.paths[1])
            count = create_archive(args.paths[0], archive)
        else:
            parser.error("Use SOURCE DEST.zip or --verify DEST.zip")
        with archive.open("rb") as stream:
            size, sha = digest(stream)
        print(json.dumps({"archive": str(archive), "artifactsVerified": count,
                          "bytes": size, "sha256": sha}, indent=2))
    except (OSError, ValueError, KeyError, TypeError, zipfile.BadZipFile) as error:
        parser.exit(1, f"Archive verification failed: {error}\n")


if __name__ == "__main__":
    main()
