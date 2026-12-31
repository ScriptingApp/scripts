"""Script-level events shared by discovery, release and legacy snapshot replay."""
import hashlib
import json
import re
import subprocess
from datetime import datetime, timezone
from urllib.parse import quote

EVENT_FIELDS = (
    'versionUpdatedAt', 'previousVersion', 'metadataUpdatedAt', 'changeType',
    'changeDetectedAt', 'changes', 'accessChangedAt', 'accessChanges',
    'lastCommitSha', 'lastCommitMessage', 'lastCommitUrl', 'updatedAtSource',
)
LEGACY_META = ('name', 'localizedNames', 'summary', 'author', 'contributors', 'tags', 'icon',
        'permissions', 'capabilities', 'license')
META = LEGACY_META + ('platforms', 'languages',
        'dependencies', 'minScriptingVersion', 'minOSVersion')


def timestamp(value):
    try:
        return datetime.strptime(value, '%Y-%m-%dT%H:%M:%SZ').strftime('%Y-%m-%dT%H:%M:%SZ')
    except (TypeError, ValueError):
        return None


def key(entry):
    if entry.get('trust') == 'official' or not entry.get('repo'):
        return 'official:' + entry['slug']
    slug = entry.get('originalSlug', entry['slug'])
    return f"github:{entry.get('repoId') or entry['repo'].lower()}:{slug}"


def legacy_key(entry):
    return key({**entry, 'repoId': None})


def git(repo, *args):
    return subprocess.check_output(['git', '-C', str(repo), *args], timeout=90).decode('utf-8', 'replace')


def git_commit(repo, ref, path):
    row = git(repo, '--literal-pathspecs', 'log', '-1', '--format=%H%x00%ct%x00%s',
              ref, '--', path or '.').strip()
    if not row:
        return None
    sha, epoch, subject = row.split('\0', 2)
    return sha, datetime.fromtimestamp(int(epoch), timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), subject


def describe(entry, metadata, files, repo, ref):
    """Only declare compatibility from explicit fields. Never run repository code."""
    entry['id'] = key(entry)
    entry['sourceSize'] = sum(map(len, files.values()))
    entry['fileCount'] = len(files)
    entry['versionSource'] = 'declared' if metadata.get('version') == entry['version'] else 'fallback'
    code = hashlib.sha256()
    for name, data in sorted(files.items()):
        if (name in ('script.json', 'scripting-repo.json') or
                name.lower().endswith(('.md', '.rst', '.gitkeep', '.ds_store')) or
                name.lower() in ('license', 'readme', 'changelog') or
                any(part in ('.git', 'node_modules') for part in name.split('/'))):
            continue
        code.update(hashlib.sha256(data).digest() + name.encode() + b'\0')
    entry['codeSha256'] = code.hexdigest()
    for field in ('minScriptingVersion', 'minOSVersion'):
        value = metadata.get(field)
        if isinstance(value, str) and value.strip():
            entry[field] = value.strip()[:40]
    for field in ('languages', 'platforms', 'dependencies'):
        values = metadata.get(field, [])
        if field == 'dependencies':
            try:
                deps = json.loads(files.get('package.json', b'{}')).get('dependencies')
                if isinstance(deps, dict) and not values:
                    values = list(deps)
            except (ValueError, AttributeError):
                pass
        if isinstance(values, dict):
            values = list(values)
        items = {s.strip()[:100] for s in values if isinstance(s, str) and s.strip()} if isinstance(values, list) else set()
        if field == 'platforms':
            items = {s.lower() for s in items}
        if field == 'languages':
            for f in ('localizedNames', 'localizedDescriptions'):
                if isinstance(metadata.get(f), dict):
                    items.update(k for k, v in metadata[f].items() if isinstance(v, str) and v.strip() and len(k) <= 32)
        if items:
            entry[field] = sorted(items)[:64]
    path = entry['path']
    prefix = '' if path == '.' else quote(path) + '/'
    for kind in ('readme', 'changelog'):
        name = next((n for n in sorted(files) if n.lower() in (kind, kind + '.md')), None)
        entry['has' + kind.title()] = bool(name)
        if name:
            entry[kind + 'Url'] = f'https://github.com/{repo}/blob/{quote(ref, safe="")}/{prefix}{quote(name)}'
            if kind == 'changelog':
                entry['changelog'] = files[name][:4096].decode('utf-8', 'replace').strip()[:600]
    if isinstance(metadata.get('changelog'), str) and metadata['changelog'].strip():
        entry.update(hasChangelog=True, changelog=metadata['changelog'].strip()[:600])


