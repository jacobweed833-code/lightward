# Stage 5 audio checks:
#   1. with no soundtrack files (manifest all false): a fresh load + a few moves produces zero console messages
#      of type error/warning and zero failed network requests;
#   2. music / SFX volume and mute set through the HUD controls survive a page reload;
#   3. with a soundtrack file present (a generated test tone marked true in the manifest), the MusicManager plays it.
import sys, asyncio, json, os, shutil, subprocess
from playwright.async_api import async_playwright
URL = 'http://127.0.0.1:8766/index.html'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}); pg = await ctx.new_page()
        msgs, failed = [], []
        ENV = ('identitytoolkit.googleapis.com', 'sign-in failed', 'net::ERR_FAILED')   # online-play sign-in, blocked by this sandbox's network
        env = []
        pg.on('console', lambda m: (env if any(k in m.text for k in ENV) else msgs).append(f'{m.type}: {m.text[:90]}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: msgs.append('pageerror: ' + str(e)))
        pg.on('requestfailed', lambda r: failed.append(r.url))
        pg.on('response', lambda r: failed.append(f'{r.status} {r.url}') if r.status >= 400 and '127.0.0.1' in r.url else None)
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.mouse.click(700, 450); await pg.wait_for_timeout(300)          # first gesture: unlocks audio
        await pg.click('#title .tb.main'); await pg.wait_for_timeout(800)          # Begin -> setup
        await pg.click('#setup .go'); await pg.wait_for_timeout(2500)             # start a game
        for _ in range(12):
            await pg.evaluate("(() => { const S = LWAPP.S; if (S && S.pending && !S.players[S.pending.p].ai && !LWAPP.busy) LWAPP.choose(0); })()"); await pg.wait_for_timeout(400)
        st = await pg.evaluate("MUSIC._state()")
        print('   (ignored, not from this game: online-play sign-in blocked by the sandbox network:', len(env), 'messages)')
        print('1. load+play | console errors/warnings:', msgs or 'none', '| failed requests:', [f for f in failed if 'google' not in f] or 'none', '| music state:', st['mood'], 'have', st['have'])
        ok1 = not msgs and not [f for f in failed if 'google' not in f]
        # 2. persistence through the HUD controls
        await pg.evaluate("""(() => { const set = (q, v) => { const x = document.querySelector(q); x.value = v; x.dispatchEvent(new Event('input')); };
          set('#hudMvol', '0.35'); set('#hudVol', '0.4'); document.querySelector('#btnSound').click(); })()""")
        before = await pg.evaluate("({ mv: MUSIC.vol, mm: MUSIC.muted, sv: SFX.vol, sm: SFX.muted })")
        await pg.reload(); await pg.wait_for_timeout(1200)
        after = await pg.evaluate("({ mv: MUSIC.vol, mm: MUSIC.muted, sv: SFX.vol, sm: SFX.muted, hudM: +document.querySelector('#hudMvol').value, hudS: +document.querySelector('#hudVol').value, setM: +document.querySelector('#mvol').value })")
        await pg.evaluate("document.querySelector('#btnMusic').click()")   # mute music
        await pg.reload(); await pg.wait_for_timeout(1000)
        after2 = await pg.evaluate("({ mm: MUSIC.muted, sm: SFX.muted })")
        ok2 = before['mv'] == after['mv'] == after['hudM'] == after['setM'] and before['sv'] == after['sv'] == after['hudS'] and after['sm'] is True and after2['mm'] is True
        print('2. persist   | before', before, '| after reload', after, '| music muted then reload', after2, '=>', 'PASS' if ok2 else 'FAIL')
        # restore defaults for the next check
        await pg.evaluate("MUSIC.setMuted(false); MUSIC.setVol(0.6); SFX.setMuted(false); SFX.setVol(0.7)")
        await b.close()
        # 3. a real file present
        tone = os.path.join(ROOT, 'audio', 'workshop-loop-1.mp3'); man = os.path.join(ROOT, 'audio', 'manifest.json'); keep = open(man).read()
        ok3 = None
        real = os.path.isfile(tone)   # the real soundtrack is in place: test it as-is, never overwrite or delete it
        if real or shutil.which('ffmpeg'):
            if not real: subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=8', '-q:a', '6', tone], check=True)
            if not real: subprocess.run(['python3', os.path.join(ROOT, 'tools', 'audio-manifest.py')], check=True, stdout=subprocess.DEVNULL)
            try:
                b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
                pg = await b.new_page(); msgs.clear()
                pg.on('console', lambda m: None if any(k in m.text for k in ENV) else msgs.append(f'{m.type}: {m.text[:90]}') if m.type in ('error', 'warning') else None)
                await pg.goto(URL); await pg.wait_for_timeout(1000)
                await pg.mouse.click(700, 450); await pg.click('#title .tb.main'); await pg.wait_for_timeout(600); await pg.click('#setup .go'); await pg.wait_for_timeout(4000)
                st = await pg.evaluate("MUSIC._state()")
                playing = [d for d in st['decks'] if not d['paused']]
                ok3 = st['mood'] == 'workshop' and any(d['name'] == 'workshop-loop-1.mp3' and d['t'] > 0 and d['v'] > 0 for d in playing) and not msgs
                print('3. with file | mood', st['mood'], '| decks', st['decks'], '| console', msgs or 'none', '=>', 'PASS' if ok3 else 'FAIL')
                await b.close()
            finally:
                if not real: os.remove(tone); open(man, 'w').write(keep)
        print('ALL PASS' if ok1 and ok2 and ok3 is not False else 'SOME FAILED')
asyncio.run(main())
