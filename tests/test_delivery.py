"""Check the real delivery, registration and local server boundaries."""
import json
import re
import shutil
import tempfile
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path

from fixtures import SKILL, build, register, run_prepare
from prepare import credit, identity, prepare
from vista import server_for


class Registration(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.folder = build(self.root)
        self.manifest = self.folder / 'vista.json'
        self.index = self.folder / 'ui/index.html'

    def test_self_contained_skill(self):
        expected = {'SKILL.md', 'agents/openai.yaml', 'references/integration.md',
                    'scripts/prepare.py', 'scripts/vista.py',
                    'assets/index.html', 'assets/vista.js', 'assets/vista.css', 'assets/vista-icons.js'}
        present = {f.relative_to(SKILL).as_posix() for f in SKILL.rglob('*')
                   if f.is_file() and '__pycache__' not in f.parts}
        self.assertEqual(present, expected)
        self.assertEqual(identity()['name'], 'finn-ui-vista')
        self.assertEqual(identity()['author'], '© Finn')
        self.assertIn(f'content="{credit(identity())}"', self.index.read_text('utf-8'))
        for doc in SKILL.rglob('*.md'):
            for ref in re.findall(r'\]\(([^)]+)\)', doc.read_text('utf-8')):
                if not ref.startswith('https://'):
                    target = (doc.parent / ref.split('#')[0]).resolve()
                    self.assertTrue(target.is_relative_to(SKILL) and target.exists(), ref)

    def test_real_command_registers_only_once_without_editing_ui(self):
        def contents():
            return {f.name: f.read_bytes() for f in (self.folder / 'ui').iterdir()}
        before = contents()
        self.assertNotEqual(run_prepare(self.folder, '--check').returncode, 0)
        self.assertFalse(self.manifest.exists())
        created = run_prepare(self.folder)
        self.assertEqual(created.returncode, 0, created.stderr)
        self.assertEqual(created.stdout.strip(), credit(identity()))
        stamp = self.manifest.read_bytes()
        self.assertEqual(json.loads(stamp), {'generator': identity()})
        for args in (['--check'], []):
            result = run_prepare(self.folder, *args)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(self.manifest.read_bytes(), stamp)
        self.assertEqual(contents(), before)
        self.assertEqual({f.name for f in self.folder.iterdir()}, {'ui', 'vista.json'})

    def test_check_does_not_upgrade_a_stale_receipt(self):
        data = {'generator': dict(identity(), version='v0.0.1'), 'note': 'owned by delivery'}
        original = json.dumps(data).encode()
        self.manifest.write_bytes(original)
        with self.assertRaises(ValueError):
            prepare(self.folder, check=True)
        self.assertEqual(self.manifest.read_bytes(), original)
        prepare(self.folder)
        self.assertEqual(json.loads(self.manifest.read_bytes()), dict(data, generator=identity()))

    def test_reject_foreign_newer_or_malformed_receipt(self):
        for other in (dict(identity(), version='v999.0.0'), dict(identity(), name='elsewhere'),
                      dict(identity(), extra=True), None, 'someone'):
            raw = json.dumps({'generator': other}).encode()
            self.manifest.write_bytes(raw)
            with self.subTest(other=other), self.assertRaises(ValueError):
                prepare(self.folder)
            self.assertEqual(self.manifest.read_bytes(), raw)

    def test_missing_home_page_even_when_android_page_exists(self):
        android = self.folder / 'ui/android'
        android.mkdir()
        shutil.copyfile(self.index, android / 'index.html')
        self.manifest.write_text(json.dumps({'views': [{'source': 'android/index.html'}],
                                              'generator': identity()}), 'utf-8')
        self.index.unlink()
        with self.assertRaisesRegex(ValueError, 'ui/index.html'):
            prepare(self.folder, check=True)

    def test_stale_or_unsigned_ui_cannot_be_restamped(self):
        original = self.index.read_text('utf-8')
        prepare(self.folder)
        before = self.manifest.read_bytes()
        for bad in (original.replace(identity()['version'], 'v0.0.1'),
                    original.replace('generator', 'product-author'),
                    original.replace('© Finn', 'another author'), original + original):
            self.index.write_text(bad, 'utf-8')
            for check in (True, False):
                with self.assertRaises(ValueError):
                    prepare(self.folder, check=check)
                self.assertEqual(self.index.read_text('utf-8'), bad)
                self.assertEqual(self.manifest.read_bytes(), before)

    def test_missing_entry_assets_block_registration_and_check(self):
        prepare(self.folder)
        for name in ('workbench.js', 'vista.css'):
            f = self.folder / 'ui' / name
            saved = f.read_bytes()
            f.unlink()
            for check in (True, False):
                with self.subTest(name=name, check=check), self.assertRaisesRegex(ValueError, name):
                    prepare(self.folder, check=check)
            f.write_bytes(b'')
            with self.assertRaises(ValueError):
                prepare(self.folder)
            f.write_bytes(saved)
        prepare(self.folder, check=True)

    def test_bundled_asset_paths_and_preloads(self):
        static = self.folder / 'ui/static'
        static.mkdir()
        html = self.index.read_text('utf-8')
        html = html.replace('./workbench.js', './static/app-ab.js?rev=1').replace(
            './vista.css', 'static/main-cn.css').replace('</head>',
            '<link rel="modulepreload" href="./static/imports.js"></head>')
        self.index.write_text(html, 'utf-8')
        (self.folder / 'ui/workbench.js').rename(static / 'app-ab.js')
        (self.folder / 'ui/vista.css').rename(static / 'main-cn.css')
        with self.assertRaisesRegex(ValueError, 'imports.js'):
            prepare(self.folder)
        (static / 'imports.js').write_text('export {}', 'utf-8')
        prepare(self.folder)
        prepare(self.folder, check=True)

    def test_local_files_and_directory_id(self):
        invalid = build(self.root, 'Save-Demo')
        with self.assertRaises(ValueError):
            prepare(invalid)
        self.assertFalse((invalid / 'vista.json').exists())
        html = self.index.read_text('utf-8')
        for src in ('https://example.invalid/x.js', '//example.invalid/a.js', '/workbench.js',
                    'ui/../workbench.js', './vista.css', '', 'workbench.js:other'):
            self.index.write_text(html.replace('./workbench.js', src), 'utf-8')
            with self.subTest(src=src), self.assertRaises(ValueError):
                prepare(self.folder)
        self.assertFalse(self.manifest.exists())


class LocalDelivery(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.folder = register(self.root)
        self.server = server_for(self.root, 'save')
        threading.Thread(target=self.server.serve_forever, kwargs={'poll_interval': .02}, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def get(self, url, host=None):
        conn = HTTPConnection('127.0.0.1', self.server.server_port, timeout=4)
        try:
            conn.request('GET', url, headers={'Host': host} if host else {})
            r = conn.getresponse()
            return r.status, dict(r.getheaders()), r.read()
        finally:
            conn.close()

    def test_all_entry_points_reach_the_same_page(self):
        query = '?view=tiles&size=Phone'
        for path in ('/', '/save', '/save/', '/save/ui'):
            code, headers, _ = self.get(path + query)
            self.assertEqual((code, headers['Location']), (302, '/save/ui/' + query))
        code, h, html = self.get('/save/ui/' + query)
        self.assertEqual(code, 200)
        self.assertEqual(html, (self.folder / 'ui/index.html').read_bytes())
        self.assertIn('frame-src https://prd.airdroid.com', h['Content-Security-Policy'])
        self.assertEqual(h['Cache-Control'], 'no-store')
        self.assertEqual(h['Referrer-Policy'], 'no-referrer')
        self.assertEqual(h['X-Content-Type-Options'], 'nosniff')
        self.assertEqual(json.loads(self.get('/save/vista.json')[2]), {'generator': identity()})

    def test_new_delivery_and_rebuild_need_no_restart(self):
        folder = register(self.root, 'reminders')
        self.assertEqual(self.get('/reminders/ui/')[0], 200)
        for name, mime in (('vista.js', 'text/javascript'), ('vista.css', 'text/css')):
            self.assertTrue(self.get('/reminders/ui/' + name)[1]['Content-Type'].startswith(mime))
        (folder / 'ui/workbench.js').write_bytes(b'// changed')
        self.assertEqual(self.get('/reminders/ui/workbench.js')[2], b'// changed')
        (folder / 'ui/workbench.js').unlink()
        self.assertEqual(self.get('/reminders/ui/')[0], 404)

    def test_unregistered_delivery_does_not_serve_files(self):
        manifest = self.folder / 'vista.json'
        for bad in (None, '', '{}', '[]', '{"generator":{"name":"other"}}'):
            if bad is None:
                manifest.unlink()
            else:
                manifest.write_text(bad, 'utf-8')
            self.assertEqual(self.get('/save/ui/vista.js')[0], 404)
            self.assertEqual(self.get('/save/')[0], 404)
            with self.assertRaises(ValueError):
                server_for(self.root, 'save')

    def test_incomplete_delivery_exposes_neither_receipt_nor_other_assets(self):
        (self.folder / 'ui/extra.html').write_text('<p>private</p>', 'utf-8')
        (self.folder / 'ui/index.html').unlink()
        for name in ('vista.json', 'ui/', 'ui/extra.html', 'ui/workbench.js'):
            with self.subTest(path=name):
                self.assertEqual(self.get('/save/' + name)[0], 404)

    def test_serve_recorded_build_without_relabeling_it(self):
        manifest = self.folder / 'vista.json'
        old = json.dumps({'generator': dict(identity(), version='v0.0.1')}).encode()
        manifest.write_bytes(old)
        self.assertEqual(self.get('/save/ui/')[0], 404)
        page = self.folder / 'ui/index.html'
        page.write_text(page.read_text('utf-8').replace(identity()['version'], 'v0.0.1'), 'utf-8')
        self.assertEqual(self.get('/save/ui/')[0], 200)
        self.assertEqual(manifest.read_bytes(), old)

    def test_boundaries(self):
        (self.folder / 'secret.html').write_text('private')
        for f in ('password.txt', 'item.py', '.token.js'):
            (self.folder / 'ui' / f).write_text('private')
        for path in ('/save/secret.html', '/save/ui/%2e%2e/secret.html',
                     '/save/ui/..%5csecret.html', '/save/ui/%00.js', '/save/ui/.token.js',
                     '/save/ui/item.py', '/save/ui/password.txt', '/save/ui/index.html:stream',
                     '/save/ui//index.html', '/save/ui/C:/index.html', '/save/ui/%252e%252e/secret.html',
                     '/vista.py', '/.git/config', '/.local/', '/view/save', '/unknown/', '/save/prd',
                     '/design-system/index.html', '/workbench.js', '/reader.py'):
            with self.subTest(path=path):
                self.assertEqual(self.get(path)[0], 404)
        self.assertEqual(self.get('/save/', 'example.org')[0], 403)

    def test_symlink(self):
        target = self.folder / 'secret.html'
        target.write_text('private')
        alias = self.folder / 'ui/alias.html'
        try:
            alias.symlink_to(target)
        except OSError as exc:
            self.skipTest(str(exc))
        self.assertEqual(self.get('/save/ui/alias.html')[0], 404)


if __name__ == '__main__':
    unittest.main()
