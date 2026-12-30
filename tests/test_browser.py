"""Launch through the public CLI and operate only isolated local UI examples."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

from fixtures import LINK, command, register


class Workbench(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        cls.root = Path(temp.name).resolve()
        register(cls.root)
        proc = subprocess.Popen(command('vista.py', cls.root, '--open', 'save', '--port', '0'),
                                cwd=cls.root, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                text=True, encoding='utf-8')
        cls.addClassCleanup(proc.stdout.close)
        cls.addClassCleanup(proc.stderr.close)
        cls.addClassCleanup(proc.wait, timeout=6)
        cls.addClassCleanup(proc.terminate)
        cls.printed = proc.stdout.readline().strip()
        if not cls.printed:
            raise RuntimeError(proc.stderr.read())
        cls.base = 'http://' + urlsplit(cls.printed).netloc
        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        cls.browser = pw.chromium.launch()
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = page = self.browser.new_page(viewport={'width': 1359, 'height': 769},
                                                  reduced_motion='reduce')
        self.addCleanup(page.close)
        page.set_default_timeout(5000)
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(self.base + '/') else r.abort())
        self.errors = []
        page.on('pageerror', lambda e: self.errors.append(str(e)))
        page.on('response', lambda r: self.errors.append((r.status, r.url)) if r.status >= 400 else None)

    def tearDown(self):
        self.assertFalse(self.errors)

    def click(self, name):
        self.page.get_by_role('button', name=name, exact=True).click()

    def desktop(self, with_prd=True, views=None):
        if views is None:
            views = [dict(id=f's{i}', title=f'Screen {i}') for i in range(36)]
        code = """
import {startVista} from './vista.js';
startVista({
  title:'组件', prd:PRD_LINK, views:SCREENS,
  sizes:{small:[360,740],large:[412,860]},
  mount(host, id, {readOnly}){
    window.live=(window.live||0)+1;
    const button=document.createElement('button');
    if(readOnly)button.dataset.preview=id;
    host.append(button);
    if(!readOnly)button.onclick=()=>button.textContent='Saved';
    return {render(id){button.textContent=id},unmount(){window.live--;button.remove()}};
  }
});
""".replace('PRD_LINK', json.dumps(LINK if with_prd else None)).replace('SCREENS', json.dumps(views))
        folder = register(self.root, self._testMethodName, code)
        self.page.goto(f'{self.base}/{folder.name}/ui/?view=single#s0')
        self.page.locator('#object button').wait_for()

    def test_printed_url_opens_the_documented_example_at_top_level(self):
        page = self.page
        self.assertEqual(self.printed, self.base + '/save/ui/')
        page.goto(self.printed)
        self.assertEqual(len(page.frames), 1)
        button = page.get_by_role('button', name='保存', exact=True)
        self.assertTrue(button.evaluate("""b=>{
          const r=b.getBoundingClientRect();
          return b.ownerDocument===window.top.document &&
                 document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===b;
        }"""))
        self.click('平铺走查')
        button.click()
        self.click('单页查看 · 待保存')
        self.assertEqual(page.locator('#object button').inner_text(), '已保存')
        self.click('平铺走查')
        page.keyboard.press('r')
        self.assertEqual(page.locator('#object button').inner_text(), '保存')
        page.goto(self.base + '/?view=tiles#saved')
        self.assertEqual(page.url, self.printed + '?view=tiles#saved')
        self.assertEqual(page.locator('#object button').inner_text(), '已保存')
        self.assertEqual(len(page.frames), 1)
        self.assertFalse(page.locator('#settingsToggle').is_visible())

    def test_cross_group_navigation_loads_business_module_once(self):
        page = self.page
        requests = []
        page.on('request', lambda r: requests.append(r.url) if r.url.endswith('/workbench.js') else None)
        views = [dict(id=f's{i}', title=f'Screen {i}', group=f'Group {i//10}') for i in range(50)]
        self.desktop(with_prd=False, views=views)
        self.click('平铺走查')
        page.keyboard.press('m')
        for i in (49, 0, 49, 0):
            page.locator('#tree button').nth(i).click()
            self.assertEqual(page.locator('#object button').inner_text(), f's{i}')
            page.wait_for_function("""()=>{
              const r=document.querySelector('.tileItem[aria-current=true]').getBoundingClientRect();
              const c=document.querySelector('#canvas').getBoundingClientRect();
              return r.top>=c.top-1 && r.bottom<=c.bottom+1;
            }""")
        self.assertEqual(len(requests), 1)
        self.assertEqual(len(page.frames), 1)

    def test_view_memory_and_tools_survive_switches(self):
        page = self.page
        self.desktop(with_prd=False)
        directory = page.locator('#directory')
        self.assertEqual(directory.get_attribute('aria-expanded'), 'true')
        page.keyboard.press('m')
        page.keyboard.press('1')
        self.click('平铺走查')
        self.assertEqual(directory.get_attribute('aria-expanded'), 'false')
        page.keyboard.press('m')
        page.keyboard.press('ArrowDown')
        self.assertEqual(page.locator('#object button').inner_text(), 's1')
        page.keyboard.press('f')
        page.keyboard.press('f')
        self.assertEqual(page.locator('[data-tool=hand]').get_attribute('aria-pressed'), 'true')
        self.assertEqual(directory.get_attribute('aria-expanded'), 'true')
        self.click('单页预览')
        self.assertEqual(directory.get_attribute('aria-expanded'), 'false')
        self.assertEqual(page.locator('#object button').inner_text(), 's1')
        page.keyboard.press('2')
        page.keyboard.down('Space')
        self.assertEqual(page.locator('[data-tool=hand]').get_attribute('aria-pressed'), 'true')
        page.keyboard.up('Space')
        self.assertEqual(page.locator('[data-tool=laser]').get_attribute('aria-pressed'), 'true')
        page.reload()
        page.locator('#object button').wait_for()
        self.assertEqual(directory.get_attribute('aria-expanded'), 'false')
        self.click('平铺走查')
        self.assertEqual(directory.get_attribute('aria-expanded'), 'true')

    def test_mouse_tools_do_not_change_business_controls(self):
        self.desktop(with_prd=False)
        page = self.page
        button = page.locator('#object button')
        button.evaluate("b=>{b.dataset.tool='draw';b.setAttribute('aria-pressed','true')}")
        page.keyboard.press('1')
        self.assertEqual(page.locator('#mouseTools [data-tool=hand]').get_attribute('aria-pressed'), 'true')
        self.assertEqual(button.get_attribute('aria-pressed'), 'true')
        page.keyboard.press('2')
        self.assertEqual(button.get_attribute('aria-pressed'), 'true')

    def test_oversized_canvas_keeps_tools_fixed(self):
        self.page.set_viewport_size(dict(width=1440, height=900))
        self.desktop(with_prd=False)
        page = self.page
        obj = page.locator('#object')
        self.click('s0')
        initial = obj.bounding_box()
        button = page.locator('#directory')
        position = button.bounding_box()
        for _ in range(9):
            page.keyboard.press('=')
        self.assertGreater(obj.bounding_box()['height'], 900)
        button.click()
        self.assertEqual(position, button.bounding_box())
        self.assertEqual(obj.locator('button').inner_text(), 'Saved')
        page.keyboard.press('0')
        self.assertAlmostEqual(obj.bounding_box()['height'], initial['height'], delta=1)
        self.assertEqual(obj.locator('button').inner_text(), 'Saved')
        self.click('重置')
        self.assertEqual(obj.locator('button').inner_text(), 's0')

    def test_size_and_language_survive_refresh_and_share_one_url(self):
        folder = register(self.root, 'localized', """
