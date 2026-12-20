# Setup screen check at common phone and tablet sizes: the crew rows and Begin must be on screen.
import asyncio, json
from playwright.async_api import async_playwright
SIZES = [(411, 658), (411, 570), (841, 631), (631, 841), (832, 750), (360, 640), (375, 667), (390, 844), (412, 915), (360, 560), (412, 700), (640, 360), (740, 360), (844, 390), (915, 412), (768, 1024)]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        for (w, h) in SIZES:
            ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True)
            pg = await ctx.new_page()
            await pg.add_init_script("localStorage.clear()")
            await pg.goto('http://127.0.0.1:8766/index.html'); await pg.wait_for_timeout(1000)
            await pg.evaluate("document.querySelector('#title .tb.main').click()"); await pg.wait_for_timeout(900)
            r = await pg.evaluate("""(() => { const d = document.querySelector('#setup .dialog'), m = document.querySelector('#setup'); const R = (n) => { const b = n.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; };
              const cards = [...document.querySelectorAll('#setup .pchoice')]; const go = document.querySelector('#setup .go');
              return { cls: document.body.className.replace(/anim-\\w+|my-turn/g,'').trim(), modal: R(m), dialog: R(d), scrollH: d.scrollHeight, clientH: d.clientHeight, firstCard: R(cards[0]), go: R(go), title: !!document.querySelector('#title') }; })()""")
            ok = r['dialog'][0] >= 0 and r['dialog'][1] <= h and r['firstCard'][0] >= 0
            print(f'{w}x{h}', 'OK ' if ok else 'BAD', r)
            await pg.screenshot(path=f'/tmp/su_{w}x{h}.jpg', type='jpeg', quality=60)
            await ctx.close()
        await b.close()
asyncio.run(main())
