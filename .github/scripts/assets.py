"""Conservative per-repository release matching. No third-party asset is executed."""
import re
from collections import defaultdict
from urllib.parse import unquote
from timeline import timestamp

FIELDS = ('downloadUrl', 'packageSize', 'packageSha256', 'releaseTag', 'releasePublishedAt',
          'downloadCount', 'releaseNotes', 'releaseAssetId')


def normalize(name):
    return re.sub(r'[ _-]+', '-', name.casefold())


def match(entries, releases):
    owners = defaultdict(set)
    for e in entries:
        for n in (e['path'].split('/')[-1], e['slug'], e['name']):
            if not n or n in ('.', '..') or '/' in n or '\\' in n:
                continue
            owners[normalize(n)].add(e['id'])
            if e.get('versionSource') != 'fallback':
                for prefix in ('-', '-v'):
                    owners[normalize(n + prefix + e['version'])].add(e['id'])
    assets = defaultdict(list)
    for release in releases:
        if release.get('draft') or release.get('prerelease') or not timestamp(release.get('published_at')):
            continue
        for a in release.get('assets', []):
            name = a.get('name') or ''
            stem, _, ext = name.rpartition('.')
            matches = owners.get(normalize(stem), set())
            if len(matches) != 1 or ext.lower() not in ('scripting', 'zip'):
                continue
            if a.get('state') != 'uploaded' or not a.get('size') or '/' in name or '\\' in name:
                continue
            assets[next(iter(matches))].append((release, a))
    for entry in entries:
        for field in FIELDS:
            entry.pop(field, None)
        entry['installMethod'] = 'directory'
        candidates = []
        for release, asset in assets[entry['id']]:
            url = asset.get('browser_download_url', '')
            prefix = 'https://github.com/' + entry['repo'] + '/releases/download/'
            tag = release.get('tag_name', '')
            if not url.startswith(prefix) or not tag or tag in ('.', '..') or re.search(r'[?#\\]', url):
                continue
            parts = url[len(prefix):].split('/')
            if list(map(unquote, parts)) != [tag, asset['name']] or '/' in tag or '\\' in tag:
                continue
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
                     packageSize=asset['size'], downloadCount=asset.get('download_count', 0))
        if asset.get('id'):
            entry['releaseAssetId'] = asset['id']
        digest = asset.get('digest') or ''
        if re.fullmatch('sha256:[a-f0-9]{64}', digest):
            entry['packageSha256'] = digest[7:]
        if release.get('body') and len(entries) == 1:
            entry['releaseNotes'] = release['body'].strip()[:600]