import {startVista} from './vista.js';
startVista({
  title:'语言', flow:false,
  views:[{id:'one',title:'首页'},{id:'可用',title:'确认'}],
  sizes:{Phone:[390,844],Pad:[1120,760]}, languages:{zh:'中文',en:'English'},
  mount(host,id){return {render(id,lang){host.textContent=id+' '+lang},unmount(){host.replaceChildren()}}}
});
""")
        page = self.page
        page.goto(f'{self.base}/{folder.name}/ui/?view=single#one')
        if not page.locator('#inspector').is_visible():
            page.keyboard.press('p')
        self.click('Pad')
        self.click('English')
        page.keyboard.press('ArrowRight')
        self.assertEqual(page.locator('#object').inner_text(), '可用 en')
        url = page.url
        page.reload()
        page.locator('#object').wait_for()
        self.assertEqual(page.url, url)
        self.assertEqual(page.locator('#object').inner_text(), '可用 en')
        self.assertEqual(page.locator('#object').evaluate('e=>[e.clientWidth,e.clientHeight]'), [1120, 760])
        self.assertEqual(page.get_by_role('button', name='交互流程').count(), 0)

    def test_desktop_reader_and_recenter(self):
        loaded = []
        def serve_prd(route):
            loaded.append(route.request.url)
            route.fulfill(content_type='text/html', body="""
              <a href="#next">Next</a><p style="height:1400px">Chapter</p>
              <h2 id="next">Next</h2><p style="height:1600px">Reading</p>
              <script>
                addEventListener('message', e => {
                  if(e.source === parent && e.data.type === 'prd:scroll') scrollBy(0, e.data.deltaY);
                });
              </script>
            """)
        self.page.route('https://prd.airdroid.com/**', serve_prd)
        self.desktop()
        page = self.page
        self.assertEqual(page.locator('#tree a, #shelf footer').count(), 0)
        self.click('s0')
        def check_position():
            x, expected, width, reader = page.evaluate("""() => {
              const rect = id => document.getElementById(id).getBoundingClientRect();
              const open = document.querySelector('#shelf:not([hidden]), #inspector:not([hidden])');
              const s = rect('object');
              return [s.left + s.width/2, (rect(open ? 'dock' : 'rail').right + 12 +
                rect('canvas').right)/2, s.width, rect('reader').width];
            }""")
            self.assertAlmostEqual(x, expected, delta=1)
            return width, reader
        for mode in ('交互流程', '单页预览', '需求评审'):
            self.assertFalse(loaded)
            self.click(mode)
            start = check_position()
            for key in ('m', 'p', 'm', 'p'):
                page.keyboard.press(key)
                self.assertEqual(start, check_position())
            self.assertEqual(page.locator('#object button').inner_text(), 'Saved')
        paper = page.locator('#paper')
        frame = page.frame_locator('#paper')
        link = frame.get_by_role('link', name='Next')
        link.wait_for()
        self.assertEqual(loaded, [LINK + '&reader'])
        self.assertEqual(page.locator('#origin').get_attribute('href'), LINK)
        self.assertEqual(paper.get_attribute('referrerpolicy'), 'no-referrer')
        self.assertTrue(paper.evaluate('e => e.contentDocument === null'))
        self.click('增大字号')
        link.click()
        chapter = frame.locator('#next')
        def scroll():
            return chapter.evaluate('() => scrollY')

        saved = scroll()
        self.assertGreater(saved, 100)
        self.assertTrue(page.url.endswith('#s0'))
        self.click('单页预览')
        self.click('需求评审')
        page.keyboard.press('f')
        page.keyboard.press('f')
        self.assertEqual(saved, scroll())
        self.assertAlmostEqual(17 / 16, paper.evaluate(
            'n => Number(getComputedStyle(n).getPropertyValue("--paper-scale"))'))
        self.assertAlmostEqual(paper.bounding_box()['width'], start[1], delta=0.1)
        self.assertEqual(loaded, [LINK + '&reader'])
        self.assertEqual(start, check_position())
        page.keyboard.press('2')
        rect = paper.bounding_box()
        page.mouse.move(rect['x'] + 100, rect['y'] + 120)
        page.mouse.wheel(0, 186)
        paper.element_handle().content_frame().wait_for_function('y => scrollY > y', arg=saved)
        self.assertGreater(scroll(), saved)
        after_wheel = scroll()
        page.locator('#object button').evaluate('''button => {
            const panel = document.createElement('div');
            panel.style.cssText = 'height:150px;overflow:auto';
            panel.innerHTML = '<div style="height:600px">Long UI</div>';
            button.after(panel);
        }''')
        panel = page.locator('#object button + div').bounding_box()
        page.mouse.move(panel['x'] + panel['width'] / 2, panel['y'] + 40)
        page.mouse.wheel(0, 120)
        page.wait_for_function("() => document.querySelector('#object button + div').scrollTop > 0")
        self.assertEqual(scroll(), after_wheel)
        page.keyboard.press('2')
        with page.expect_response(LINK + '&reader'):
            self.click('重新加载 PRD')
        frame.locator('a').wait_for()
        self.assertEqual(loaded, [LINK + '&reader'] * 2)
        self.assertEqual(page.locator('#object button').inner_text(), 'Saved')

    def test_desktop_groups_follow_the_visible_columns(self):
        names = ['准备', '连接', '管理']
        views = [dict(id=f's{i}', title=f'Screen {i}', group=name)
                 for i, name in enumerate(['准备'] + ['连接'] * 6 + ['管理'] * 2)]
        views.append(dict(id='more', title='Details', gridId='s8', singleOnly=True))
        self.desktop(with_prd=False, views=views)
        page = self.page
        self.assertEqual(page.locator('#tree h3').all_text_contents(), names)
        self.click('平铺走查')
        strips = page.locator('.tileRow')
        def check_rows(columns):
            counts = {4: [4, 4, 1], 5: [5, 4]}
            headers = [['准备', '连接'], ['连接', '管理']] + ([['管理']] if columns == 4 else [])
            self.assertEqual(strips.evaluate_all(
                "rs=>rs.map(r=>r.querySelectorAll('.tileItem').length)"), counts[columns])
            self.assertEqual(strips.evaluate_all(
                "rs=>rs.map(r=>[...r.querySelectorAll('h3')].map(h=>h.textContent))"), headers)
            self.assertTrue(page.evaluate("""()=>[...document.querySelectorAll('.tileRow')].every(strip=>{
                let group;
                return [...strip.children].every(item=>{
                    const title=item.querySelector('.tileText').getBoundingClientRect();
                    const screen=item.querySelector('.sheet'), box=screen.getBoundingClientRect();
                    const heading=item.querySelector('h3');
                    if(heading){
                        group=heading.textContent;
                        if(heading.getBoundingClientRect().bottom>=title.top)return false;
                    }
                    return screen.getAttribute('aria-description')===group && title.bottom<box.top &&
                        title.left>=box.left && title.right<=box.right;
                });
            })"""))
        check_rows(4)
        idle = page.locator('.slot[inert] button').first
        idle.wait_for()
        idle.evaluate("button=>button.focus()")
        self.assertFalse(page.evaluate("Boolean(document.activeElement.closest('.slot[inert]'))"))
        for key, columns in [('0', 4), ('-', 5), ('+', 4)]:
            page.keyboard.press(key)
            self.assertEqual(page.locator('#mosaic').evaluate(
                "e=>Number(e.style.getPropertyValue('--cols'))"), columns)
            check_rows(columns)
        page.keyboard.press('m')
        self.click('选择Details')
        selected = page.locator('.tileItem[aria-current=true]')
        self.assertEqual(selected.get_attribute('data-view'), 'more')
        check_rows(4)
        self.assertEqual(selected.locator('.tileText b').inner_text(), '10')
        self.assertTrue(page.evaluate("""()=>{
            const c=document.querySelector('#canvas').getBoundingClientRect();
            const r=document.querySelector('.tileItem[aria-current=true]').getBoundingClientRect();
            return r.top>=c.top-1 && r.bottom<=c.bottom+1;
        }"""))

    def test_desktop_inline_previews_share_one_document(self):
        self.desktop(with_prd=False)
        page = self.page
        self.click('平铺走查')
        page.locator('.slot[inert] [data-preview="s1"]').wait_for()
        self.assertEqual(page.locator('iframe').count(), 0)
        self.assertEqual(page.locator('.slot:not([inert])').count(), 1)
        self.assertLess(page.evaluate('window.live'), 36)
        page.evaluate("""() => {
            window.neighbor=document.querySelector('[data-preview="s1"]');
            window.cell=document.querySelector('.tileItem');
        }""")
        self.click('选中画面 · Screen 2')
        self.assertEqual(page.locator('#object button').inner_text(), 's2')
        self.assertTrue(page.evaluate("cell===document.querySelector('.tileItem')"))
        self.click('单页查看 · Screen 2')
        page.locator('#object button').click()
        self.click('平铺走查')
        self.assertEqual(page.locator('#object button').inner_text(), 'Saved')
        self.assertTrue(page.evaluate("neighbor===document.querySelector('[data-preview=s1]')"))
        page.locator('.tileItem').last.evaluate('e=>e.scrollIntoView()')
        page.locator('[data-preview=s35]').wait_for()
        self.assertEqual(page.evaluate('window.live'), page.locator('.slot').count())
        self.assertLessEqual(page.evaluate('window.live'), 17)
        page.keyboard.press('r')
        page.locator('[data-preview=s35]').wait_for()
        self.assertEqual(page.evaluate('window.live'), page.locator('.slot').count())
        self.assertFalse(page.evaluate('window.neighbor.isConnected'))
        self.assertEqual(page.locator('#object button').inner_text(), 's2')

    def test_desktop_keeps_recent_tiles(self):
        self.desktop(with_prd=False)
        page = self.page
        self.assertEqual(page.get_by_role('button', name='需求评审').count(), 0)
        self.click('平铺走查')
        self.assertEqual(page.locator('#mosaic h3').count(), 0)
        self.assertEqual(page.locator('.tileRow').first.locator('.tileItem').count(), 4)
        self.assertTrue(page.locator('.tileRow').first.evaluate(
            "r=>r.querySelector('.tileText').getBoundingClientRect().top===r.getBoundingClientRect().top"))
        page.locator('[data-preview=s1]').wait_for()
        page.evaluate("window.before=[...document.querySelectorAll('.slot button')]")
        self.click('单页预览')
        self.assertEqual(page.locator('.slot[inert]:visible').count(), 0)
        self.click('平铺走查')
        self.assertTrue(page.evaluate("window.before.every(button=>button.isConnected)"))
        page.keyboard.press('r')
        page.locator('[data-preview=s1]').wait_for()
        self.assertTrue(page.evaluate("window.before.every(button=>!button.isConnected)"))

    def test_desktop_single_screen_needs_no_board(self):
        self.desktop(with_prd=False, views=[dict(id='s0', title='Only')])
        self.assertEqual(self.page.get_by_role('button', name='平铺走查').count(), 0)
        self.assertEqual(self.page.evaluate('window.live'), 1)
        self.assertEqual(self.page.locator('#canvas iframe').count(), 0)


if __name__ == '__main__':
    unittest.main()
