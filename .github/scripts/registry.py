"""Build the machine-readable registry.json for the released scripts.

The registry keeps distribution.json as the source of truth for stable IDs.
Each script directory's script.json supplies display metadata; package.py
supplies the deterministic .scripting archives whose SHA-256 and size are
recorded here. The file is uploaded next to the packages on the latest
release as a compatibility alias and is merged with discovered third-party
scripts by merge_registry.py into the single public registry:

    https://raw.githubusercontent.com/ScriptingApp/scripts/registry/registry.json

Schema follows the community registry v1 proposal (schemaVersion 1). Fields
not available in existing script.json files are filled from documented
fallbacks and reported as warnings.
"""
from __future__ import annotations

import argparse
import timeline
import json
import re
import sys
import unicodedata
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from urllib.parse import quote

SLUG_RE = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$")
GITHUB_RE = re.compile(r"^https?://github\.com/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))(?:/.*)?$")

# Capability detection in the fixed order defined by registry v1.
CAPABILITIES = (
    ("widget", ("widget.tsx",)),
    ("live_activity", ("live_activity.tsx",)),
    ("alarm_live_activity", ("alarm_live_activity.tsx",)),
    ("notification", ("notification.tsx",)),
    ("intent", ("intent.tsx",)),
    ("keyboard", ("keyboard.tsx",)),
    ("app_intents", ("app_intents.tsx",)),
    ("assistant_tool", ("assistant_tool.tsx",)),
    ("translation_ui_provider", ("translation_ui_provider.tsx",)),
    ("spotlight", ("spotlight.tsx",)),
    ("control_widget", ("control_widget_button.tsx", "control_widget_toggle.tsx")),
    ("home_screen", ("home_screen_default_ui.tsx",)),
    ("bluetooth", ("bluetooth.tsx",)),
)


def unique(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Duplicate distribution ID")
    return result


def normalize_text(value) -> str:
    return unicodedata.normalize("NFC", str(value)).strip()


def single_line(value, limit: int) -> str:
    text = re.sub(r"\s+", " ", normalize_text(value))
    if len(text) <= limit:
        return text
    return text[: limit - 1].rstrip() + "…"


def clean_localized(mapping, limit: int) -> dict[str, str]:
    out: dict[str, str] = {}
    if isinstance(mapping, dict):
        for lang, text in mapping.items():
            if (isinstance(text, str) and text.strip() and
                    re.fullmatch(r"[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*", lang)):
                out[str(lang)] = single_line(text, limit)
    return out


def readme_summary(project: Path):
    for name in ("README.md", "readme.md", "Readme.md"):
        path = project / name
        if not path.is_file():
            continue
        in_fence = False
        for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
            s = line.strip()
            if not s:
                continue
            if s.startswith("```"):
                in_fence = not in_fence
                continue
            if in_fence or s.startswith(("#", "|", "---", "```", ">")):
                continue
            text = re.sub(r"!\[([^\]]*)\]\([^)]*\)", "", s)
            text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
            text = re.sub(r"[*_`]", "", text).strip()
            if not text:
                continue
            # Prefer the first sentence when it fits the 300-char budget.
            m = re.match(r"(.+?[.!?。！？])(?:\s|$)", text)
            if m and len(m.group(1)) >= 24:
                text = m.group(1)
            return single_line(text, 300)
    return None


def text_field(value) -> str | None:
    if isinstance(value, str) and value.strip():
        return single_line(value, 80)
    return None


def author_from(value):
    """Normalize a script.json author/contributor object."""
    if isinstance(value, str) and value.strip():
        return {"name": single_line(value, 80)}
    if not isinstance(value, dict):
        return None
    name = text_field(value.get("name"))
    if not name:
        return None
    out = {"name": name}
    if isinstance(value.get("github"), str) and value["github"].strip():
        github = normalize_text(value["github"]).lstrip("@")
        if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9-]{0,38}", github):
            out["github"] = github
    home = value.get("homepage") or value.get("url")
    if isinstance(home, str) and home.strip():
        home = normalize_text(home)
        if home.startswith(("https://", "http://")):
            m = GITHUB_RE.match(home)
            if m and "github" not in out:
                out["github"] = m.group(1)
            out["url"] = home
    return out


def spdx_from_license(path: Path):
    if not path.is_file():
        return None
    text = path.read_text(encoding="utf-8", errors="replace").upper()
    if "MIT LICENSE" in text or "PERMISSION IS HEREBY GRANTED, FREE OF CHARGE" in text:
        return "MIT"
    if "GNU GENERAL PUBLIC LICENSE" in text and "VERSION 3" in text:
        return "GPL-3.0-only"
    return None


def detect_license(project: Path, root: Path) -> str:
    local = spdx_from_license(project / "LICENSE")
    if local:
        return local
    return spdx_from_license(root / "LICENSE") or "NOASSERTION"


def detect_capabilities(project: Path) -> list[str]:
    present = {p.name for p in project.iterdir() if p.is_file()}
    caps: list[str] = []
    for cap, files in CAPABILITIES:
        if any(name in present for name in files):
            caps.append(cap)
    return caps


def tree_sha256(root: Path) -> str:
    """Deterministic hash of all regular files in a script directory (v1)."""
    lines: list[str] = []
    for dirpath, dirnames, filenames in __import__("os").walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in (".git", "node_modules"))
        for fn in sorted(filenames):
            if fn in (".DS_Store", ".gitkeep"):
                continue
            path = Path(dirpath) / fn
            if path.is_symlink():
                raise ValueError(f"Symlink not allowed in script directory: {path}")
            rel = unicodedata.normalize("NFC", path.relative_to(root).as_posix())
            digest = sha256(path.read_bytes()).hexdigest()
            lines.append(f"{digest}  {rel}\n")
    lines.sort(key=lambda s: s.split("  ", 1)[1].encode("utf-8"))
    return sha256("".join(lines).encode("utf-8")).hexdigest()


