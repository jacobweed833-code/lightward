# Phone audit: plays part of a game at a given phone size (usage: python3 tools/mobile-audit.py 360 640 P 260)
# and reports any panel, popup or choice that falls outside the screen without a way to scroll to it.
import asyncio, json, sys
from playwright.async_api import async_playwright
CHECK = """(() => { const W = innerWidth, H = innerHeight; const out = [];
  for (const q of ['#decide', '#offerbox', '#dicebox', '#banner', '#handoff', '#aisay', '#trayhead', '#hud', '#rail', '#over .dialog', '.qs .qsbox']) {
    const n = document.querySelector(q); if (!n) continue; const cs = getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) continue;
    const r = n.getBoundingClientRect(); if (!r.width || !r.height) continue;
    if (r.left < -2 || r.top < -2 || r.right > W + 2 || r.bottom > H + 2) out.push(q + ` [${Math.round(r.left)},${Math.round(r.top)} → ${Math.round(r.right)},${Math.round(r.bottom)}]`);
  }
  // choices the player must reach: inside the viewport or inside a scrollable panel
  const ch = [...document.querySelectorAll('#decide .ctile, #decide .opt, #offerbox button')].filter((b) => b.offsetParent);
  const unreachable = ch.filter((b) => { const r = b.getBoundingClientRect(); let p = b.parentElement, scroll = false; while (p) { const cs = getComputedStyle(p); if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX) && p.scrollHeight > p.clientHeight + 2) { scroll = true; break; } p = p.parentElement; } return !scroll && (r.bottom > H + 2 || r.right > W + 2 || r.top < -2); }).length;
  return { off: out, choices: ch.length, unreachable, prompt: LWAPP.S && LWAPP.S.pending ? LWAPP.S.pending.prompt.slice(0, 50) : '', mine: document.body.classList.contains('my-turn'), offer: !!document.querySelector('#offerbox:not(.hide)') && getComputedStyle(document.querySelector('#offerbox')).display !== 'none' }; })()"""
async def main(w, h, tag, steps):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:150]))
        await pg.add_init_script("localStorage.clear(); localStorage.setItem('claus-anim-speed','fast'); localStorage.setItem('claus-quickstart-seen','1')")
        await pg.goto('http://127.0.0.1:8766/index.html'); await pg.wait_for_timeout(900)
        await pg.evaluate("document.querySelector('#title .tb.main').click()"); await pg.wait_for_timeout(700)
        await pg.evaluate("document.querySelector('#setup .go').click()"); await pg.wait_for_timeout(1500)
        seen = {}; problems = {}; shots = 0
        for k in range(steps):
            st = await pg.evaluate(CHECK)
            key = (st['prompt'][:22], st['mine'], st['offer'])
            if st['off'] or st['unreachable']: problems.setdefault(tuple(st['off']) + (('unreachable %d' % st['unreachable'],) if st['unreachable'] else ()), st['prompt'])
            if st['mine'] and key not in seen and shots < 10:
                seen[key] = 1; shots += 1; await pg.screenshot(path=f'/tmp/au_{tag}_{shots}.jpg', type='jpeg', quality=55)
            await pg.evaluate("(() => { const S = LWAPP.S; if (S && S.pending && !S.players[S.pending.p].ai && !LWAPP.busy) LWAPP.choose(Math.floor(Math.random() * S.pending.opts.length)); })()")
            await pg.wait_for_timeout(250)
        for k, v in problems.items(): print('  PROBLEM', k, '←', v)
        print(tag, 'screens', shots, 'problem kinds', len(problems), 'errors', errs[:3])
        await b.close()
asyncio.run(main(int(sys.argv[1]), int(sys.argv[2]), sys.argv[3], int(sys.argv[4])))
