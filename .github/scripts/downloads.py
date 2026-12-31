"""Observed GitHub release downloads, independent of version and installation choice."""
import argparse
import json
import re
from datetime import datetime, timedelta
from pathlib import Path

import assets
import timeline

VERSION = 1
FIELDS = ('peakDownloadCount', 'totalDownloadCount', 'downloadCount7d',
          'downloadCount30d', 'downloadTrackedSince')


def cutoff(now, days):
    return (datetime.fromisoformat(now) - timedelta(days=days)).strftime('%Y-%m-%dT%H:%M:%SZ')


def observe(state, key, samples, now):
    """Keep each asset's high-water mark. A first observation is normally a baseline."""
    records = state.setdefault('downloadStats', {})
    record = records.get(key)
    if record and now < record['last']:
        return
    measured = False
    for sample in samples:
        asset_id = sample.get('id')
        count = sample.get('download_count')
        if not assets.valid_count(asset_id) or not asset_id or not assets.valid_count(count):
            continue
        if record is None:
            record = records[key] = dict(since=now, last=now, counts={}, deltas={})
        measured = True
        counts = record['counts']
        previous = counts.get(str(asset_id))
        at = now
        if previous is None:
            # A package created during tracking has a known zero starting point.
            # Backfilled packages may span several scans. Use the earliest
            # possible time for those downloads, never a spike on migration day.
            created = timeline.timestamp(sample.get('created_at'))
            previous = count
            if created and record['since'] < created <= now:
                previous = 0
                if created <= record['last']:
                    at = created
        counts[str(asset_id)] = max(previous, count)
        if count > previous:
            deltas = record['deltas']
            deltas[at] = deltas.get(at, 0) + count - previous
    if measured:
        record['last'] = now


def project(state, entry, now):
    """Expire rolling windows even on a cache hit or a failed release request."""
    record = state.get('downloadStats', {}).get(timeline.key(entry))
    if not record:
        return
    for field in FIELDS:
        entry.pop(field, None)
    counts = record['counts'].values()
    entry.update(peakDownloadCount=max(counts), totalDownloadCount=sum(counts),
                 downloadTrackedSince=record['since'])
    month = cutoff(now, 30)
    record['deltas'] = {t: n for t, n in record['deltas'].items() if t > month}
    if record['last'] > record['since']:
        for days in (7, 30):
            start = cutoff(now, days)
            if record['last'] > start:
                entry[f'downloadCount{days}d'] = sum(n for t, n in record['deltas'].items() if t > start)


def migrate(state, sources):
    """Replay both legacy indexes once, including IDs no longer visible on GitHub."""
    version = state.get('downloadStatsVersion')
    if version == VERSION:
        if not isinstance(state.get('downloadStats'), dict):
            raise ValueError('Missing download statistics')
        return
    if version is not None:
        raise ValueError('Unsupported download statistics version')
    state.setdefault('downloadStats', {})
    previous_urls = {}
    for now, doc in timeline.snapshots(sources):
        # A release may have republished an older community index unchanged.
        community_time = timeline.timestamp((doc.get('discover') or {}).get('generatedAt')) or now
        for entry in doc['scripts']:
            if 'releaseAssetId' not in entry or entry.get('status') == 'unavailable':
                continue
            at = now if entry.get('trust') == 'official' else community_time
            key = timeline.key(entry)
            url = entry.get('downloadUrl')
            created = entry.get('releasePublishedAt')
            if url:
                # Rolling tags keep their original publication date. A new ID
                # at the identical URL proves the asset has been replaced.
                prior_id = previous_urls.get((key, url))
                if prior_id and prior_id != entry['releaseAssetId']:
                    created = at
                previous_urls[key, url] = entry['releaseAssetId']
            observe(state, key, [{
                'id': entry['releaseAssetId'], 'download_count': entry.get('downloadCount'),
                'created_at': created,
            }], at)
    state['downloadStatsVersion'] = VERSION


def official(state, public, releases, now, repo, draft_tag=None):
    """Count exact official artifacts. Only the publishing job can include its own draft."""
    if not isinstance(releases, list):
        raise ValueError('Invalid official releases')
    packages = {}
    latest = None
    for release in releases:
        tag = release.get('tag_name') or ''
        if not re.fullmatch(r'scripts-\d+-\d+', tag) or release.get('prerelease'):
            continue
        staging = draft_tag is not None and tag == draft_tag
        published = timeline.timestamp(release.get('published_at'))
        if not staging and (release.get('draft') or not published):
            continue
        priority = (staging, published or '', tag)
        if latest is None or latest < priority:
            latest = priority
        for asset in release['assets']:
            # GitHub can use a temporary URL until it creates the tag. The
            # publisher reads its own draft by release ID and verifies its digest.
            if staging:
                if asset.get('state') != 'uploaded':
                    continue
            elif not assets.valid_asset(repo, tag, asset):
                continue
            packages.setdefault(asset['name'], []).append((priority, asset))
    for entry in public['scripts']:
        if entry.get('trust') != 'official':
            continue
        for field in ('downloadCount', 'releaseAssetId'):
            entry.pop(field, None)
        matches = packages.get(entry['slug'] + '.scripting', [])
        current = [asset for priority, asset in matches if priority == latest]
        if len(current) == 1:
            asset = current[0]
            package = entry['package']
            if (asset.get('digest') == 'sha256:' + package['sha256'] and asset['size'] == package['size']
                    and assets.valid_count(asset.get('download_count'))
                    and assets.valid_count(asset.get('id')) and asset['id']):
                entry.update(downloadCount=asset['download_count'], releaseAssetId=asset['id'])
        if draft_tag and (not latest or latest[2] != draft_tag or 'releaseAssetId' not in entry):
            raise ValueError('Missing or mismatched staged package: ' + entry['slug'])
        observe(state, timeline.key(entry), (asset for _, asset in matches), now)
        project(state, entry, now)


def main():
    """Capture retiring official releases before the publisher prunes them."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--registry', type=Path, required=True)
    parser.add_argument('--state', type=Path, required=True)
    parser.add_argument('--releases', type=Path, required=True)
    parser.add_argument('--draft-tag', required=True)
    parser.add_argument('--repo', required=True)
    args = parser.parse_args()
    public = json.loads(args.registry.read_bytes())
    state = json.loads(args.state.read_bytes())
    official(state, public, json.loads(args.releases.read_bytes()), public['generatedAt'], args.repo, args.draft_tag)
    for path, doc in ((args.registry, public), (args.state, state)):
        path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
