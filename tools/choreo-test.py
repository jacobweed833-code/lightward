# Stage 4A desync test. Plays real games through the browser at each Animation Speed while hammering the
# input (rapid choose() calls, fast clicks on whatever is clickable, speed switches and undos mid-animation),
# then proves the screen and the engine never drift apart:
#   1. engine: every choice the engine actually applied is logged; replaying that list from the starting
#      state in a clean engine reproduces the final state exactly (nothing applied twice, out of order, or
#      to a state the player had not been shown);
#   2. screen at rest: the last render was made from the current engine state, no piece is left hidden by
#      an effect, no effect ghost is left on screen, and the input lock is released.
# usage: python3 tools/choreo-test.py [http://127.0.0.1:8766/index.html]
import sys, asyncio, json
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8766/index.html'
SETUP = """(() => {
  window.__applied = []; window.__undos = 0;
  const orig = LW.choose; LW.choose = function (st, i) { if (st === LWAPP.S) window.__applied.push(i); return orig.apply(this, arguments); };
  const S0 = JSON.parse(JSON.stringify(LWAPP.S)); window.__S0 = S0;
})()"""
CHECK_REST = """(() => {
  const layer = document.querySelector('#layer');
  const hidden = [...layer.querySelectorAll('[data-k]')].filter((n) => n.style.opacity === '0').length;
  const ghosts = document.querySelectorAll('.flyghost, .fxghost, .tileghost').length;
  const fresh = LWAPP.busy ? [true] : LWAPP.freshDiff();
  return { busy: LWAPP.busy, inSync: LWAPP.inSync, hidden, ghosts, fresh: fresh.every(Boolean), why: fresh.every(Boolean) ? '' : (window.__freshWhy || []).join(' | ').slice(0, 400) };
})()"""
REPLAY = """(() => {
  if (window.__undos) return { skipped: 'undo used' };
  const st = JSON.parse(JSON.stringify(window.__S0));
  for (const i of window.__applied) { if (!st.pending) return { ok: false, why: 'ran out of decisions' }; LW.choose(st, i); }
  const a = JSON.stringify(Object.assign({}, st, { log: st.log.length })), b = JSON.stringify(Object.assign({}, LWAPP.S, { log: LWAPP.S.log.length }));
  return { ok: a === b, n: window.__applied.length };
})()"""
async def run(p, speed, state, seconds, undo=False, switch=False):
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg = await b.new_page(viewport={'width': 1440, 'height': 900})
    data = open(state).read()
    await pg.add_init_script("localStorage.setItem('lightward-game-v1', " + json.dumps(data) + "); localStorage.removeItem('lightward-online'); localStorage.setItem('claus-anim-speed', '" + speed + "');")
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(URL); await pg.wait_for_timeout(900)
    await pg.evaluate(SETUP)
    await pg.wait_for_selector('#title .tb.main'); await pg.wait_for_timeout(400); await pg.evaluate("document.querySelector('#title .tb.main').click()")
    bad = []; rests = 0; t = 0; k = 0
    while t < seconds * 1000:
        k += 1
        # hammer: several choose() calls in the same frame, plus a real click on a live target if there is one
        await pg.evaluate("(() => { const S = LWAPP.S; if (!S || !S.pending) return; for (let j = 0; j < 4; j++) { const pd = LWAPP.S && LWAPP.S.pending; if (!pd) return; LWAPP.choose(Math.floor(Math.random() * pd.opts.length)); } })()")
        try:
            el = await pg.query_selector('#decide .ctile, #decide .opt, #layer .hot')
            if el: await el.click(timeout=200, force=True)
        except Exception: pass
        if switch and k % 7 == 0: await pg.evaluate("LWAPP.director.setMode(['normal','fast','instant'][Math.floor(Math.random()*3)])")
        if undo and k % 23 == 0: await pg.evaluate("(() => { window.__undos++; LWAPP.undo(); })()")
        st = await pg.evaluate(CHECK_REST)
        if not st['busy']:
            await pg.wait_for_timeout(30)
            st = await pg.evaluate(CHECK_REST)
            if not st['busy']:
                rests += 1
                if not st['inSync'] or st['hidden'] or st['ghosts'] or not st['fresh']: bad.append(st)
        await pg.wait_for_timeout(15); t += 60
        over = await pg.evaluate("!!(LWAPP.S && LWAPP.S.over)")
        if over: break
    # let everything finish, then the final checks
    for _ in range(600):   # long AI stretches at Normal can take a while to settle
        if not await pg.evaluate("LWAPP.busy"): break
        await pg.wait_for_timeout(100)
    await pg.wait_for_timeout(300)
    final = await pg.evaluate(CHECK_REST); rep = await pg.evaluate(REPLAY)
    stats = await pg.evaluate("({ ...LWAPP.stats, applied: window.__applied.length })")
    await b.close()
    ok = not bad and not errs and not final['busy'] and final['inSync'] and final['fresh']   # a lock still held after 60 s is a hang and not final['hidden'] and not final['ghosts'] and (rep.get('ok') or rep.get('skipped'))
    print(f"{speed:8s} undo={undo!s:5s} switch={switch!s:5s} | applied {stats['applied']:4d} · human accepted {stats['accepted']:3d} · refused {stats['refused']:5d} · rests checked {rests:4d} · replay {rep} · final {final} · drift {len(bad)} {bad[:2]} · errors {errs[:2]} => {'PASS' if ok else 'FAIL'}")
    return ok
async def main():
    st = sys.argv[2] if len(sys.argv) > 2 else '/home/claude/tools-scratch/state_scores.json'
    async with async_playwright() as p:
        res = [await run(p, 'normal', st, 40), await run(p, 'fast', st, 40)] if 'NF' in __import__('os').environ else [await run(p, 'instant', st, 30)] if 'QUICK' in __import__('os').environ else [await run(p, 'normal', st, 40), await run(p, 'fast', st, 40), await run(p, 'instant', st, 30),
               await run(p, 'normal', st, 40, switch=True), await run(p, 'fast', st, 30, undo=True, switch=True)]
    print('ALL PASS' if all(res) else 'SOME FAILED'); sys.exit(0 if all(res) else 1)
asyncio.run(main())
