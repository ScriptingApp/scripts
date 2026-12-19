"""Discover third-party Scripting scripts tagged with a GitHub topic.

The scheduled workflow runs this with the repository GITHUB_TOKEN, searches
GitHub for `topic:<topic> archived:false fork:false`, reads each repository's
archive, and writes an unverified discovery document (discover.json).

Supported repository layouts:
  * single script at the repository root: script.json + entry (default index.tsx)
  * multiple scripts listed in root scripting-repo.json:
      { "schemaVersion": 1, "scripts": [ { "slug": "...", "path": "scripts/..." } ] }

Each script is validated and hashed with the same treeSha256 v1 algorithm as
the official registry. Results are written to the internal `discover` branch
state by the workflow; merge_registry.py folds them into the single public
registry.json on the `registry` branch with trust "unverified".
"""
from __future__ import annotations

import argparse
import io
import json
import os
import re
import sys
import tarfile
import time
import urllib.error
import urllib.parse
import urllib.request
import unicodedata
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from typing import Any

from registry import (
    CAPABILITIES,
    SLUG_RE,
    SEMVER_RE,
    author_from,
    clean_localized,
    single_line,
    text_field,
)

API = "https://api.github.com"
CODELOAD = "https://codeload.github.com"
RAW = "https://raw.githubusercontent.com"
USER_AGENT = "ScriptingApp-scripts-discover/1"
MAX_ARCHIVE_BYTES = 128 * 1024 * 1024
MAX_EXTRACTED_BYTES = 256 * 1024 * 1024
MAX_SCRIPT_BYTES = 20 * 1024 * 1024
MAX_SEARCH_RESULTS = 1000
EARLIEST = datetime(2007, 1, 1, tzinfo=timezone.utc)
SEARCH_EPOCH = EARLIEST


class RepoError(Exception):
    """A repository or manifest that cannot be discovered."""


def unique_pairs(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Duplicate JSON key")
    return result


def log(message: str) -> None:
    print(message, file=sys.stderr)


# ---------------------------------------------------------------------------
# GitHub search
# ---------------------------------------------------------------------------

def github_request(url: str, token: str | None, timeout: int = 60, retries: int = 2):
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": USER_AGENT,
        "X-GitHub-Api-Version": "2022-11-28",
    }
    if token and url.startswith(API + "/"):
        headers["Authorization"] = f"Bearer {token}"
    last: Exception | None = None
    for attempt in range(retries + 1):
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except urllib.error.HTTPError as exc:
            last = exc
            if exc.code in (403, 429) and attempt < retries:
                wait = 10
                retry_after = exc.headers.get("Retry-After")
                if retry_after and retry_after.isdigit():
                    wait = max(wait, min(65, int(retry_after) + 1))
                elif exc.headers.get("X-RateLimit-Remaining") == "0":
                    reset = exc.headers.get("X-RateLimit-Reset")
                    if reset and reset.isdigit():
                        wait = max(5, min(65, int(reset) - int(time.time()) + 1))
                log(f"rate limited ({exc.code}); waiting {wait}s")
                time.sleep(wait)
                continue
            if 500 <= exc.code < 600 and attempt < retries:
                time.sleep(3 * (attempt + 1))
                continue
            raise
        except (urllib.error.URLError, TimeoutError) as exc:
            last = exc
            if attempt < retries:
                time.sleep(3 * (attempt + 1))
                continue
            raise
    assert last is not None
    raise last


def search_page(query: str, page: int, token: str | None) -> dict[str, Any]:
    params = urllib.parse.urlencode({
        "q": query,
        "sort": "stars",
        "order": "desc",
        "per_page": 100,
        "page": page,
    })
    raw = github_request(f"{API}/search/repositories?{params}", token)
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError("Unexpected GitHub search response")
    return data