def classify(before, after):
    left, right = before['version'], after['version']
    if left != right:
        if 'fallback' in (before.get('versionSource'), after.get('versionSource')):
            return 'version'
        a, b = left.split('-')[0].split('.'), right.split('-')[0].split('.')
        # Compare numeric components without converting arbitrary-length input to int.
        a, b = [tuple((len(n.lstrip('0')), n.lstrip('0')) for n in parts) for parts in (a, b)]
        if b < a:
            return 'rollback'
        for i, name in enumerate(('major', 'minor', 'patch')):
            if a[i] != b[i]:
                return name
        return 'version'
    if before.get('codeSha256') and before['codeSha256'] == after.get('codeSha256'):
        return 'metadata'
    return 'content' if before['sha256'] != after['sha256'] else 'metadata'


def track(entry, old, now, commit=None, repo=None):
    """updatedAt follows content; changeDetectedAt follows observation, even on rollback."""
    entry['addedAt'] = min(t for t in (timestamp((old or {}).get('addedAt')),
                                       timestamp(entry.get('addedAt')), now) if t)
    changed = not old or old['sha256'] != entry['sha256']
    version = old and old['version'] != entry['version']
    meta = old and any(entry.get(f) != old.get(f) for f in META if f in old or old.get('id') or f in LEGACY_META)
    for f in EVENT_FIELDS:
        if old and f in old:
            entry[f] = old[f]
    if changed or version or meta:
        entry['changeType'] = classify(old, entry) if old else 'new'
        entry['changeDetectedAt'] = now
        changes = {}
        if old:
            for field in ('permissions', 'capabilities'):
                a, b = set(old.get(field, [])), set(entry.get(field, []))
                if a != b:
                    changes[field + 'Added'] = sorted(b - a)
                    changes[field + 'Removed'] = sorted(a - b)
            if changes:
                entry.update(accessChangedAt=now, accessChanges=changes.copy())
            if old.get('author') != entry.get('author'):
                changes['authorChanged'] = True
        entry['changes'] = changes
    if changed:
        for f in ('lastCommitSha', 'lastCommitMessage', 'lastCommitUrl'):
            entry.pop(f, None)
        entry.update(updatedAt=now, updatedAtSource='observed')
    else:
        entry['updatedAt'] = old['updatedAt']
    if commit and repo:
        sha, date, subject = commit
        if timestamp(date) and date <= now and re.fullmatch('[a-f0-9]{40}', sha):
            entry.update(lastCommitSha=sha, lastCommitMessage=' '.join(subject.split())[:240],
                         lastCommitUrl=f'https://github.com/{repo}/commit/{sha}',
                         updatedAt=date, updatedAtSource='commit')
    if version:
        entry.update(previousVersion=old['version'], versionUpdatedAt=now)
    if not old or meta or (changed and entry['changeType'] == 'metadata'):
        entry['metadataUpdatedAt'] = now
    return entry


def snapshots(sources):
    """Read the two publication branches in chronological order."""
    revisions = []
    for directory, ref, name in sources:
        for row in git(directory, 'log', '--format=%ct %H', ref, '--', name).splitlines():
            stamp, sha = row.split()
            revisions.append((int(stamp), directory, sha, name))
    for _, directory, sha, name in sorted(revisions, key=lambda r: r[0]):
        doc = json.loads(git(directory, 'show', sha + ':' + name))
        now = timestamp(doc.get('generatedAt'))
        if now:
            yield now, doc


def replay(sources, official):
    """Replay legacy observations once, oldest first, including removed scripts."""
    history = {}
    for now, doc in snapshots(sources):
        for item in doc['scripts']:
            if (item.get('trust', 'official') == 'official') != official:
                continue
            k = key(item)
            if item.get('repoId'):
                history.pop(legacy_key(item), None)
            old = history.get(k)
            if item.get('updatedAtSource'):
                history[k] = item
            else:
                history[k] = track(item, old, now)
    return history
