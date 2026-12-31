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
import copy
from collections import Counter
from pathlib import Path

import assets
import downloads
import timeline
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
USER_AGENT = "ScriptingApp-scripts-discover/1"
MAX_ARCHIVE_BYTES = 128 * 1024 * 1024
MAX_EXTRACTED_BYTES = 256 * 1024 * 1024
MAX_SCRIPT_BYTES = 20 * 1024 * 1024
MAX_SEARCH_RESULTS = 1000
EARLIEST = datetime(2007, 1, 1, tzinfo=timezone.utc)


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
    if data.get("incomplete_results") or "items" not in data or "total_count" not in data:
        raise ValueError("Incomplete GitHub search; retaining previous index")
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
        items = list(first["items"])
        for n in range(2, pages + 1):
            items.extend(page(q, n)["items"])
        if len({item["id"] for item in items}) != total:
            raise ValueError("Missing or duplicate search results; retaining previous index")
        add(items)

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
    if len({item["id"] for item in items}) != len(items):
        raise ValueError("Inconsistent search results; retaining previous index")
    items.sort(key=lambda it: (-int(it.get("stargazers_count") or 0), str(it.get("full_name") or "").lower()))
    return items


# ---------------------------------------------------------------------------
# Repository archive
# ---------------------------------------------------------------------------

def fetch_archive(full_name: str, ref: str, token: str | None) -> dict[str, bytes]:
    url = f"{CODELOAD}/{full_name}/tar.gz/{urllib.parse.quote(ref, safe='')}"
    headers = {"User-Agent": USER_AGENT}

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
    return parse_archive(b"".join(chunks))


