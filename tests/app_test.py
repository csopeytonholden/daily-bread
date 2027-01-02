"""Regression tests: import, dates, plans, reminders, progress, listening.
   pip install playwright && playwright install chromium && python tests/app_test.py"""
import json, pathlib, re, threading, functools, http.server
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('localhost', 0), functools.partial(Quiet, directory=str(ROOT))); threading.Thread(target=srv.serve_forever, daemon=True).start()
U = f'http://localhost:{srv.server_port}/'; K = 'daily-bread-v1'; good = bad = 0; errs = []
def T(name, ok, info=''):
    global good, bad
    if ok: good += 1
    else: bad += 1
    print('PASS' if ok else 'FAIL', name, '' if ok else info, flush=True)
def app(b, st=None, now='2027-01-02T12:00:00-06:00', inst=False, tz='America/Chicago', w=390, block=None):
    c = b.new_context(viewport={'width': w, 'height': 844}, timezone_id=tz, service_workers='block', has_touch=True)
    def js(r): t = (ROOT / 'app.js').read_text(); i = t.rstrip().rindex('}'); r.fulfill(body=t[:i] + '\nwindow.X=x=>eval(x);\n}', content_type='text/javascript')
    c.route('**/app.js*', js); c.route(re.compile('fonts\\.|workers\\.dev|raw\\.github'), lambda r: r.abort())
    if block: c.route(re.compile(block), lambda r: r.abort())
    c.add_init_script("localStorage.setItem('daily-bread-tips','1')")
    if st is not None: c.add_init_script(f"localStorage.getItem('{K}')||localStorage.setItem('{K}',{json.dumps(st if isinstance(st, str) else json.dumps(st))})")
    g = c.new_page(); g.set_default_timeout(6000); g.on('pageerror', lambda e: errs.append(str(e)))
    g.clock.install(time=now) if inst else g.clock.set_fixed_time(now)
    g.goto(U); return g
