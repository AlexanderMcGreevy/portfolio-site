"""Run at repo root. Use --update after visually reviewing intentional changes."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from io import BytesIO
from urllib.parse import urlsplit, unquote
from html.parser import HTMLParser
import gzip
import os
import sys

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

ROOT = Path.cwd()
BASELINES = ROOT / 'tests/visual'
UPDATE = '--update' in sys.argv


class Links(HTMLParser):
    def handle_starttag(self, tag, attrs):
        for name, value in attrs:
            if name not in ('src', 'href', 'srcset') or not value:
                continue
            url = urlsplit(value.split()[0])
            if url.netloc or url.scheme or not url.path:
                continue
            path = (ROOT if url.path.startswith('/') else self.file.parent) / unquote(url.path.lstrip('/'))
            if path.is_dir():
                path /= 'index.html'
            assert path.is_file(), (self.file, value)


def check_files():
    for pattern in ['*.html','projects/*.html','magic/*.html','stops/*.html','lab/bust/game/*.html','bust/arcade/*.html']:
        for file in ROOT.glob(pattern):
            parser = Links()
            parser.file = file
            parser.feed(file.read_text())
    # Include current synchronous dependencies and keep the limit independent of CI hardware.
    files = ['index.html','content.js','data/gallery.js','lightbox.js','data/hero-terrain.js',
             'data/project-thumbs.js','terrain3d.js','hero-orbit.js','cloth-bg.js','progress.js']
    size = sum(len(gzip.compress(Path(f).read_bytes())) for f in files)
    print('Homepage HTML and synchronous scripts, gzip bytes:', size)
    assert size < 110_000
    assert sum(p.stat().st_size for p in Path('assets/cache/gallery').glob('*.webp')) < 150_000


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def capture(page, width):
    page.evaluate('document.fonts.ready')
    page.wait_for_selector('#range[data-renderer="webgl-orbit"]')
    page.wait_for_function("document.querySelector('#portrait .a').complete")   # the hero photo is in the screenshot
    # Use a fixed viewport and suppress the cursor-responsive grid.
    page.add_style_tag(content='.clothbg,.gridbg{visibility:hidden!important} *{animation:none!important;transition:none!important}')
    page.wait_for_timeout(350)
    png = page.locator('.hero').screenshot(animations='disabled')
    current = Image.open(BytesIO(png)).convert('RGB')
    file = BASELINES / f'hero-{width}.png'
    if UPDATE:
        current.save(file)
        return
    expected = Image.open(file).convert('RGB')
    if current.size == expected.size:
        diff = ImageChops.difference(current, expected).convert('L')
        ratio = sum(diff.histogram()[45:]) / (diff.width * diff.height)
        print('Changed pixels at', width, ratio)
        if ratio < .015:
            return
    Path('test-results').mkdir(exist_ok=True)
    current.save(f'test-results/actual-{width}.png')
    raise AssertionError(f'Hero changed at {width}px')


def test_home(browser, width):
    page = browser.new_page(viewport={'width':width,'height':900}, reduced_motion='reduce',has_touch=width<600)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.goto(BASE)
    capture(page, width)
    timing = page.evaluate('performance.getEntriesByType("navigation")[0].domContentLoadedEventEnd')
    assert 0 < timing < 5000, timing
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert page.evaluate('''[...document.links].filter(a=>a.hash && a.pathname===location.pathname && !document.getElementById(a.hash.slice(1))).map(a=>a.href)''') == []
    public = page.evaluate('CONTENT.projects.filter(p=>p.public===true).map(p=>p.id)')
    assert {file.stem for file in Path('projects').glob('*.html')} == set(public)
    assert page.evaluate('''CONTENT.projects.every(p=>!!document.querySelector('#p-'+p.id+' a[href="projects/'+p.id+'.html"]') === (p.public===true))''')
    # projects open as the simple list; a row, or a link to a project, shows its card in a dialog
    assert page.locator('.pm:visible').count() == page.evaluate('CONTENT.projects.length')
    assert not page.locator('#projlist').is_visible()
    page.locator('.pm[data-p=clast]').click()
    assert page.locator('#pd h3').text_content() == 'Clast'
    page.locator('#pd [data-close]').click()
    page.evaluate("""document.querySelector('.work a[href="#p-fbm"]').click()""")
    assert page.locator('#pdTitle').inner_text() == 'Flying Bridge Marina'
    page.keyboard.press('Escape')
    assert not page.locator('#pd').is_visible()
    # the cards, one click away and remembered
    page.locator('[data-view=cards]').click()
    page.reload()
    assert page.locator('#projlist').is_visible() and not page.locator('#projcols').is_visible()
    page.evaluate("""document.querySelector('[data-f=hackathon]').click();
        document.querySelector('.work a[href="#p-fbm"]').click()""")
    page.wait_for_selector('#p-fbm:visible')
    assert page.locator('[data-f=all]').get_attribute('aria-pressed') == 'true'
    page.locator('#hmap').scroll_into_view_if_needed()
    row = page.locator('.hm-row', has_text='LookSmith')
    row.click()
    panel = page.locator('.hm-det')
    assert panel.locator('h3').inner_text() == 'LookSmith'
    assert panel.locator('a').get_attribute('href') == '#p-looksmith'
    bounds = page.locator('.hm-map').bounding_box()
    assert panel.bounding_box()['y'] >= bounds['y'] + bounds['height'] - 1
    if width > 620:
        panel.locator('.hm-shot img').first.evaluate('img => img.decode()')
        assert page.locator('.hm-list').bounding_box()['x'] > panel.bounding_box()['x']
    row.press('ArrowUp')
    assert panel.locator('h3').inner_text() == 'Obscurafy'
    assert not errors, errors
    page.close()


def test_gallery(browser):
    page = browser.new_page()
    page.goto(BASE)
    urls = page.evaluate("CONTENT.projects.find(p=>p.id==='moovie').shots.map(s=>s.src)")
    held, seen = [], set()

    def route(r):
        name = urlsplit(r.request.url).path[1:]
        seen.add(name)
        if name == urls[1]:
            held.append(r)
        else:
            r.continue_()

    page.route('**/img/projects/*',route)
    page.evaluate("Lightbox.open(CONTENT.projects.find(p=>p.id==='moovie').shots,1)")
    page.wait_for_selector('.lbx')
    page.locator('.lbx-next').click()
    page.wait_for_function("url=>document.querySelector('.lbx-img').getAttribute('src')===url",arg=urls[2])
    assert held and len(seen.intersection(urls)) <= 4, seen
    for r in held:
        r.continue_()
    page.wait_for_timeout(250)
    assert page.locator('.lbx-img').get_attribute('src') == urls[2]
    assert page.evaluate('window.portfolioCovered')
    page.keyboard.press('Escape')
    page.wait_for_function('!window.portfolioCovered')
    page.route('**/retry-test.jpg',lambda r:r.abort())
    page.evaluate("Lightbox.open([{src:'retry-test.jpg'}],0)")
    page.wait_for_selector('.lbx-retry:visible')
    page.unroute('**/retry-test.jpg')
    page.route('**/retry-test.jpg',lambda r:r.fulfill(path=urls[0]))
    page.locator('.lbx-retry').click()
    page.wait_for_function("document.querySelector('.lbx-img').naturalWidth>0")
    page.close()


check_files()
with ThreadingHTTPServer(('127.0.0.1',0),QuietHandler) as server, sync_playwright() as p:
    BASE = f'http://127.0.0.1:{server.server_port}/'
    Thread(target=server.serve_forever,daemon=True).start()
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM'),
                                args=['--enable-unsafe-swiftshader'])
    for size in (390,1280):
        test_home(browser,size)
    test_gallery(browser)
    browser.close()
    server.shutdown()
print('Site checks passed')