def _iso(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def search_all(topic: str, token: str | None) -> list[dict[str, Any]]:
    """Search all repositories tagged with topic, slicing past GitHub's 1000 cap."""
    cache: dict[tuple[str, int], dict[str, Any]] = {}

    def page(q: str, n: int) -> dict[str, Any]:
        key = (q, n)
        if key not in cache:
            cache[key] = search_page(q, n, token)
        return cache[key]

    collected: dict[str, dict[str, Any]] = {}
    limit = datetime.now(timezone.utc) + timedelta(days=1)

    def add(items: list[dict[str, Any]]) -> None:
        for item in items:
            if isinstance(item, dict) and isinstance(item.get("full_name"), str):
                collected.setdefault(item["full_name"].lower(), item)

    def fetch_pages(q: str, first: dict[str, Any]) -> None:
        total = int(first.get("total_count") or 0)
        if total <= 0:
            return
        pages = min((total + 99) // 100, 10)
        add(first.get("items") or [])
        for n in range(2, pages + 1):
            add((page(q, n).get("items") or []))

    def collect(q: str, dated: bool, lo: datetime, hi: datetime) -> None:
        ask = f"{q} created:{_iso(lo)}..{_iso(hi)}" if dated else q
        first = page(ask, 1)
        total = int(first.get("total_count") or 0)
        if total < MAX_SEARCH_RESULTS:
            fetch_pages(ask, first)
            return
        if " stars:" not in q and not dated:
            collect(q + " stars:0", False, lo, hi)
            collect(q + " stars:>0", False, lo, hi)
            return
        if not dated:
            collect(q, True, EARLIEST, limit)
            return
        if (hi - lo).total_seconds() <= 1:
            raise RuntimeError(f"more than {MAX_SEARCH_RESULTS} repositories in one search slice: {q}")
        mid = lo + (hi - lo) / 2
        mid = mid.replace(microsecond=0)
        collect(q, True, lo, mid)
        collect(q, True, mid + timedelta(seconds=1), hi)

    base = f"topic:{topic} archived:false fork:false"
    collect(base, False, EARLIEST, limit)
    items = list(collected.values())
    items.sort(key=lambda it: (-int(it.get("stargazers_count") or 0), str(it.get("full_name") or "").lower()))
    return items


# ---------------------------------------------------------------------------
# Repository archive
# ---------------------------------------------------------------------------

def fetch_archive(full_name: str, ref: str, token: str | None) -> dict[str, bytes]:
    url = f"{CODELOAD}/{full_name}/tar.gz/{urllib.parse.quote(ref, safe='')}"
    headers = {"User-Agent": USER_AGENT}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=90) as resp:
        chunks: list[bytes] = []
        size = 0
        while True:
            chunk = resp.read(1024 * 1024)
            if not chunk:
                break
            size += len(chunk)
            if size > MAX_ARCHIVE_BYTES:
                raise RepoError(f"archive exceeds {MAX_ARCHIVE_BYTES} bytes")
            chunks.append(chunk)
    data = b"".join(chunks)
    files: dict[str, bytes] = {}
    total = 0
    try:
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
            for member in tar:
                if member.isdir():
                    continue
                if not member.isfile():
                    raise RepoError(f"unsupported archive entry: {member.name}")
                if "/" not in member.name:
                    continue
                rel = member.name.split("/", 1)[1]
                if not rel or rel.startswith("/") or "\\" in rel or any(p in ("", ".", "..") for p in rel.split("/")):
                    raise RepoError(f"unsafe archive path: {member.name!r}")
                rel = unicodedata.normalize("NFC", rel)
                if rel in files:
                    raise RepoError(f"duplicate archive path: {rel}")
                handle = tar.extractfile(member)
                if handle is None:
                    raise RepoError(f"cannot read archive entry: {member.name}")
                content = handle.read()
                total += len(content)
                if total > MAX_EXTRACTED_BYTES:
                    raise RepoError(f"extracted archive exceeds {MAX_EXTRACTED_BYTES} bytes")
                files[rel] = content
    except tarfile.TarError as exc:
        raise RepoError(f"invalid archive: {exc}") from exc
    if not files:
        raise RepoError("empty archive")
    return files


# ---------------------------------------------------------------------------
# Manifest and script validation
# ---------------------------------------------------------------------------

def slugify(value: str) -> str:
    text = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    text = re.sub(r"-{2,}", "-", text)[:48].strip("-")
    return text if len(text) >= 2 else ""


def normalise_path(value: str) -> str:
    if not isinstance(value, str):
        raise RepoError("path must be a string")
    p = value.strip()
    if p in ("", "."):
        return ""
    if len(p) > 512 or p.startswith("/") or "\\" in p:
        raise RepoError(f"invalid script path: {value!r}")
    parts = p.split("/")
    if any(part in ("", ".", "..", ".git") for part in parts):
        raise RepoError(f"invalid script path: {value!r}")
    if any(unicodedata.category(ch) in ("Cc", "Cf") for ch in p):
        raise RepoError(f"invalid script path: {value!r}")
    return p


def parse_manifest(files: dict[str, bytes], repo_name: str) -> list[dict[str, Any]]:
    """Return [{slug, path, tags}] from scripting-repo.json or root script.json."""
    manifest_raw = files.get("scripting-repo.json")
    if manifest_raw is not None:
        try:
            manifest = json.loads(manifest_raw.decode("utf-8"), object_pairs_hook=unique_pairs)
        except Exception as exc:
            raise RepoError(f"invalid scripting-repo.json: {exc}") from exc
        if not isinstance(manifest, dict):
            raise RepoError("scripting-repo.json must be an object")
        if manifest.get("schemaVersion") != 1:
            raise RepoError("scripting-repo.json: unsupported schemaVersion (expected 1)")
        entries = manifest.get("scripts")
        if not isinstance(entries, list) or not entries:
            raise RepoError("scripting-repo.json: scripts must be a non-empty array")
        out: list[dict[str, Any]] = []
        seen_slugs: set[str] = set()
        seen_paths: set[str] = set()
        for index, item in enumerate(entries):
            if not isinstance(item, dict):
                log(f"warning: {repo_name}: scripts[{index}] is not an object; skipped")
                continue
            slug = item.get("slug")
            if not isinstance(slug, str) or not SLUG_RE.fullmatch(slug) or not (2 <= len(slug) <= 48):
                log(f"warning: {repo_name}: scripts[{index}] has invalid slug; skipped")
                continue
            try:
                path = normalise_path(item.get("path"))
            except RepoError as exc:
                log(f"warning: {repo_name}: scripts[{index}]: {exc}; skipped")
                continue
            if slug in seen_slugs:
                log(f"warning: {repo_name}: duplicate slug {slug}; skipped")
                continue
            key = path.casefold()
            if key in seen_paths:
                log(f"warning: {repo_name}: duplicate path {path!r}; skipped")
                continue
            tags_raw = item.get("tags")
            tags = []
            if isinstance(tags_raw, list):
                for tag in tags_raw:
                    if isinstance(tag, str) and re.fullmatch(r"[a-z0-9-]{1,24}", tag) and tag not in tags:
                        tags.append(tag)
            seen_slugs.add(slug)
            seen_paths.add(key)
            out.append({"slug": slug, "path": path, "tags": tags[:8]})
        if not out:
            raise RepoError("scripting-repo.json: no valid scripts entries")
        return out

    if "script.json" in files:
        slug = slugify(repo_name)
        if not slug:
            raise RepoError("cannot derive slug from repository name")
        return [{"slug": slug, "path": "", "tags": []}]

    raise RepoError("no scripting-repo.json and no root script.json")


def script_files(files: dict[str, bytes], path: str) -> dict[str, bytes]:
    prefix = f"{path}/" if path else ""
    out: dict[str, bytes] = {}
    for name, data in files.items():
        if not prefix or name.startswith(prefix):
            rel = name[len(prefix):]
            if rel:
                out[rel] = data
    if not out:
        raise RepoError(f"no files under path {path!r}")
    return out


def check_lfs(files: dict[str, bytes]) -> None:
    marker = b"version https://git-lfs.github.com/spec/v1\n"
    for name, data in files.items():
        if data.startswith(marker):
            raise RepoError(f"unresolved Git LFS pointer: {name}")


def detect_caps(file_names: dict[str, bytes]) -> list[str]:
    top = {name for name in file_names if "/" not in name}
    caps = []
    for cap, files in CAPABILITIES:
        if any(f in top for f in files):
            caps.append(cap)
    return caps


def readme_summary(files: dict[str, bytes]) -> str | None:
    for candidate in ("README.md", "readme.md", "Readme.md", "README"):
        raw = files.get(candidate)
        if raw is None:
            continue
        in_fence = False
        for line in raw.decode("utf-8", "replace").splitlines():
            s = line.strip()
            if not s:
                continue
            if s.startswith("```"):
                in_fence = not in_fence
                continue
            if in_fence or s.startswith(("#", "|", "---", ">", "![")):
                continue
            text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", s)
            text = re.sub(r"[*_`]", "", text).strip()
            if not text:
                continue
            m = re.match(r"(.+?[.!?。！？])(?:\s|$)", text)
            if m and len(m.group(1)) >= 24:
                text = m.group(1)
            return single_line(text, 300)
    return None


def spdx_from_bytes(data: bytes | None) -> str | None:
    if not data:
        return None
    text = data.decode("utf-8", "replace").upper()
    if "MIT LICENSE" in text or "PERMISSION IS HEREBY GRANTED, FREE OF CHARGE" in text:
        return "MIT"
    if "GNU GENERAL PUBLIC LICENSE" in text and "VERSION 3" in text:
        return "GPL-3.0-only"
    if "APACHE LICENSE" in text and "VERSION 2.0" in text:
        return "Apache-2.0"
    return None


def tree_hash(files: dict[str, bytes]) -> str:
    lines: list[str] = []
    for name, data in files.items():
        if name in (".DS_Store", ".gitkeep") or name.endswith("/.DS_Store") or name.endswith("/.gitkeep"):
            continue
        if (name.startswith(".git/") or "/.git/" in name or name.startswith("node_modules/")
                or "/node_modules/" in name):
            continue
        rel = unicodedata.normalize("NFC", name)
        lines.append(f"{sha256(data).hexdigest()}  {rel}\n")
    lines.sort(key=lambda s: s.split("  ", 1)[1].encode("utf-8"))
    return sha256("".join(lines).encode("utf-8")).hexdigest()


def build_entry(file_map: dict[str, bytes], item: dict[str, Any], spec: dict[str, Any],
                generated_at: str, previous_added: str | None) -> dict[str, Any] | None:
    name = item.get("full_name") or ""
    owner = (item.get("owner") or {}).get("login") or name.split("/", 1)[0]
    default_branch = item.get("default_branch") or "HEAD"

    try:
        metadata = json.loads(file_map["script.json"].decode("utf-8"), object_pairs_hook=unique_pairs)
    except KeyError:
        raise RepoError("missing script.json")
    except Exception as exc:
        raise RepoError(f"invalid script.json: {exc}") from exc
    if not isinstance(metadata, dict):
        raise RepoError("script.json must be an object")

    localized_names = clean_localized(metadata.get("localizedNames"), 80)
    display_name = localized_names.get("en") or text_field(metadata.get("name"))
    if not display_name:
        raise RepoError("script.json: missing name")
    if not isinstance(metadata.get("icon"), str) or not metadata["icon"].strip():
        raise RepoError("script.json: missing icon")
    if not isinstance(metadata.get("color"), str) or not metadata["color"].strip():
        raise RepoError("script.json: missing color")

    entry = metadata.get("entry") or "index.tsx"
    if not isinstance(entry, str) or entry not in file_map:
        raise RepoError(f"entry file missing: {entry!r}")

    check_lfs(file_map)
    if sum(len(v) for v in file_map.values()) > MAX_SCRIPT_BYTES:
        raise RepoError(f"script directory exceeds {MAX_SCRIPT_BYTES} bytes")

    summary = clean_localized(metadata.get("localizedDescriptions"), 300)
    if not summary.get("en"):
        fallback = text_field(metadata.get("description")) or readme_summary(file_map) or display_name
        summary["en"] = single_line(fallback, 300)

    version = metadata.get("version")
    if not isinstance(version, str) or not SEMVER_RE.fullmatch(version):
        log(f"warning: {name}: scripts/{spec['path'] or '.'}: invalid/missing version; using 0.0.0")
        version = "0.0.0"

    icon: dict[str, str] = {"symbol": str(metadata["icon"]).strip()}
    if isinstance(metadata.get("iconImage"), str) and metadata["iconImage"].strip().startswith(("https://", "data:image/")):
        icon["image"] = metadata["iconImage"].strip()
    if isinstance(metadata.get("color"), str) and metadata["color"].strip():
        icon["color"] = metadata["color"].strip()

    author = author_from(metadata.get("author"))
    if not author:
        author = {"name": owner}
        if re.fullmatch(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})", owner):
            author["github"] = owner

    contributors: list[dict[str, str]] = []
    if isinstance(metadata.get("contributors"), list):
        for person in metadata["contributors"]:
            parsed = author_from(person)
            if parsed:
                contributors.append(parsed)

    permissions = metadata.get("permissions")
    permissions = [str(p) for p in permissions] if isinstance(permissions, list) else []

    license_id = spdx_from_bytes(file_map.get("LICENSE"))
    if not license_id:
        repo_license = (item.get("license") or {}).get("spdx_id") if isinstance(item.get("license"), dict) else None
        license_id = repo_license if isinstance(repo_license, str) and repo_license not in ("NOASSERTION", "") else "NOASSERTION"

    updated_at = item.get("pushed_at") or generated_at
    if not isinstance(updated_at, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", updated_at):
        updated_at = generated_at

    entry_obj: dict[str, Any] = {
        "slug": spec["slug"],
        "name": display_name,
        "localizedNames": localized_names,
        "summary": summary,
        "icon": icon,
        "author": author,
        "version": version,
        "path": spec["path"] or ".",
        "repo": name,
        "ref": default_branch,
        "sha256": tree_hash(file_map),
        "capabilities": detect_caps(file_map),
        "permissions": permissions,
        "tags": spec.get("tags") or [],
        "license": license_id,
        "trust": "unverified",
        "addedAt": previous_added or generated_at,
        "updatedAt": updated_at,
        "repoStars": int(item.get("stargazers_count") or 0),
        "repoPushedAt": item.get("pushed_at") or generated_at,
    }
    if contributors:
        entry_obj["contributors"] = contributors
    homepage = item.get("homepage")
    if isinstance(homepage, str) and homepage.strip().startswith(("https://", "http://")):
        entry_obj["homepage"] = homepage.strip()

    url = urllib.parse.quote(spec["path"]) if spec["path"] else ""
    entry_obj["sourceUrl"] = f"https://github.com/{name}" + (f"/tree/{urllib.parse.quote(default_branch)}/{url}" if url else "")
    return entry_obj


def discover(repos: list[dict[str, Any]], token: str | None, generated_at: str,
             previous: dict[str, Any] | None,
             self_repo: str = "ScriptingApp/scripts") -> tuple[list[dict[str, Any]], list[str]]:
    prev_added: dict[str, str] = {}
    if isinstance(previous, dict) and isinstance(previous.get("scripts"), list):
        for entry in previous["scripts"]:
            if isinstance(entry, dict):
                key = f"{str(entry.get('repo','')).lower()}|{entry.get('path','')}|{entry.get('slug','')}"
                added = entry.get("addedAt")
                if isinstance(added, str):
                    prev_added[key] = added

    scripts: list[dict[str, Any]] = []
    warnings: list[str] = []
    seen_slugs: set[str] = set()
    seen_source: set[tuple[str, str]] = set()

    for item in repos:
        full_name = item.get("full_name") or ""
        if (item.get("fork") or item.get("archived") or "/" not in full_name
                or full_name.casefold() == self_repo.casefold()):
            continue
        try:
            files = fetch_archive(full_name, item.get("default_branch") or "HEAD", token)
        except Exception as exc:
            message = f"{full_name}: archive unavailable: {exc}"
            warnings.append(message)
            log(f"warning: {message}")
            continue
        try:
            specs = parse_manifest(files, full_name.split("/", 1)[1])
        except RepoError as exc:
            message = f"{full_name}: skipped: {exc}"
            warnings.append(message)
            log(f"warning: {message}")
            continue

        for spec in specs:
            try:
                subset = script_files(files, spec["path"])
                key = f"{full_name.lower()}|{spec['path'] or '.'}|{spec['slug']}"
                built = build_entry(subset, item, spec, generated_at, prev_added.get(key))
            except Exception as exc:
                message = f"{full_name} ({spec['slug']}): skipped: {exc}"
                warnings.append(message)
                log(f"warning: {message}")
                continue
            if built is None:
                continue
            source_key = (full_name.lower(), spec["path"])
            if source_key in seen_source:
                message = f"{full_name}: duplicate path {spec['path']!r}; skipped"
                warnings.append(message)
                log(f"warning: {message}")
                continue
            if built["slug"] in seen_slugs:
                message = f"{full_name}: duplicate slug {built['slug']!r}; skipped"
                warnings.append(message)
                log(f"warning: {message}")
                continue
            seen_source.add(source_key)
            seen_slugs.add(built["slug"])
            scripts.append(built)

    scripts.sort(key=lambda e: (-int(e.get("repoStars") or 0), e["slug"]))
    return scripts, warnings


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--topic", default="scripting-script")
    parser.add_argument("--repo", default="ScriptingApp/scripts")
    parser.add_argument("--token", default=os.environ.get("GITHUB_TOKEN"))
    parser.add_argument("--version", type=int, default=1)
    parser.add_argument("--generated-at", default=None)
    parser.add_argument("--previous", default=None, help="previous discover.json path for addedAt preservation")
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    generated_at = args.generated_at or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", generated_at):
        raise SystemExit("Invalid --generated-at (expected RFC3339 UTC)")
    if args.version < 1:
        raise SystemExit("--version must be a positive integer")

    previous = None
    if args.previous and os.path.isfile(args.previous):
        try:
            previous = json.loads(open(args.previous, encoding="utf-8").read())
        except Exception as exc:
            log(f"warning: ignoring invalid previous file: {exc}")

    try:
        repos = search_all(args.topic, args.token)
    except Exception as exc:
        raise SystemExit(f"GitHub search failed: {exc}")
    log(f"search: {len(repos)} repositories for topic:{args.topic}")

    scripts, warnings = discover(repos, args.token, generated_at, previous, args.repo)
    doc = {
        "schemaVersion": 1,
        "version": args.version,
        "generatedAt": generated_at,
        "topic": args.topic,
        "source": f"https://github.com/topics/{args.topic}",
        "name": "Scripting App Unofficial Scripts",
        "homepage": "https://scripting.fun",
        "scripts": scripts,
    }
    with open(args.output, "w", encoding="utf-8") as handle:
        json.dump(doc, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    print(f"{len(scripts)} scripts discovered ({len(warnings)} warnings) -> {args.output}")


if __name__ == "__main__":
    main()