def build(root: Path, packages: Path, repository: str, version: int, generated_at: str):
    registry = json.loads((root / "distribution.json").read_text(encoding="utf-8"),
                          object_pairs_hook=unique)
    if not isinstance(registry, dict) or not registry:
        raise ValueError("Empty or invalid distribution.json")
    projects = {p.name for p in root.iterdir() if (p / "script.json").is_file()}
    if set(registry.values()) != projects or len(projects) != len(registry):
        raise ValueError(f"Expected one mapping per project: {sorted(projects)}; got {registry}")

    scripts = []
    warnings: list[str] = []
    head = timeline.git(root, "rev-parse", "HEAD").strip() if (root / ".git").exists() else None
    for slug in sorted(registry):
        if not SLUG_RE.fullmatch(slug):
            raise ValueError(f"Invalid ID: {slug}")
        directory = registry[slug]
        project = root / directory
        if not project.is_dir() or project.is_symlink() or directory.startswith("."):
            raise ValueError(f"Invalid project directory: {directory}")

        metadata = json.loads((project / "script.json").read_text(encoding="utf-8"))
        package_path = packages / f"{slug}.scripting"
        if not package_path.is_file():
            raise ValueError(f"Missing package for {slug}: {package_path}")
        package = package_path.read_bytes()

        localized_names = clean_localized(metadata.get("localizedNames"), 80)
        name = localized_names.get("en") or text_field(metadata.get("name"))
        if not name:
            raise ValueError(f"{directory}: missing name")

        summary = clean_localized(metadata.get("localizedDescriptions"), 300)
        if not summary.get("en"):
            fallback = text_field(metadata.get("description")) or readme_summary(project) or name
            summary["en"] = single_line(fallback, 300)
            warnings.append(f"{slug}: summary.en derived from description/README")

        version_value = metadata.get("version")
        if not isinstance(version_value, str) or not SEMVER_RE.fullmatch(version_value):
            warnings.append(f"{slug}: missing/invalid script.json version; using 0.0.0")
            version_value = "0.0.0"

        icon = {}
        if isinstance(metadata.get("icon"), str) and metadata["icon"].strip():
            icon["symbol"] = normalize_text(metadata["icon"])
        image = metadata.get("iconImage")
        if isinstance(image, str) and image.strip().startswith(("https://", "data:image/")):
            icon["image"] = normalize_text(image)
        if isinstance(metadata.get("color"), str) and metadata["color"].strip():
            icon["color"] = normalize_text(metadata["color"])
        if not icon:
            icon = None

        author = author_from(metadata.get("author"))
        if not author:
            author = {"name": "Scripting App", "github": "ScriptingApp"}
            warnings.append(f"{slug}: missing author; attributed to Scripting App")

        contributors = []
        if isinstance(metadata.get("contributors"), list):
            for item in metadata["contributors"]:
                person = author_from(item)
                if person:
                    contributors.append(person)

        permissions = metadata.get("permissions")
        permissions = [str(p) for p in permissions] if isinstance(permissions, list) else []

        entry = {
            "slug": slug,
            "name": name,
            "localizedNames": localized_names,
            "summary": summary,
            "icon": icon,
            "author": author,
            "contributors": contributors,
            "version": version_value,
            "path": directory,
            "sha256": tree_sha256(project),
            "package": {
                "url": f"https://github.com/{repository}/releases/latest/download/{slug}.scripting",
                "sha256": sha256(package).hexdigest(),
                "size": len(package),
            },
            "capabilities": detect_capabilities(project),
            "permissions": permissions,
            "tags": [],
            "license": detect_license(project, root),
            "trust": "official",
            "reviewedAt": generated_at,
            "addedAt": generated_at,
            "updatedAt": generated_at,
            "sourceUrl": f"https://github.com/{repository}/tree/main/{quote(directory)}",
        }
        if entry["icon"] is None:
            del entry["icon"]
        file_map = {p.relative_to(project).as_posix(): p.read_bytes()
                    for p in project.rglob('*') if p.is_file()}
        timeline.describe(entry, metadata, file_map, repository, 'main')
        entry['installMethod'] = 'release'
        if head:
            entry['commitSha'] = head
        scripts.append(entry)

    doc = {
        "schemaVersion": 1,
        "version": version,
        "generatedAt": generated_at,
        "officialUpdatedAt": generated_at,
        "name": "Scripting App Scripts",
        "homepage": "https://scripting.fun",
        "scripts": scripts,
    }
    return doc, warnings


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=".", help="repository root")
    parser.add_argument("--packages", required=True, help="directory holding the built .scripting files")
    parser.add_argument("--output", required=True, help="registry.json output path")
    parser.add_argument("--repo", default="ScriptingApp/scripts")
    parser.add_argument("--version", type=int, default=1)
    parser.add_argument("--generated-at", default=None)
    args = parser.parse_args()

    generated_at = args.generated_at or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    try:
        datetime.strptime(generated_at, "%Y-%m-%dT%H:%M:%SZ")
    except ValueError:
        raise SystemExit(f"Invalid --generated-at (expected RFC3339 UTC): {generated_at}")
    if args.version < 1:
        raise SystemExit("--version must be a positive integer")

    doc, warnings = build(Path(args.root), Path(args.packages), args.repo,
                          args.version, generated_at)
    output = Path(args.output)
    output.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for warning in warnings:
        print(f"warning: {warning}", file=sys.stderr)
    print(f"{len(doc['scripts'])} scripts -> {output}")


if __name__ == "__main__":
    main()
