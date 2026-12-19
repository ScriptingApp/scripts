"""Merge official registry entries with discovered third-party scripts.

Builds the single public registry.json published on the `registry` branch
(and uploaded with each release as a compatibility alias):

    https://raw.githubusercontent.com/ScriptingApp/scripts/registry/registry.json

Inputs:
  * --official:  an official registry.json (from registry.py) or a previously
                 merged registry. Entries whose trust is "official" (or which
                 have no trust field) form the official section.
  * --discover:  a discover.json (from discover.py) or a previously merged
                 registry. Entries whose trust is not "official" form the
                 unverified section. Optional.
  * --previous:  the previously published merged registry. Used to keep
                 discovered entries' addedAt stable (keyed by repo, path, slug)
                 and to keep the top-level version strictly increasing. Optional.

Merge rules:
  * Official entries keep their registry order and always win on slug conflict.
    A discovered entry using an official slug is skipped with a warning.
  * Discovered entries are ordered after the official ones by repoStars
    descending, then slug. Duplicate discovered slugs are skipped.
  * Discovered trust values "community" and "unverified" are kept; anything
    else is normalized to "unverified".
"""
from __future__ import annotations

import argparse
import copy
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

TIMESTAMP_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
DEFAULT_TOPIC = "scripting-script"
UNVERIFIED_TRUST = ("community", "unverified")


def log(message: str) -> None:
    print(message, file=sys.stderr)


