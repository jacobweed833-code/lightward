# Stage 4B: frame pacing and layout-shift check during real multi-step turns at Normal speed.
# Plays a game (AI turns plus a human always taking option 0) for N seconds while recording every animation
# frame interval and every layout-shift entry, then reports the distribution.
import sys, asyncio, json
from playwright.async_api import async_playwright
URL = 'http://127.0.0.1:8766/index.html'
async def main(state, secs):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--enable-gpu-rasterization', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1440, 'height': 900})
        data = open(state).read()
        await pg.add_init_script("localStorage.setItem('lightward-game-v1', " + json.dumps(data) + "); localStorage.removeItem('lightward-online'); localStorage.setItem('claus-anim-speed','normal');")
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(900)
        await pg.click('#title .tb.main'); await pg.wait_for_timeout(1500)
        await pg.evaluate("""(() => { window.__ft = []; window.__ls = []; let last = performance.now();
          const f = (t) => { window.__ft.push(t - last); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f);
          new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__ls.push({ v: e.value, src: (e.sources || []).map((s) => s.node && (s.node.id || s.node.className)).slice(0, 3) }))).observe({ type: 'layout-shift', buffered: false }); })()""")
        moves0 = await pg.evaluate("LWAPP.S.log.length")
        t = 0
        while t < secs * 1000:
            await pg.evaluate("(() => { const S = LWAPP.S; if (S && S.pending && !S.players[S.pending.p].ai && !LWAPP.busy) LWAPP.choose(0); })()")
            await pg.wait_for_timeout(250); t += 250
        r = await pg.evaluate("""(() => { const a = window.__ft.slice(5).sort((x, y) => x - y); const n = a.length; const q = (p) => a[Math.min(n - 1, Math.floor(n * p))];
          return { frames: n, median: q(.5).toFixed(1), p95: q(.95).toFixed(1), p99: q(.99).toFixed(1), over33: a.filter((x) => x > 33.4).length, over50: a.filter((x) => x > 50).length,
            layoutShift: window.__ls.reduce((s, e) => s + e.v, 0).toFixed(4), shiftEntries: window.__ls.length, shiftSources: window.__ls.slice(0, 4) }; })()""")
        r["logLines"] = await pg.evaluate("LWAPP.S.log.length") - moves0
        r["renders"] = await pg.evaluate("(() => { const a = LWAPP.rstat.ms.slice().sort((x,y)=>x-y); return [LWAPP.rstat.n, a[Math.floor(a.length/2)].toFixed(1), a[Math.floor(a.length*.95)].toFixed(1)]; })()")
        print(json.dumps(r), errs[:2])
        await b.close()
asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else '/home/claude/tools-scratch/state_scores.json', int(sys.argv[2]) if len(sys.argv) > 2 else 30))