def parse_archive(data: bytes) -> dict[str, bytes]:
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
                if member.size > MAX_EXTRACTED_BYTES - total:
                    raise RepoError("extracted archive too large")
                content = handle.read()
                total += len(content)
                if total > MAX_EXTRACTED_BYTES:
                    raise RepoError(f"extracted archive exceeds {MAX_EXTRACTED_BYTES} bytes")
                files[rel] = content
    except tarfile.TarError as exc:
        raise OSError(f"invalid archive: {exc}") from exc
    if not files:
        raise OSError("empty archive")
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

    entry_obj: dict[str, Any] = {
        "slug": spec["slug"],
        "name": single_line(display_name, 80),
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
        "updatedAt": generated_at,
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
    entry_obj["repoId"] = item["id"]
    timeline.describe(entry_obj, metadata, file_map, name, default_branch)
    return entry_obj


# Invalidate cached parsing even if a repository has not changed.
CACHE_VERSION = sha256(b''.join(Path(__file__).with_name(f).read_bytes() for f in
                                ('discover.py', 'timeline.py', 'registry.py', 'assets.py'))).hexdigest()


class GitHub:
    def __init__(self, token):
        self.token = token
        self.remaining = 400

    def get(self, repo, endpoint, **params):
        if self.remaining <= 0:
            raise RuntimeError('API budget exhausted; keeping previous index')
        self.remaining -= 1
        url = f"{API}/repos/{repo}/{endpoint}?" + urllib.parse.urlencode(params)
        try:
            return json.loads(github_request(url, self.token, timeout=15, retries=0))
        except urllib.error.HTTPError as exc:
            if exc.code in (403, 429):
                raise RuntimeError('GitHub rate limited; keeping previous index') from exc
            raise

    def commit(self, item, ref, path=None):
        params = {'sha': ref, 'per_page': 1}
        if path and path != '.':
            params['path'] = path
        data = self.get(item['full_name'], 'commits', **params)[0]
        return data['sha'], data['commit']['committer']['date'], data['commit']['message'].splitlines()[0]

    def releases(self, item):
        return self.get(item['full_name'], 'releases', per_page=20)

    def archive(self, item, sha):
        return fetch_archive(item['full_name'], sha, None)


def repo_info(item):
    return dict(repoStars=int(item.get('stargazers_count') or 0),
                repoForks=int(item.get('forks_count') or 0),
                repoDescription=single_line(item.get('description') or '', 300),
                repoTopics=item.get('topics') or [], repoArchived=bool(item.get('archived')),
                repoCreatedAt=item.get('created_at'), repoPushedAt=item.get('pushed_at'),
                ownerAvatarUrl=(item.get('owner') or {}).get('avatar_url'),
                repoHomepage=item.get('homepage'))


def scan(repos, previous, state, now, client, self_repo='ScriptingApp/scripts'):
    history = state.setdefault('history', {})
    records = state.setdefault('repos', {})
    prior = {}
    for entry in previous.get('scripts', []):
        if entry.get('trust') == 'official':
            continue
        prior.setdefault(entry['repo'].lower(), []).append(entry)
        history.setdefault(timeline.key(entry), entry)
    stats = Counter(repositories=len(repos))
    warnings = []
    scripts = []
    active = set()

    def warn(message):
        warnings.append(message)
        log('warning: ' + ' '.join(message.splitlines())[:400])

    def unavailable(record, entries, error, missing=False):
        count = record.get('consecutiveFailures', 0) + 1
        reason = 'missing from topic search' if missing else type(error).__name__
        record.update(consecutiveFailures=count, lastError=reason, status='unavailable')
        if missing:
            record.setdefault('missingSince', now)
            record['misses'] = record.get('misses', 0) + 1
            if record['misses'] >= 3:
                record['status'] = 'removed'
                stats['removed'] += len(entries)
                return
        stats['unavailable'] += len(entries)
        for entry in entries:
            retained = dict(entry, status='unavailable')
            downloads.project(state, retained, now)
            scripts.append(retained)

    for item in repos:
        repo = item['full_name']
        if (item.get('archived') or item.get('fork') or item.get('private') or
                repo.lower() == self_repo.lower() or not re.fullmatch(r'[\w.-]+/[\w.-]+', repo)):
            continue
        rid = str(item['id'])
        record = records.setdefault(rid, {})
        old_name = record.get('name', repo).lower()
        active.update((old_name, repo.lower()))
        prior_entries = [e for e in prior.get(old_name, []) if e.get("repoId", item["id"]) == item["id"]]
        branch = item.get('default_branch') or 'HEAD'
        record.pop('missingSince', None)
        record.pop('misses', None)
        try:
            head = client.commit(item, branch)
            sha = head[0]
            if not re.fullmatch('[a-f0-9]{40}', sha):
                raise ValueError('invalid commit')
            fingerprint = [CACHE_VERSION, repo, branch, sha, item.get('license', {})]
            if record.get('cache') == fingerprint and prior_entries:
                entries = copy.deepcopy(prior_entries)
                stats['cached'] += 1
                for e in entries:
                    e['slug'] = e.pop('originalSlug', e['slug'])
            else:
                files = client.archive(item, sha)
                stats['scanned'] += 1
                specs = parse_manifest(files, repo.split('/', 1)[1])
                entries = []
                for spec in specs:
                    try:
                        subset = script_files(files, spec['path'])
                        e = build_entry(subset, item, spec, now, None)
                    except (RepoError, ValueError, TypeError, KeyError) as exc:
                        stats['invalid'] += 1
                        warn(f"{repo} ({spec['slug']}): {exc}")
                        continue
                    entries.append(e)
                del files
        except RepoError as exc:
            stats['invalid'] += 1
            record.update(status='invalid', lastError='invalid repository')
            record.pop('cache', None)
            warn(f'{repo}: {exc}')
            continue
        except (OSError, ValueError, IndexError, KeyError, TimeoutError, EOFError) as exc:
            unavailable(record, prior_entries, exc)
            warn(f'{repo}: {exc}')
            continue

        record.clear()
        record.update(name=repo, cache=fingerprint, status='ok', lastSeenAt=now,
                      lastSuccessfulScanAt=now, consecutiveFailures=0)
        for e in entries:
            old = history.get(e['id']) or history.pop(timeline.legacy_key(e), None)
            commit = None
            if (not old or e['sha256'] != old['sha256'] or old.get('updatedAtSource') != 'commit'
                    or e['path'] != old['path'] or repo != old.get('repo')):
                try:
                    commit = head if e['path'] == '.' else client.commit(item, sha, e['path'])
                except (OSError, RepoError, ValueError, KeyError, IndexError) as exc:
                    stats['commitFallbacks'] += 1
                    if stats['commitFallbacks'] == 1:
                        warn(f'{repo}: path date unavailable, using observation time ({exc})')
            e.update(status='ok', commitSha=sha)
            info = repo_info(item)
            for field in info:
                e.pop(field, None)
            e.update({k: v for k, v in info.items() if v is not None and
                      (k != 'repoHomepage' or str(v).startswith(('http://', 'https://')))})
            e.pop('homepage', None)
            if e.get('repoHomepage'):
                e['homepage'] = e['repoHomepage']
            e.setdefault('repoPushedAt', head[1])
            timeline.track(e, old, now, commit, repo)
            if not old:
                stats['new'] += 1
            elif e['version'] != old['version']:
                stats['versions'] += 1
            elif e['sha256'] != old['sha256']:
                stats['content'] += 1
        if not entries:
            continue
        try:
            releases = client.releases(item)
            if not isinstance(releases, list):
                raise ValueError('invalid release response')
            observed = assets.match(entries, releases)
            for e in entries:
                downloads.observe(state, e['id'], observed[e['id']], now)
        except (OSError, RepoError, ValueError, KeyError, TypeError) as exc:
            stats['releaseFallbacks'] += 1
            warn(f'{repo}: releases unavailable ({exc})')
            for e in entries:
                old = history.get(e['id'], {})
                if old.get('sha256') == e['sha256'] and old.get('repo') == repo:
                    for field in (*assets.FIELDS, 'installMethod'):
                        if field in old:
                            e[field] = old[field]
                e.setdefault('installMethod', 'unknown')
        for e in entries:
            downloads.project(state, e, now)
            old = history.get(e['id'])
            if (old and old.get('installMethod') in ('release', 'directory') and
                    e['installMethod'] in ('release', 'directory') and old['installMethod'] != e['installMethod']):
                e['installChangedAt'] = now
            elif old and 'installChangedAt' in old:
                e['installChangedAt'] = old['installChangedAt']
            history[e['id']] = copy.deepcopy(e)
        scripts.extend(entries)

    for name, entries in prior.items():
        if name not in active:
            record = records.setdefault(str(entries[0].get('repoId', name)), {})
            unavailable(record, entries, 'absent from complete topic search', missing=True)

    # Keep every repository. A stable ID disambiguates identical slugs.
    stats['duplicates'] = len(scripts) - len({e['slug'] for e in scripts})
    scripts.sort(key=lambda e: (-e['repoStars'], e['slug'], timeline.key(e)))
    stats['scripts'] = len(scripts)
    stats['packages'] = sum('downloadUrl' in e for e in scripts)
    return scripts, stats, warnings


def report(stats, warnings):
    lines = ['## Community script scan', '', '| Metric | Count |', '|---|---:|']
    for field in ('repositories', 'scanned', 'cached', 'scripts', 'new', 'versions', 'content',
                  'packages', 'communityTracked', 'officialTracked', 'invalid', 'duplicates', 'unavailable', 'removed',
                  'commitFallbacks', 'releaseFallbacks'):
        lines.append(f'| {field} | {stats[field]} |')
    if 'gapMinutes' in stats:
        lines += ['', f"Time since the previous scan: {stats['gapMinutes']} min."]
    lines += ['', f'{len(warnings)} warnings. See scan logs for details.']
    output = '\n'.join(lines) + '\n'
    print(output)
    if os.getenv('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as f:
            f.write(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--topic', default='scripting-script')
    parser.add_argument('--repo', default='ScriptingApp/scripts')
    parser.add_argument('--version', type=int, required=True)
    parser.add_argument('--generated-at', required=True)
    parser.add_argument('--previous', type=Path, required=True)
    parser.add_argument('--registry', type=Path, required=True)
    parser.add_argument('--official-output', type=Path, help='Updated official entries for the merged registry')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    now = timeline.timestamp(args.generated_at)
    if not now or args.version < 1:
        raise SystemExit('Invalid scan time/version')
    previous = json.loads(args.previous.read_bytes(), object_pairs_hook=unique_pairs)
    public = json.loads(args.registry.read_bytes(), object_pairs_hook=unique_pairs)
    if not isinstance(previous.get('scripts'), list) or not public.get('scripts'):
        raise SystemExit('Invalid previous index')
    state_file = args.previous.with_name('scan-state.json')
    sources = [(p.parent, 'HEAD', p.name) for p in (args.previous, args.registry)]
    if state_file.exists():
        state = json.loads(state_file.read_bytes(), object_pairs_hook=unique_pairs)
        if not isinstance(state.get('history'), dict) or not isinstance(state.get('repos'), dict):
            raise SystemExit('Invalid scan state')
    else:
        state = {'history': timeline.replay(sources, False), 'repos': {}}
    downloads.migrate(state, sources)
    token = os.getenv('GITHUB_TOKEN')
    repos = search_all(args.topic, token)
    if not repos and previous['scripts']:
        raise SystemExit('Empty search; retaining previous index')
    client = GitHub(token)
    scripts, stats, warnings = scan(repos, previous, state, now, client, args.repo)
    try:
        releases = client.releases({'full_name': args.repo})
        downloads.official(state, public, releases, now, args.repo)
    except (OSError, RepoError, ValueError, KeyError, TypeError) as exc:
        stats['releaseFallbacks'] += 1
        warnings.append('Official releases unavailable')
        log(f'warning: official releases unavailable ({exc})')
        for entry in public['scripts']:
            if entry.get('trust') == 'official':
                downloads.project(state, entry, now)
    stats['communityTracked'] = sum('totalDownloadCount' in e for e in scripts)
    stats['officialTracked'] = sum(e.get('trust') == 'official' and 'totalDownloadCount' in e
                                   for e in public['scripts'])
    if timeline.timestamp(state.get('lastScanAt')):
        gap = datetime.fromisoformat(now) - datetime.fromisoformat(state['lastScanAt'])
        stats['gapMinutes'] = int(gap.total_seconds() // 60)
    state['lastScanAt'] = now
    report(stats, warnings)
    doc = dict(schemaVersion=1, version=args.version, generatedAt=now, topic=args.topic,
               source=f'https://github.com/topics/{args.topic}', name='Scripting App Unofficial Scripts',
               homepage='https://scripting.fun', scripts=scripts)
    if previous["scripts"] == scripts and previous.get("topic") == args.topic:
        doc = previous
    else:
        doc["version"] = max(args.version, previous["version"] + 1)
    outputs = [(args.output, doc), (args.output.with_name('scan-state.json'), state)]
    if args.official_output:
        outputs.append((args.official_output, public))
    for path, data in outputs:
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