def unique_pairs(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Duplicate JSON key")
    return result


def load_document(path: str, label: str) -> dict[str, Any]:
    raw = Path(path).read_text(encoding="utf-8")
    doc = json.loads(raw, object_pairs_hook=unique_pairs)
    if not isinstance(doc, dict):
        raise ValueError(f"{label} must be a JSON object: {path}")
    return doc


def valid_timestamp(value) -> bool:
    if not isinstance(value, str) or not TIMESTAMP_RE.fullmatch(value):
        return False
    try:
        datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ")
    except ValueError:
        return False
    return True


def entry_key(entry: dict[str, Any]) -> str:
    repo = str(entry.get("repo") or "").lower()
    path = str(entry.get("path") or ".") or "."
    slug = str(entry.get("slug") or "")
    return f"{repo}|{path}|{slug}"


def previous_added_map(previous: dict[str, Any] | None, warnings: list[str]) -> dict[str, str]:
    added: dict[str, str] = {}
    if not isinstance(previous, dict):
        return added
    scripts = previous.get("scripts")
    if not isinstance(scripts, list):
        return added
    for entry in scripts:
        if not isinstance(entry, dict):
            continue
        if entry.get("trust") == "official":
            continue
        value = entry.get("addedAt")
        if not valid_timestamp(value):
            continue
        repo = entry.get("repo")
        slug = entry.get("slug")
        if not isinstance(repo, str) or not repo or not isinstance(slug, str) or not slug:
            warnings.append(f"previous entry missing repo/slug: {slug!r}")
            continue
        added[entry_key(entry)] = value
    return added


def merge(official_doc: dict[str, Any],
          discover_doc: dict[str, Any] | None,
          previous_doc: dict[str, Any] | None,
          version: int,
          generated_at: str) -> tuple[dict[str, Any], list[str]]:
    warnings: list[str] = []

    # ------------------------------------------------------------------
    # Official section
    # ------------------------------------------------------------------
    official_entries: list[dict[str, Any]] = []
    official_slugs: set[str] = set()
    official_scripts = official_doc.get("scripts")
    if not isinstance(official_scripts, list):
        raise ValueError("official document has no scripts array")
    for index, raw in enumerate(official_scripts):
        if not isinstance(raw, dict):
            warnings.append(f"official scripts[{index}] is not an object; skipped")
            continue
        trust = raw.get("trust")
        if trust not in (None, "", "official"):
            # A merged registry passed as --official also carries unverified entries.
            continue
        slug = raw.get("slug")
        if not isinstance(slug, str) or not slug:
            warnings.append(f"official scripts[{index}] has no slug; skipped")
            continue
        if slug in official_slugs:
            warnings.append(f"duplicate official slug {slug}; skipped")
            continue
        entry = copy.deepcopy(raw)
        entry["trust"] = "official"
        official_slugs.add(slug)
        official_entries.append(entry)

    official_updated_at = (official_doc.get("officialUpdatedAt")
                           or official_doc.get("generatedAt"))
    if not valid_timestamp(official_updated_at):
        warnings.append("official document has no valid generatedAt/officialUpdatedAt; "
                        "using current generatedAt")
        official_updated_at = generated_at

    # ------------------------------------------------------------------
    # Discovered (unverified) section
    # ------------------------------------------------------------------
    prev_added = previous_added_map(previous_doc, warnings)
    unverified_entries: list[dict[str, Any]] = []
    seen_unverified: set[str] = set()
    topic = DEFAULT_TOPIC
    discover_generated_at = generated_at

    if discover_doc is not None:
        meta = discover_doc.get("discover")
        doc_topic = discover_doc.get("topic")
        doc_generated = discover_doc.get("generatedAt")
        if isinstance(meta, dict):
            topic = meta["topic"] if isinstance(meta.get("topic"), str) and meta["topic"] else (
                doc_topic if isinstance(doc_topic, str) and doc_topic else DEFAULT_TOPIC)
            discover_generated_at = meta["generatedAt"] if valid_timestamp(meta.get("generatedAt")) else (
                doc_generated if valid_timestamp(doc_generated) else generated_at)
        else:
            topic = doc_topic if isinstance(doc_topic, str) and doc_topic else DEFAULT_TOPIC
            discover_generated_at = doc_generated if valid_timestamp(doc_generated) else generated_at

        scripts = discover_doc.get("scripts")
        if isinstance(scripts, list):
            for index, raw in enumerate(scripts):
                if not isinstance(raw, dict):
                    warnings.append(f"discovered scripts[{index}] is not an object; skipped")
                    continue
                trust = raw.get("trust")
                if trust == "official":
                    continue
                slug = raw.get("slug")
                if not isinstance(slug, str) or not slug:
                    warnings.append(f"discovered scripts[{index}] has no slug; skipped")
                    continue
                if slug in official_slugs:
                    warnings.append(f"discovered slug {slug} conflicts with official script; skipped")
                    continue
                if slug in seen_unverified:
                    warnings.append(f"duplicate discovered slug {slug}; skipped")
                    continue
                entry = copy.deepcopy(raw)
                if trust not in UNVERIFIED_TRUST:
                    if trust not in (None, ""):
                        warnings.append(f"discovered slug {slug}: unknown trust {trust!r}; using unverified")
                    entry["trust"] = "unverified"
                added = prev_added.get(entry_key(entry))
                if added is not None:
                    entry["addedAt"] = added
                elif not valid_timestamp(entry.get("addedAt")):
                    entry["addedAt"] = generated_at
                seen_unverified.add(slug)
                unverified_entries.append(entry)

    unverified_entries.sort(
        key=lambda e: (-int(e.get("repoStars") or 0), str(e.get("slug") or ""))
    )

    # ------------------------------------------------------------------
    # Top-level document
    # ------------------------------------------------------------------
    previous_version = None
    if isinstance(previous_doc, dict):
        prev = previous_doc.get("version")
        if isinstance(prev, int) and not isinstance(prev, bool) and prev >= 1:
            previous_version = prev
    out_version = version
    if previous_version is not None and out_version <= previous_version:
        out_version = previous_version + 1
        warnings.append(f"requested version {version} is not greater than previous "
                        f"{previous_version}; using {out_version}")

    doc: dict[str, Any] = {
        "schemaVersion": 1,
        "version": out_version,
        "generatedAt": generated_at,
        "officialUpdatedAt": official_updated_at,
        "name": official_doc.get("name") or "Scripting App Scripts",
        "homepage": official_doc.get("homepage") or "https://scripting.fun",
    }
    if discover_doc is not None:
        doc["discover"] = {
            "topic": topic,
            "generatedAt": discover_generated_at,
            "count": len(unverified_entries),
        }
    doc["scripts"] = official_entries + unverified_entries
    return doc, warnings


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--official", required=True,
                        help="official registry.json (or a merged registry.json)")
    parser.add_argument("--discover", default=None,
                        help="discover.json (or a merged registry.json) with unverified entries")
    parser.add_argument("--previous", default=None,
                        help="previously published merged registry.json")
    parser.add_argument("--version", type=int, required=True)
    parser.add_argument("--generated-at", default=None)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    generated_at = args.generated_at or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if not valid_timestamp(generated_at):
        raise SystemExit(f"Invalid --generated-at (expected RFC3339 UTC): {generated_at}")
    if args.version < 1:
        raise SystemExit("--version must be a positive integer")

    try:
        official_doc = load_document(args.official, "--official")
        discover_doc = load_document(args.discover, "--discover") if args.discover else None
        previous_doc = load_document(args.previous, "--previous") if args.previous else None
        doc, warnings = merge(official_doc, discover_doc, previous_doc,
                              args.version, generated_at)
    except Exception as exc:
        raise SystemExit(f"merge failed: {exc}")

    output = Path(args.output)
    output.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for warning in warnings:
        log(f"warning: {warning}")
    official_count = sum(1 for e in doc["scripts"] if e.get("trust") == "official")
    unverified_count = len(doc["scripts"]) - official_count
    print(f"{official_count} official + {unverified_count} unverified = "
          f"{len(doc['scripts'])} scripts ({len(warnings)} warnings) -> {output}")


if __name__ == "__main__":
    main()
