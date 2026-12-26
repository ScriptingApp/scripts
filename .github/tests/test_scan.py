import copy
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import assets
import discover
import merge_registry
import timeline

DAY = '2026-12-20T00:00:00Z'
NEXT = '2026-12-21T00:00:00Z'
REPO = dict(id=5, full_name='sample/tools', default_branch='main', stargazers_count=2)
HEAD = 'a' * 40


class Client:
    def __init__(self):
        self.head = HEAD
        self.downloads = 0
        self.files = {'script.json': b'{"name":"Tools","icon":"bolt","color":"red","version":"1.0.0"}',
                      'index.tsx': b'// original'}
        self.assets = []

    def commit(self, item, ref, path=None):
        return self.head, DAY, 'Example'

    def releases(self, item):
        return self.assets

    def archive(self, item, sha):
        self.downloads += 1
        return self.files


def release(name='tools.scripting', tag='v1.0.0'):
    return dict(published_at=NEXT, tag_name=tag, assets=[dict(
        state='uploaded', name=name, id=25, size=10, download_count=23,
        digest='sha256:' + 'c' * 64,
        browser_download_url=f'https://github.com/sample/tools/releases/download/{tag}/{name}')])


class Scanner(unittest.TestCase):
    def setUp(self):
        self.state = {}
        self.client = Client()
        self.prev = {'scripts': []}
        self.first = self.run_scan(now=DAY)[0]

    def run_scan(self, repos=(REPO,), now=NEXT):
        entries, self.stats, _ = discover.scan(repos, self.prev, self.state, now, self.client)
        self.prev = {'scripts': entries}
        return entries

    def test_cache_noop_and_asset_refresh(self):
        self.assertEqual(self.run_scan(), [self.first])
        self.assertEqual(self.state['repos']['5']['lastSeenAt'], NEXT)
        self.client.assets = [release()]
        e = self.run_scan()[0]
        self.assertEqual(self.client.downloads, 1)
        self.assertEqual(e['packageSha256'], 'c' * 64)
        self.assertEqual(e['downloadCount'], 23)
        self.assertEqual(e['installChangedAt'], NEXT)
        self.assertEqual(e['changeDetectedAt'], DAY)
        self.assertEqual(e['updatedAt'], DAY)
        with patch.object(self.client, 'releases', side_effect=OSError()):
            self.assertEqual(self.run_scan()[0], e)
        with patch.object(discover, 'CACHE_VERSION', 'changed'):
            self.run_scan()
        self.assertEqual(self.client.downloads, 2)

    def test_transient_failure_and_recovery(self):
        with patch.object(self.client, 'commit', side_effect=TimeoutError()):
            for _ in range(4):
                self.assertEqual(self.run_scan()[0]['status'], 'unavailable')
        self.assertEqual(self.run_scan(), [self.first])
        self.assertEqual(self.run_scan([])[0]['status'], 'unavailable')
        self.assertEqual(self.run_scan([])[0]['status'], 'unavailable')
        self.assertEqual(self.run_scan([]), [])
        self.assertEqual(self.run_scan()[0]['addedAt'], DAY)

    def test_bad_archive_and_incomplete_search(self):
        with self.assertRaises(OSError):
            discover.parse_archive(b'incomplete')
        with patch.object(discover, 'search_page', return_value={'total_count': 2, 'items': [REPO]}):
            with self.assertRaises(ValueError):
                discover.search_all('test', None)
        client = discover.GitHub(None)
        client.remaining = 0
        with self.assertRaises(RuntimeError):
            client.commit(REPO, 'main')

    def test_versions_access_metadata_and_dates(self):
        self.client.head = 'b' * 40
        self.client.files['script.json'] = json.dumps(dict(
            name='Tools', icon='bolt', color='green', version='0.9.0', permissions=['futurePermission'],
            localizedNames={'zh': '工具'}, platforms=['iOS'], dependencies=['example'])).encode()
        self.client.files['widget.tsx'] = b'// widget'
        e = self.run_scan()[0]
        self.assertEqual(e['changeType'], 'rollback')
        self.assertEqual((e['previousVersion'], e['versionUpdatedAt']), ('1.0.0', NEXT))
        self.assertEqual(e['accessChanges']['capabilitiesAdded'], ['widget'])
        self.assertEqual(e['accessChanges']['permissionsAdded'], ['futurePermission'])
        self.assertEqual((e['languages'], e['platforms'], e['dependencies']), (['zh'], ['ios'], ['example']))
        self.client.head = 'd' * 40
        self.client.files['README.md'] = b'docs'
        changed = self.run_scan()[0]
        self.assertEqual(changed['changeType'], 'metadata')
        self.assertIn('/blob/main/README.md', changed['readmeUrl'])
        self.assertEqual(changed['accessChanges'], e['accessChanges'])
        self.assertEqual(changed['versionUpdatedAt'], NEXT)
        self.assertEqual(changed['updatedAt'], DAY)

    def test_commit_fallback_retried_for_script_directory(self):
        self.client.head = 'd' * 40
        self.client.files = {'src/' + k: v for k, v in self.client.files.items()}
        self.client.files['scripting-repo.json'] = b'{"schemaVersion":1,"scripts":[{"slug":"module","path":"src"}]}'
        with patch.object(self.client, 'commit', side_effect=[(self.client.head, DAY, 'repo'), OSError()]):
            e = self.run_scan()[0]
        self.assertEqual((e['updatedAtSource'], e['updatedAt']), ('observed', NEXT))
        recovered = self.run_scan()[0]
        self.assertEqual((recovered['updatedAtSource'], recovered['updatedAt']), ('commit', DAY))
        self.assertEqual(recovered['changeDetectedAt'], NEXT)

    def test_package_rejections(self):
        for invalid in (release('tool.scripting'), release(tag='v9.0.0'),
                        dict(release(), prerelease=True), dict(release(), draft=True),
                        dict(release(), published_at='2026-01-01T00:00:00Z')):
            assets.match([self.first], [invalid])
            self.assertEqual(self.first['installMethod'], 'directory')
        bad = release()
        bad['assets'][0]['browser_download_url'] = 'https://github.com/evil/other/releases/download/v1.0.0/tools.scripting'
        assets.match([self.first], [bad])
        self.assertNotIn('downloadUrl', self.first)
        other = dict(self.first, id='github:5:other', slug='other')
        assets.match([self.first, other], [release()])
        self.assertNotIn('downloadUrl', self.first)
        self.assertNotIn('downloadUrl', other)

    def test_aliases_and_noop_merge(self):
        official = {'generatedAt': DAY, 'scripts': [dict(slug='tools', trust='official')]}
        entries = self.run_scan([REPO, dict(REPO, id=6, full_name='another/tools')])
        result, _ = merge_registry.merge(official, {'scripts': entries}, None, 4, DAY)
        self.assertEqual(len({e['slug'] for e in result['scripts']}), 3)
        for e in result['scripts'][1:]:
            self.assertEqual(e['id'], timeline.key(e))
            self.assertEqual(e['originalSlug'], 'tools')
        updated, _ = merge_registry.merge(result, result, copy.deepcopy(result), 5, NEXT)
        self.assertEqual(updated, result)

    def test_reused_repo_name_does_not_inherit_dates(self):
        replacement = self.run_scan([dict(REPO, id=9)])[0]
        self.assertNotEqual(replacement['id'], self.first['id'])
        self.assertEqual(replacement['addedAt'], NEXT)


if __name__ == '__main__':
    unittest.main()
