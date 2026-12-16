"""Run with Python + Playwright and Chromium from the repository root.
Regenerate after editing the scan, cut planes, partition or triangle generation.
Use the actual page's scan decoder and bounds calculation in a local browser.
"""
import gzip
import http.server
import pathlib
import shutil
import threading
import urllib.request
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parents[1]
source = (root / 'bust/page.js').read_text()
# Replace the interactive entry point only for this offline build.
source = source[:source.index('async function start() {')] + """
import { cutBlock } from './fracture.js';
import { encode } from '../scripts/encode-block.js';
setup().then(async () => {
  const bottom = CUT + BASE_H;
  const caps = shoulderCaps(bust.geometry, bustPlanes.slice(1), bottom);
  const data = cutBlock(BOX, bottom, sampleSurface(bust.geometry));
  const blob = encode(BOX, bottom, caps, data);
  const decoded = readBlock(await blob.arrayBuffer(), BOX, bottom);
  // Round-trip every face, collision point and cap before replacing the asset.
  const check = encode(BOX, bottom, decoded.caps, decoded);
  const a = new Uint8Array(await blob.arrayBuffer()), b = new Uint8Array(await check.arrayBuffer());
  if (a.length !== b.length || a.some((v, i) => v !== b[i])) throw Error('Block round trip failed');
  const link = document.createElement('a');
  link.download = 'block.bin';
  link.href = URL.createObjectURL(blob);
  link.click();
});
"""

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(root), **kwargs)

with http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server, sync_playwright() as p:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    browser = p.chromium.launch(executable_path=shutil.which('chromium'), args=['--enable-unsafe-swiftshader'])
    page = browser.new_page()
    # Use the build machine's CA store for the site's pinned Three.js modules.
    def module(route):
        with urllib.request.urlopen(route.request.url, timeout=20) as response:
            route.fulfill(body=response.read(), content_type='application/javascript',
                          headers={'Access-Control-Allow-Origin': '*'})

    page.route('https://cdn.jsdelivr.net/npm/three@0.160.0/**', module)
    page.on('pageerror', lambda err: print(err))
    page.route('**/bust/page.js', lambda route: route.fulfill(body=source, content_type='application/javascript'))
    with page.expect_download(timeout=90000) as download:
        page.goto(f'http://127.0.0.1:{server.server_port}/bust.html')
    raw = download.value.path().read_bytes()
    (root / 'bust/block-v1.bin').write_bytes(gzip.compress(raw, mtime=0))
    browser.close()
    server.shutdown()