X = lambda g, js: g.evaluate('s=>X(s)', js)
nav = lambda g, t: g.click(f'nav button:has-text("{t}")')
def page(g, t): nav(g, 'Settings'); g.click(f'.menu button:has-text("{t}")')
saved = lambda g: json.loads(g.evaluate(f"localStorage.getItem('{K}')"))
start = lambda d, **k: {'s:start:mch': [d, 5], **{'s:' + a.replace('_', ':'): [v, 5] for a, v in k.items()}}
done = lambda day, when, parts=range(4): {f'd:mch:{day}.{t}.0': [when, 9] for t in parts}
PLAN = {'name': 'Mine', 'days': 10, 'tracks': [{'b': [64], 'x': 2}, {'b': [64, 56], 'x': 1}]}
with sync_playwright() as p:
    b = p.chromium.launch()
    # ---- bringing in a backup ----
    g = app(b, {**start('2027-01-01'), **done(1, '2027-01-01'), 'h:0.1.1': [2, 5]}); before = saved(g)
    def check(code): page(g, 'Backup'); g.fill('#bk', code if isinstance(code, str) else json.dumps(code)); g.click('text=Check this code'); return g.inner_text('#impr')
    broken = {'not JSON': '{"d:mch', 'a list': '[]', 'nothing of ours': '{"a":1}', 'plan with no parts': {'p:c1': [{'name': 'x', 'days': 3}, 5], 's:plan': ['c1', 5]}, 'plan of 9999 days': {'p:c1': [{**PLAN, 'days': 9999}, 5]}, 'plan with book 70': {'p:c1': [{'name': 'x', 'days': 3, 'tracks': [{'b': [70], 'x': 1}]}, 5]}, 'plan repeated a million times': {'p:c1': [{'name': 'x', 'days': 3, 'tracks': [{'b': [1], 'x': 1000000}]}, 5]},
        'verse that does not exist': {'h:0.1.99': [1, 5]}, 'highlight color 9': {'h:0.1.1': [9, 5]}, 'February 31': {'s:start:mch': ['2027-02-31', 5]}, 'text as a time': {'d:mch:2.0.0': ['2027-01-02', 'soon']}, 'bad theme': {'s:look': ['<b>', 5]}, 'size as text': {'s:size': ['20', 5]}, 'reading date of 5': {'d:mch:2.0.0': [5, 5]}}
    for n, c in broken.items():
        t = check(c); T('refused: ' + n, ('Nothing was changed' in t or 'not' in t) and saved(g) == before and g.locator('text=Add to what is here').count() == 0, t)
    t = check({**{f'd:mch:1.{i}.0': [None, 9e15] for i in range(4)}, 'd:mch:2.0.0': ['2027-01-02', 9e15], 'h:0.1.1': [None, 9e15], 'h:0.1.2': [3, 1], 'h:0.1.3': [1, 1], 'p:c1': [PLAN, 5], 'd:c1:64.1.1': ['2027-01-01', 5], 'd:c9:64.1.1': ['2027-01-01', 5]})
    T('preview counts what is coming', '2 readings, 2 highlights, 1 plan' in t and '1 reading did not match' in t, t); T('preview changes nothing', saved(g) == before)
    g.click('text=Add to what is here'); s = saved(g)
    T('a newer "unread" never erases a reading or highlight', all(s[f'd:mch:1.{i}.0'][0] == '2027-01-01' for i in range(4)) and s['h:0.1.1'][0] == 2)
    T('new items arrive, with no time in the future', s['d:mch:2.0.0'][0] == '2027-01-02' and s['d:mch:2.0.0'][1] < 2e12 and s['h:0.1.2'][0] == 3 and 'd:c9:64.1.1' not in s)
    g.click('text=Undo this'); g.click('text=Tap again to go back'); s = saved(g); T('undo puts it all back', not s['d:mch:2.0.0'][0] and not s['p:c1'][0] and s['d:mch:1.0.0'][0] == '2027-01-01')
    check({'d:mch:3.0.0': ['2027-01-02', 5]}); g.click('text=Replace everything here'); T('replace asks first', saved(g)['d:mch:1.0.0'][0] == '2027-01-01'); g.click('text=Tap again: use only the backup'); s = saved(g); T('replace uses only the backup', not s['d:mch:1.0.0'][0] and s['d:mch:3.0.0'][0])
    g.click('text=Undo this'); g.click('text=Tap again to go back'); T('replace can be undone', saved(g)['d:mch:1.0.0'][0] == '2027-01-01')
    with g.expect_download() as d: g.click('text=Save backup file')
    f = json.loads(pathlib.Path(d.value.path()).read_text()); T('backup file holds everything', f['data']['d:mch:1.0.0'][0] == '2027-01-01' and d.value.suggested_filename == 'Daily-Bread-backup-2027-01-02.json')
    n = app(b); page(n, 'Backup'); n.set_input_files('input[type=file]', d.value.path()); n.click('text=Add to what is here'); T('backup file restores on a new device', X(n, "plan().items.filter(done).length") == 4 and X(n, "startOf('mch')") == '2027-01-01')
    # ---- opening with damaged data ----
    for n, c in {'broken plan': {**start('2027-01-01'), **done(1, '2027-01-01'), 'p:c1': [{'name': 'x', 'days': 3}, 5], 's:plan': ['c1', 5]}, 'half a file': '{"d:mch:1.0', 'null': 'null'}.items():
        g = app(b, c); nav(g, 'Today'); T('opens with damaged data: ' + n, g.locator('main .ck').count() >= 4 and (c == 'null' or n == 'null' or g.evaluate(f"!!localStorage.getItem('{K}-set-aside')")))
    g = app(b, {'d:mch:1.0.0': ['2027-01-01', 5], 's:red': ['on', 5]}); T('older copies keep their start date and ticks', X(g, "startOf('mch')") == '2027-01-01' and X(g, 'plan().items.filter(done).length') == 1)
    # ---- one list everywhere ----
    for mode, n in [('spread', 1), ('owe', 32), ('slide', 0)]:
        g = app(b, start('2026-12-25', missed=mode)); nav(g, 'Shelf'); strip = g.inner_text('#strip'); nav(g, 'Today'); a = g.locator('main .row .go').all_inner_texts(); day = X(g, 'status().T'); nav(g, 'Days'); row = g.locator('#now').inner_text(); g.click('#now'); d = g.locator('main .row .go').all_inner_texts()
        T(f'{mode}: Today, day page and shelf agree', len(a) == len(d) and [x.split('\n')[0] for x in a] == [x.split('\n')[0] for x in d] and f'{len(a)} of {len(a)} left' in strip and ('+' in row) == (n > 0), (len(a), len(d), strip, row))
        g.click('text=Mark whole day read'); nav(g, 'Today'); T(f'{mode}: marking the day finishes Today', 'All done for today' in g.inner_text('main')); nav(g, 'Days'); T(f'{mode}: the day shows as finished', g.locator('#now.did').count() == 1); g.click('text=Month'); T(f'{mode}: and in the month', g.locator('.cal .now.did').count() == 1)
        g.close()
    g = app(b, start('2026-12-25')); X(g, "status().own.forEach(i=>tick(i,true)),go('days')"); T('own chapters done but catch-up left is not finished', g.locator('#now.did').count() == 0); g.click('text=Month'); T('the month shows it as part done', g.locator('.cal .now.part').count() == 1)
    ok = X(g, """(()=>{ const out=[]; for (const start of ['2026-12-25','2026-06-01','2026-01-10','2027-01-01','2027-02-01']) for (const seed of [1,2,3]) { S={'s:start:mch':[start,5]}; let r=seed; plan().items.forEach(i=>{ r=r*16807%2147483647; if(r%3===0 && i.d<200) S[i.k]=['2026-12-30',5]; });
      const st=status(), seen={}; for(let d=st.T; d<=st.p.days; d++) assigned(st,d).forEach(i=>seen[i.k]=(seen[i.k]||0)+1);
      const owed=st.p.items.filter(i=>!done(i)); out.push(owed.every(i=>seen[i.k]===1) && Object.values(seen).every(n=>n===1)); } return out.every(Boolean); })()"""); T('sharing missed chapters never skips or repeats one', ok)
    # ---- Days a week or a month at a time, Settings as a menu ----
    g = app(b, start('2026-12-25')); nav(g, 'Days'); m = lambda: g.inner_text('main'); T('opens on the week that holds today', g.locator('.day').count() == 7 and 'Week 2 of 53' in m() and g.locator('#now').count() == 1, m())
    g.click('[aria-label=Later]'); T('next week, with a way back', 'Day 15' in m() and 'Go to today' in m()); g.click('text=Go to today'); T('back to today', g.locator('#now').count() == 1); g.click('[aria-label=Earlier]'); T('no week before the first', g.locator('[aria-label=Earlier][disabled]').count() == 1); g.click('.day >> nth=2'); T('a day opens', 'Day 3' in m()); g.click('text=Back to days'); T('and goes back to the same week', 'Day 1' in m() and g.locator('#now').count() == 0)
    g.click('text=Month'); T('month opens with today’s reading under it', 'Day 9' in g.inner_text('.day')); g.click('.cal button:text-is("20")'); T('tapping a date shows its reading', 'Day 27' in g.inner_text('.day'), g.inner_text('.day')); g.click('.day'); T('and tapping that opens it', g.locator('.row').count() >= 4 and 'Day 27' in m()); nav(g, 'Days'); T('the tab always starts at today', 'Day 9' in g.inner_text('.day'))
    X(g, "calView=false,week=99,paint(),1"); T('the last week ends on day 365', g.locator('.day').count() == 1 and 'Day 365' in m()); nav(g, 'Settings'); T('Settings fits one screen', g.evaluate("document.querySelector('.menu').getBoundingClientRect().bottom < innerHeight - 90"))
    for t, want in {'Reading plan': 'Start date', 'Listening': 'Who reads aloud', 'Reading page': 'Text size', 'Look': 'Theme', 'Highlights': 'Tap a verse while reading', 'Progress': 'Mark all unread', 'Backup': 'Save backup file'}.items(): page(g, t); ok = want in m(); g.click('text=Back to settings'); T('settings page: ' + t, ok and g.locator('.menu').count() == 1)
    page(g, 'Look'); g.click('text=Night'); T('a choice stays on its page', g.evaluate("document.documentElement.dataset.look") == 'night' and 'Accent color' in m()); page(g, 'Listening'); g.click('text=Elijah'); nav(g, 'Settings'); T('the menu shows the choice', 'Elijah' in m() and 'Night' in m())
    page(g, 'Progress'); g.click('text=Mark read up to yesterday'); g.click('text=Tap again to mark them all'); T('mark up to yesterday', X(g, 'status().late.length') == 0); g.click('text=Undo this'); g.click('text=Tap again to go back'); T('and undo it on the same page', X(g, 'status().late.length') > 30)
    # ---- what the reminder will say ----
    LINES = "(async()=>{ Object.defineProperty(rem,'able',{get:()=>true}); rem.put({on:true}); await rem.outline(); return (await (await caches.open('db-next')).match('next.json')).json(); })()"
    for mode in ['spread', 'owe', 'slide']:
        for label, st in {'finished today': {**start('2027-01-02', missed=mode), **done(1, '2027-01-02')}, 'nothing read': start('2026-12-28', missed=mode), 'half read': {**start('2027-01-01', missed=mode), **done(1, '2027-01-01'), **done(2, '2027-01-02', [0, 1])}}.items():
            g = app(b, st); o = X(g, LINES); k = json.dumps(saved(g)); g.close(); okk = True
            for iso in ['2027-01-03', '2027-01-05', '2027-02-20']:
                n = app(b, k, now=iso + 'T08:00:00-06:00'); real = [X(n, 'status().T'), X(n, 'refs(assigned(status()))'), X(n, 'refs(status().own)')]; okk = okk and o['days'][iso][0] == real[0] and (o['days'][iso][1] == real[1] or (len(real[1]) > 140 and o['days'][iso][1].startswith(real[2]))); n.close()
            T(f'reminder matches the app later: {mode}, {label}', okk, o['days']['2027-01-03'])
    g = app(b, {**start('2027-01-02', missed='slide'), **done(1, '2027-01-02')}); o = X(g, LINES); T('slide: after day 1, tomorrow is day 2', o['days']['2027-01-03'] == [2, 'Genesis 2, Matthew 2, Ezra 2, Acts 2'] and o['done'] == '2027-01-02', o['days']['2027-01-03'])
    # ---- reminder switch ----
    FAKE = """window.log=[]; window.net=true; window.slow=null; let sub=null; const mk=()=>({endpoint:'https://x/1',options:{applicationServerKey:new Uint8Array([4]).buffer},toJSON(){return{endpoint:this.endpoint,keys:{p256dh:'a',auth:'b'}}},async unsubscribe(){sub=null;return true}});
      Object.defineProperty(navigator.serviceWorker,'ready',{get:async()=>({pushManager:{getSubscription:async()=>sub,subscribe:async()=>sub=mk()}})}); Object.defineProperty(rem,'able',{get:()=>true}); Object.defineProperty(rem,'home',{get:()=>true}); Object.defineProperty(Notification,'permission',{get:()=>'granted'}); Notification.requestPermission=async()=>'granted';
      rem.call=async(p,b)=>{ if(!window.net) throw 0; if(p==='/key') return {key:'BA'}; if(window.slow) await window.slow; log.push(p+(b&&b.time?' '+b.time:'')); return {}; }; window.has=()=>!!sub; rem.put({asked:true}); 1"""
    def rem(): g = app(b, start('2027-01-01'), inst=True); g.clock.run_for(3000); X(g, FAKE); page(g, 'Daily reminder'); g.click('#rem >> text=On'); g.wait_for_function("document.getElementById('rn').textContent.startsWith('Saved')"); return g
    L = lambda g: g.evaluate('log'); note = lambda g: g.inner_text('#rn')
    g = rem(); T('turning on', L(g) == ['/on 07:00']); g.fill('#rt', '08:15'); T('says it is saving', 'Saving' in note(g)); g.click('#rem >> text=Off'); g.clock.run_for(3000); g.wait_for_timeout(200)
    T('off beats a waiting time change', L(g)[-1] == '/off' and not any('08:15' in x for x in L(g)) and not g.evaluate('has()') and 'are off' in note(g), (L(g), note(g)))
    g = rem(); g.evaluate("window.slow=new Promise(r=>window.go=r);1"); g.fill('#rt', '09:00'); g.clock.run_for(1000); g.wait_for_timeout(100); X(g, 'rem.off(),1'); X(g, "rem.put({on:true,time:'10:30'}),rem.settle(),1"); g.evaluate('go()'); g.wait_for_timeout(300); T('choices made while one is being sent: the last wins', L(g)[-1] == '/on 10:30' and g.evaluate('has()'), L(g))
    g = rem(); g.evaluate("window.slow=new Promise(r=>window.go=r);1"); g.fill('#rt', '09:00'); g.clock.run_for(1000); g.wait_for_timeout(100); X(g, 'rem.off(),1'); g.evaluate('go()'); g.wait_for_timeout(300); T('off while a change is being sent stays off', L(g)[-1] == '/off' and not g.evaluate('has()') and not X(g, 'rem.st.on'), L(g))
    g = rem(); g.evaluate('window.net=false'); g.fill('#rt', '06:00'); g.clock.run_for(1000); g.wait_for_timeout(200); T('no internet: says not saved', 'Not saved yet' in note(g), note(g)); g.evaluate('window.net=true'); X(g, 'rem.sync(),1'); g.wait_for_timeout(200); T('and saves it next time', L(g)[-1] == '/on 06:00' and not X(g, 'rem.st.pending'), L(g))
    # ---- chapters that fail, and partial listening ----
    g = app(b, start('2027-01-02'), block='kjv/0\\.json'); g.click('#strip button'); g.wait_for_selector('text=could not load'); T('failed chapter: nothing to tick or play', g.locator('#rb .btn:not([disabled])').count() == 0 and g.locator('#pl[disabled]').count() == 1); g.context.unroute(re.compile('kjv/0\\.json')); g.click('text=Try again'); g.wait_for_selector('#v31'); T('try again works', g.locator('#pl:not([disabled])').count() == 1 and g.locator('#rb .btn[disabled]').count() == 0)
    def listen(v, auto='on'): g = app(b, start('2027-01-02', reader='hannah', auto=auto)); g.click('#strip button'); g.wait_for_selector('#v31'); X(g, f"""rec.load=async()=>({{blob:new Blob([]),t:{{v:Array.from({{length:31}},(_,i)=>i*2)}}}}); rec.ready=()=>window.A=Object.assign(new EventTarget(),{{currentTime:0,ended:false,play:async()=>{{}},pause(){{}}}}); say.start({v}),1"""); g.wait_for_function('!!(window.A&&A.onloadedmetadata)'); g.evaluate('A.onloadedmetadata()'); return g
    hear = lambda g, a, z: g.evaluate('([a,z])=>{for(let t=a;t<=z;t+=1){A.currentTime=t;A.ontimeupdate&&A.ontimeupdate()}}', [a, z])
    isdone = lambda g: X(g, '!!done(plan().byDay[1][0])')
    g = listen(1); hear(g, 0, 61); g.evaluate('A.onended()'); g.wait_for_function("document.querySelector('#rh')?.textContent==='Matthew 1'"); T('all of it heard: ticked, and on to the next', isdone(g))
    g = listen(30); hear(g, 58, 61); g.evaluate('A.onended()'); T('only the end heard: asks, does not tick', not isdone(g) and '2 of 31 verses' in g.inner_text('#ch')); g.click('text=Not yet'); T('not yet leaves it unread', not isdone(g) and g.locator('#ch').count() == 0)
    g = listen(30); hear(g, 58, 61); g.evaluate('A.onended()'); g.click('text=Yes, play next'); g.wait_for_function("document.querySelector('#rh')?.textContent==='Matthew 1'"); T('yes ticks it and plays the next', isdone(g) and X(g, 'say.on'))
    g = listen(1); hear(g, 0, 20); g.evaluate('A.onpause()'); T('pause keeps the place', X(g, 'say.at') == 11, X(g, 'say.at')); X(g, 'say.toggle(),1'); g.wait_for_function('!!A.onloadedmetadata'); g.evaluate('A.onloadedmetadata()'); hear(g, 20, 61); g.evaluate('A.onended()'); g.wait_for_timeout(200); T('paused and resumed to the end counts as all of it', isdone(g))
    g = listen(1); hear(g, 0, 20); X(g, "put('s:reader','elijah'),say.start(say.v),1"); g.wait_for_function('!!A.onloadedmetadata'); g.evaluate('A.onloadedmetadata()'); hear(g, 20, 61); g.evaluate('A.onended()'); g.wait_for_timeout(200); T('changing the reader half way still counts', isdone(g))
    g = listen(1); hear(g, 0, 6); g.evaluate('A.onseeking(),A.currentTime=50,A.ontimeupdate()'); hear(g, 50, 61); g.evaluate('A.onended()'); T('skipping ahead on the lock screen does not count as heard', not isdone(g) and '9 of 31' in g.inner_text('#ch'), g.inner_text('#rb'))
    g = listen(1); hear(g, 0, 30); g.evaluate('A.onseeking(),A.currentTime=4,A.ontimeupdate()'); T('going back moves the marker back', X(g, 'say.v') == 3, X(g, 'say.v')); hear(g, 4, 61); g.evaluate('A.onended()'); g.wait_for_timeout(200); T('and it still counts when finished', isdone(g))
    g = listen(1, 'off'); hear(g, 0, 61); g.evaluate('A.onended()'); T('with ticking off, nothing is ticked', not isdone(g))
    # ---- picking up where you stopped ----
    g = app(b, start('2027-01-02', reader='hannah')); g.click('#strip button'); g.wait_for_selector('#v31'); X(g, "document.getElementById('reader').scrollTop += document.getElementById('v12').getBoundingClientRect().top - pageTop() - 10, 1"); g.wait_for_timeout(700); T('the place is saved while reading', X(g, "get('s:spot').v") == 12, X(g, "get('s:spot')"))
    g.reload(); T('shelf offers to continue', 'Continue' in g.inner_text('#strip') and 'Genesis 1:12' in g.inner_text('#strip') and '4 of 4 left' in g.inner_text('#strip')); nav(g, 'Today'); m = g.inner_text('main'); T('so does Today', 'Continue Genesis 1:12' in m and 'Stopped at verse 12' in m, m)
    g.click('text=Continue Genesis 1:12'); g.wait_for_selector('#v31'); g.wait_for_timeout(100); T('opens at that verse, and Listen starts there', X(g, 'topVerse()') == 12 and X(g, 'say.at') == 12, (X(g, 'topVerse()'), X(g, 'say.at')))
    g.click('[aria-label=Close]'); T('opening and closing does not drift', X(g, "get('s:spot').v") == 12); g.locator('.row .go').nth(1).click(); g.wait_for_function("document.querySelector('#rh')?.textContent==='Matthew 1'&&document.getElementById('v25')"); T('another chapter opens at its top', X(g, 'topVerse()') == 1); g.click('[aria-label=Close]'); T('a glance at another chapter keeps the place', X(g, "get('s:spot').b") == 0)
    g.locator('.ck').nth(0).click(); T('ticking it ends the offer', 'Continue' not in g.inner_text('main') and X(g, 'place()') is None)
    g = listen(1); hear(g, 0, 20); X(g, 'closeReader(),1'); T('closing while listening saves verse and what was heard', X(g, "get('s:spot')") == {'b': 0, 'c': 1, 'v': 11, 'k': 'd:mch:1.0.0', 'h': [[1, 10]]}, X(g, "get('s:spot')"))
    g.click('#strip button'); g.wait_for_selector('#v31'); X(g, 'say.toggle(),1'); g.wait_for_function('!!A.onloadedmetadata'); g.evaluate('A.onloadedmetadata()'); T('listening goes on from there', X(g, 'say.v') == 11); hear(g, 20, 61); g.evaluate('A.onended()'); g.wait_for_timeout(200); T('and finishing it counts as all of it', isdone(g))
    g = listen(5); hear(g, 8, 30); g.evaluate('A.duration=62'); X(g, 'say.skip(-15),1'); T('back 15 seconds', g.evaluate('A.currentTime') == 15); X(g, 'say.skip(-15),say.skip(-15),1'); T('never before the start', g.evaluate('A.currentTime') == 0); g.evaluate('A.currentTime=55'); X(g, 'say.skip(15),1'); T('never past the end', g.evaluate('A.currentTime') == 61.5); T('skip buttons show while playing', g.locator('.jumps .btn').count() == 2)
    g = app(b, start('2027-01-02')); X(g, "openReader({b:18,c:119},null),1"); g.wait_for_selector('#v176'); X(g, "document.getElementById('reader').scrollTop += document.getElementById('v60').getBoundingClientRect().top - pageTop() - 10, 1"); X(g, 'closeReader(),1'); nav(g, 'Today'); T('a chapter outside today gets its own button', 'Read Genesis 1' in g.inner_text('main') and 'Continue Psalm 119:60' in g.inner_text('main'), g.inner_text('main')); g.click('text=Continue Psalm 119:60'); g.wait_for_selector('#v176'); g.wait_for_timeout(100); T('and opens there', X(g, 'topVerse()') == 60, X(g, 'topVerse()'))
    for bad_spot in ({'b': 0, 'c': 99, 'v': 1, 'k': None, 'h': []}, {'b': 0, 'c': 1, 'v': 2, 'k': 5, 'h': []}, 'x'): g = app(b, {**start('2027-01-02'), 's:spot': [bad_spot, 5]}); nav(g, 'Today'); T('a damaged place is ignored', 'Read Genesis 1' in g.inner_text('main')); g.close()
    # ---- custom plans ----
    old = {**start('2027-01-01'), 'p:c1': [PLAN, 5], 's:plan': ['c1', 5], 's:start:c1': ['2027-01-01', 5], 'd:c1:64.1.1': ['2027-01-01', 5], 'd:c1:64.1.3': ['2027-01-02', 5]}
    DONE = "plan().items.filter(done).map(i=>i.t+':'+i.b+'.'+i.c+':'+(i.r??''))"
    g = app(b, old); T('older plans open with the same ticks', X(g, DONE) == ['0:64.1:0', '1:64.1:0'], X(g, DONE))
    page(g, 'Reading plan'); g.click('text=Edit this plan'); g.fill('#pd', '20'); g.press('#pd', 'Tab'); g.click('text=Save plan'); T('editing the days keeps every tick', X(g, DONE) == ['0:64.1:0', '1:64.1:0'] and X(g, 'plan().days') == 20, X(g, DONE))
    page(g, 'Reading plan'); g.click('text=Edit this plan'); g.click('text=Remove >> nth=0'); T('warns about finished readings that go', '1 finished reading is' in g.inner_text('main')); g.click('text=Save plan'); g.click('text=Tap again to save anyway'); T('removing a part does not move ticks', X(g, DONE) == ['0:64.1:0'] and X(g, 'plan().items.filter(done)[0].k').endswith('-0'), X(g, DONE))
    page(g, 'Progress'); g.click('text=Undo this'); g.click('text=Tap again to go back'); T('an edit can be undone', len(X(g, DONE)) == 2, X(g, DONE))
    page(g, 'Reading plan'); g.click('text=Edit this plan'); g.click('text=Delete this plan'); T('deleting asks first', X(g, 'plan().id') == 'c1'); g.click('text=Tap again to delete it'); T('deleted', X(g, 'plan().id') == 'mch'); g.click('text=Undo this'); g.click('text=Tap again to go back'); T('and brought back with its ticks', X(g, 'plan().id') == 'c1' and len(X(g, DONE)) == 2)
    g = app(b, {**start('2027-01-01'), 'p:c2': [{'name': 'Rest', 'days': 10, 'tracks': [{'b': [64], 'x': 1}]}, 5], 's:plan': ['c2', 5], 's:start:c2': ['2027-01-01', 5]}); nav(g, 'Today'); r = X(g, 'plan().byDay.slice(1).filter(l=>l.length).length'); T('a plan with rest days works', r == 1 and ('No new chapters today' in g.inner_text('main')))
    # ---- dates ----
    for iso, want in {'2027-03-14T03:30:00-05:00': 73, '2027-11-07T01:30:00-06:00': 311, '2027-12-31T23:59:00-06:00': 365, '2028-01-01T00:01:00-06:00': 365}.items(): g = app(b, start('2027-01-01'), now=iso); T('day number on ' + iso[:10], X(g, 'status().T') == want, X(g, 'status().T')); g.close()
    g = app(b, start('2027-12-20'), now='2028-02-29T12:00:00-06:00'); T('over New Year and a leap day', X(g, 'status().T') == 72 and X(g, 'isoOf(dt(dateOf(status(),72)))') == '2028-02-29')
    g = app(b, start('2027-02-01')); nav(g, 'Today'); T('a later start date', 'Your plan starts Monday, February 1' in g.inner_text('main') and X(g, 'status().late.length') == 0)
    T('split chapters and repeats: every verse of the year is planned', X(g, "(()=>{const n={};plan('mch').items.forEach(i=>{for(let v=i.s||1;v<=(i.e||VERSES[i.b][i.c-1]);v++)n[i.b+'.'+i.c+'.'+v]=1});return Object.keys(n).length})()") == 31102 and X(g, "new Set(plan('mch').items.map(i=>i.k)).size") == 1621)
    # ---- touch, keyboard, large text ----
    g = app(b, start('2027-01-02', size=32)); g.click('#strip button'); g.wait_for_selector('#v31'); T('reader takes the focus and covers the rest', g.evaluate("document.activeElement.id==='rh' && document.getElementById('main').inert")); T('largest text stays inside the screen', g.evaluate("document.getElementById('reader').scrollWidth<=innerWidth"))
    g.focus('#v1'); g.keyboard.press('ArrowDown'); g.keyboard.press('Enter'); T('verses can be picked with a keyboard', X(g, 'sel') == 2); X(g, 'sel=null,bar(),1')
    c = g.context.new_cdp_session(g)
    def drag(pts): c.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': pts[0][0], 'y': pts[0][1]}]}); [c.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y}]}) for x, y in pts[1:]]; c.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); g.wait_for_timeout(150)
    for n, pts in {'straight up': [(200, 700 - i * 30) for i in range(15)], 'a slanted thumb': [(200 + i * 12, 700 - i * 30) for i in range(13)], 'up, then across': [(200, 600), (200, 560), (210, 500), (300, 480), (380, 470)]}.items(): drag(pts); T('scrolling is not a swipe: ' + n, g.locator('#reader:not([hidden])').count() == 1 and not X(g, 'say.on') and g.locator('#ch').count() == 0)
    drag([(60 + i * 20, 500) for i in range(12)]); T('a real swipe right still goes back', g.locator('#reader[hidden]').count() == 1); T('and the page behind works again', not g.evaluate("document.getElementById('main').inert"))
    nav(g, 'Today'); g.locator('.ck').nth(1).focus(); g.keyboard.press('Space'); T('ticking keeps the keyboard’s place', g.evaluate("[...document.querySelectorAll('.ck')].indexOf(document.activeElement)") == 1 and g.locator('.ck[aria-checked=true]').count() == 1)
    for w in (320, 390, 1280):
        g = app(b, start('2026-12-25'), w=w); over = []
        for t in ('Shelf', 'Today', 'Days', 'Settings', 'Reading plan', 'Listening', 'Reading page', 'Look', 'Progress', 'Backup', 'month'): (nav(g, t) if t in ('Shelf', 'Today', 'Days', 'Settings') else (nav(g, 'Days'), g.click('text=Month')) if t == 'month' else page(g, t)); over += [t] if g.evaluate('document.documentElement.scrollWidth>innerWidth') else []
        T(f'nothing runs off a {w}-wide screen', not over, over)
    T('no errors on any page', not errs, errs); b.close()
print(f'{good} passed, {bad} failed'); raise SystemExit(bad > 0)
