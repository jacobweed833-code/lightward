# Screenshot helper: python3 tools/shots.py <out-prefix> <width> <height>  (serve the repo at http://127.0.0.1:8765 first, e.g. python3 -m http.server 8765)
import sys, asyncio, json
from playwright.async_api import async_playwright
async def main(out, w, h, steps):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        pg = await b.new_page(viewport={'width':w,'height':h})
        errs=[]
        pg.on('console', lambda m: errs.append(m.type+': '+m.text) if m.type in ('error',) else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)))
        await pg.goto('http://127.0.0.1:8765/index.html'); await pg.wait_for_timeout(1200)
        await pg.screenshot(path=out+'_title.jpg', type='jpeg', quality=70)
        await pg.click('#title .tb.main'); await pg.wait_for_timeout(900)
        await pg.screenshot(path=out+'_setup.jpg', type='jpeg', quality=70)
        await pg.click('#setup .go'); await pg.wait_for_timeout(2500)
        await pg.screenshot(path=out+'_game.jpg', type='jpeg', quality=72)
        info = await pg.evaluate('''() => ({sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, bw: document.body.scrollWidth, bh: document.body.scrollHeight, iw: innerWidth, ih: innerHeight, pending: LWAPP.S.pending && LWAPP.S.pending.prompt, n: LWAPP.S.pending && LWAPP.S.pending.opts.length})''')
        print(json.dumps(info))
        print('\n'.join(errs[:20]))
        await b.close()
asyncio.run(main(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]) if len(sys.argv)>4 else 0))
