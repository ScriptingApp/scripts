import copy
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import assets
import discover
import downloads
import timeline
from test_scan import Client, DAY, NEXT, REPO, release

LATER = '2026-12-22T00:00:00Z'
WEEK = '2026-12-28T00:00:00Z'
MONTH = '2027-01-20T00:00:00Z'
ENTRY = dict(slug='tools', repoId=5, repo='sample/tools', trust='unverified')
KEY = timeline.key(ENTRY)


def sample(ident, count, created_at=None):
    return dict(id=ident, download_count=count, created_at=created_at)


class DownloadHistory(unittest.TestCase):
    def setUp(self):
        self.state = {}

    def read(self, when, *samples):
        downloads.observe(self.state, KEY, samples, when)
        entry = ENTRY.copy()
        downloads.project(self.state, entry, when)
        return entry

    def test_asset_maxima_and_exact_window_expiration(self):
        first = self.read(DAY, sample(20, 100), sample(21, 60))
        self.assertEqual((first['peakDownloadCount'], first['totalDownloadCount']), (100, 160))
        self.assertNotIn('downloadCount7d', first)
        updates = [sample(20, 104), sample(20, 104), sample(21, 50),
                   sample(22, 8, NEXT), sample(23, 5, NEXT), sample(24, 35, DAY)]
        entry = self.read(NEXT, *updates)
        self.assertEqual((entry['totalDownloadCount'], entry['downloadCount7d']), (212, 17))
        self.assertEqual(self.read(NEXT, *updates), entry)
        later = self.read(LATER, sample(21, 60), sample(22, 9))
        self.assertEqual(later['downloadCount7d'], 18)
        week = self.read(WEEK, sample(22, 9))
        self.assertEqual((week['downloadCount7d'], week['downloadCount30d']), (1, 18))
        month = self.read(MONTH, sample(22, 9))
        self.assertEqual((month['downloadCount7d'], month['downloadCount30d']), (0, 1))
        self.assertEqual((month['totalDownloadCount'], month['peakDownloadCount']), (213, 104))
        self.assertEqual(month['downloadTrackedSince'], DAY)
        self.assertEqual(self.state['downloadStats'][KEY]['deltas'], {LATER: 1})

    def test_unknown_is_distinct_from_zero(self):
        for bad in (None, -1, False, 1.2, '10'):
            self.assertEqual(self.read(DAY, sample(0, 3), sample(bad, 10), sample(5, bad)), ENTRY)
        self.assertEqual(self.read(DAY, sample(5, 0))['totalDownloadCount'], 0)
        self.assertEqual(self.read(NEXT, sample(5, 0))['downloadCount7d'], 0)
        self.assertNotIn('downloadCount7d', self.read(WEEK))
        self.assertEqual(self.read(MONTH)['totalDownloadCount'], 0)

    def test_backfilled_assets_do_not_inflate_the_latest_week(self):
        self.read(DAY, sample(1, 10))
        self.read(LATER, sample(1, 10))
        entry = self.read(WEEK, sample(2, 80, NEXT), sample(3, 30, LATER))
        self.assertEqual((entry['downloadCount7d'], entry['downloadCount30d']), (30, 110))

    def test_migration_replayed_once_with_alias_rename_and_rolling_tag(self):
        old = dict(ENTRY, downloadUrl='https://github.com/sample/tools/releases/download/latest/tools.zip',
                   releasePublishedAt='2025-01-01T00:00:00Z', releaseAssetId=10, downloadCount=100)
        alias = dict(old, slug='tools-scoped', originalSlug='tools', downloadCount=105)
        newer = dict(old, releaseAssetId=11, downloadCount=3)
        docs = [(DAY, {'scripts': [old]}), (NEXT, {'scripts': [alias]}),
                (LATER, {'scripts': [newer]}), (LATER, {'scripts': [newer]})]
        with patch.object(timeline, 'snapshots', return_value=docs) as replay:
            downloads.migrate(self.state, [])
            downloads.migrate(self.state, [])
            replay.assert_called_once()
        renamed = dict(ENTRY, repo='renamed/tools')
        downloads.project(self.state, renamed, LATER)
        self.assertEqual((renamed['peakDownloadCount'], renamed['totalDownloadCount']), (105, 108))
        self.assertEqual(renamed['downloadCount7d'], 8)
        reused = dict(ENTRY, repoId=7)
        downloads.project(self.state, reused, LATER)
        self.assertNotIn('totalDownloadCount', reused)

    def test_outdated_assets_count_without_changing_install_target(self):
        client = Client()
        old = release('tools-v0.9.0.zip', 'v0.9.0')
        old['assets'][0].update(id=24, download_count=300)
        stale = release('tools.scripting', 'v1.0.0')
        stale['published_at'] = '2026-01-01T00:00:00Z'
        stale['assets'][0].update(id=20, download_count=75)
        client.assets = [old, stale, release()]
        with patch.object(client, 'releases', wraps=client.releases) as fetch:
            rows, _, _ = discover.scan([REPO], {}, self.state, NEXT, client)
            fetch.assert_called_once()
        entry = rows[0]
        self.assertEqual((entry['releaseAssetId'], entry['downloadCount']), (25, 23))
        self.assertEqual((entry['peakDownloadCount'], entry['totalDownloadCount']), (300, 398))
        client.assets = []
        rows, stats, _ = discover.scan([REPO], {'scripts': rows}, self.state, LATER, client)
        self.assertEqual(stats['cached'], 1)
        self.assertEqual(rows[0]['installMethod'], 'directory')
        self.assertNotIn('downloadCount', rows[0])
        self.assertEqual(rows[0]['totalDownloadCount'], 398)
        with patch.object(client, 'releases', side_effect=TimeoutError()):
            failed, _, _ = discover.scan([REPO], {'scripts': rows}, self.state, LATER, client)
        self.assertEqual(failed, rows)
        client.assets = [release()]
        client.assets[0]['assets'][0].update(id=42, download_count=2, created_at=LATER)
        updated, _, _ = discover.scan([REPO], {'scripts': rows}, self.state, LATER, client)
        self.assertEqual(updated[0]['totalDownloadCount'], 400)
        self.assertEqual(updated[0]['downloadCount7d'], 2)
        self.assertEqual(updated[0]['changeDetectedAt'], entry['changeDetectedAt'])

    def test_untrusted_or_ambiguous_assets_are_ignored(self):
        entry = dict(ENTRY, id=KEY, version='1.0.0', name='Tools', path='.')
        other = dict(entry, slug='other', id='github:5:other')
        self.assertFalse(assets.match([entry, other], [release()]).get(KEY))
        foreign = release()
        foreign['assets'][0]['browser_download_url'] = 'https://github.com/other/tools/releases/download/v1.0.0/tools.scripting'
        bad = [foreign, dict(release(), draft=True), dict(release(), prerelease=True),
               release('tools-malware.zip'), release('tools.json')]
        self.assertFalse(assets.match([entry], bad).get(KEY))

    def test_official_packages_include_retired_assets_and_verify_new_digest(self):
        package = dict(url='https://github.com/sample/tools/releases/latest/download/tools.scripting',
                       size=10, sha256='c' * 64)
        entry = dict(slug='tools', package=package, trust='official', updatedAt=DAY)
        public = {'scripts': [entry, ENTRY.copy()]}
        old = release(tag='scripts-12-1')
        staged = dict(release(tag='scripts-13-1'), draft=True, published_at=None)
        staged['assets'][0].update(id=26, download_count=0)
        feeds = [staged, old, release('registry.json', 'scripts-11-1')]
        downloads.official(self.state, public, feeds, NEXT, 'sample/tools')
        self.assertEqual(entry['downloadCount'], 23)
        downloads.official(self.state, public, feeds, LATER, 'sample/tools', 'scripts-13-1')
        self.assertEqual((entry['downloadCount'], entry['totalDownloadCount']), (0, 23))
        self.assertEqual(entry['releaseAssetId'], 26)
        self.assertEqual(entry['updatedAt'], DAY)
        self.assertEqual(public['scripts'][1], ENTRY)
        self.assertNotIn('downloadUrl', entry)
        bad = copy.deepcopy(staged)
        bad['assets'][0]['digest'] = 'sha256:' + '0' * 64
        with self.assertRaises(ValueError):
            downloads.official(self.state, public, [bad], LATER, 'sample/tools', 'scripts-13-1')
        downloads.official(self.state, public, [dict(bad, draft=False, published_at=LATER)], LATER, 'sample/tools')
        self.assertNotIn('downloadCount', entry)
        self.assertEqual(entry['totalDownloadCount'], 23)


if __name__ == '__main__':
    unittest.main()
