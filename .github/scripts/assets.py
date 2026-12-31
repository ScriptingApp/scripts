"""Conservative per-repository release matching. No third-party asset is executed."""
import re
from collections import defaultdict
from urllib.parse import unquote
from timeline import timestamp

FIELDS = ('downloadUrl', 'packageSize', 'packageSha256', 'releaseTag', 'releasePublishedAt',
          'downloadCount', 'releaseNotes', 'releaseAssetId')


def normalize(name):
    return re.sub(r'[ _-]+', '-', name.casefold())


def valid_asset(repo, tag, asset):
    name = asset.get('name') or ''
    url = asset.get('browser_download_url') or ''
    prefix = 'https://github.com/' + repo + '/releases/download/'
    if (asset.get('state') != 'uploaded' or not valid_count(asset.get('size')) or not asset['size'] or not name
            or not tag or tag in ('.', '..') or re.search(r'[/\\]', name + tag)
            or not url.startswith(prefix) or re.search(r'[?#\\]', url)):
        return False
    return list(map(unquote, url[len(prefix):].split('/'))) == [tag, name]


def valid_count(value):
    return type(value) is int and value >= 0


def match(entries, releases):
    """Choose installable packages and separately return all attributable assets."""
    names = defaultdict(set)
    by_id = {e['id']: e for e in entries}
    owners = defaultdict(set)
    for e in entries:
        for n in (e['path'].split('/')[-1], e['slug'], e['name']):
            if not n or n in ('.', '..') or '/' in n or '\\' in n:
                continue
            names[normalize(n)].add(e['id'])
            owners[normalize(n)].add(e['id'])
            if e.get('versionSource') != 'fallback':
                for prefix in ('-', '-v'):
                    owners[normalize(n + prefix + e['version'])].add(e['id'])
    observed = defaultdict(list)
    assets = defaultdict(list)
    for release in releases:
        if release.get('draft') or release.get('prerelease') or not timestamp(release.get('published_at')):
            continue
        for a in release.get('assets', []):
            name = a.get('name') or ''
            stem, _, ext = name.rpartition('.')
            if ext.lower() not in ('scripting', 'zip'):
                continue
            stem = normalize(stem)
            matches = owners.get(stem, set())
            # A historical version suffix can identify a package for statistics
            # only. Skip ambiguous owners, including literal versioned names.
            base = re.sub(r'-v?\d+\.\d+\.\d+$', '', stem)
            ids = matches or names.get(base, set())
            if len(ids) != 1:
                continue
            key = next(iter(ids))
            if not valid_asset(by_id[key]['repo'], release.get('tag_name'), a):
                continue
            observed[key].append(a)
            if matches:
                assets[key].append((release, a))
    for entry in entries:
        for field in FIELDS:
            entry.pop(field, None)
        entry['installMethod'] = 'directory'
        candidates = []
        for release, asset in assets[entry['id']]:
            tag = release['tag_name']
            # A repository-wide tag is not a script version in a multi-script repo.
            if len(entries) == 1 and re.fullmatch(r'v?\d+\.\d+\.\d+', tag):
                if entry.get('versionSource') != 'fallback' and tag.lstrip('v') != entry['version']:
                    continue
            date = timestamp(asset.get('updated_at')) or release['published_at']
            if entry.get('updatedAtSource') == 'commit' and date < entry['updatedAt']:
                continue
            candidates.append(((release['published_at'], asset['name'].lower().endswith('.scripting')), release, asset))
        if not candidates:
            continue
        candidates.sort(key=lambda x: x[0], reverse=True)
        if len(candidates) > 1 and candidates[0][0] == candidates[1][0]:
            continue
        _, release, asset = candidates[0]
        entry.update(installMethod='release', releaseTag=release['tag_name'],
                     releasePublishedAt=release['published_at'], downloadUrl=asset['browser_download_url'],
                     packageSize=asset['size'])
        if valid_count(asset.get('download_count')):
            entry['downloadCount'] = asset['download_count']
        if valid_count(asset.get('id')) and asset['id']:
            entry['releaseAssetId'] = asset['id']
        digest = asset.get('digest') or ''
        if re.fullmatch('sha256:[a-f0-9]{64}', digest):
            entry['packageSha256'] = digest[7:]
        if release.get('body') and len(entries) == 1:
            entry['releaseNotes'] = release['body'].strip()[:600]
    return observed
