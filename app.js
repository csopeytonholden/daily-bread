{
// ---------- small helpers ----------
const $ = id => document.getElementById(id);
const h = (tag, props = {}, ...kids) => {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || (v === false && !k.startsWith('aria-'))) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') e.style.cssText = v;
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true && !k.startsWith('aria-') ? '' : v);
  }
  e.append(...kids.flat(9).filter(x => x != null && x !== false));
  return e;
};
const ICONS = { shelf: 'M4 4h4v16H4zM10 7h4v13h-4zM16 5l4-1 1 15-4 1z', today: 'M12 3v3M5 6l2 2M19 6l-2 2M7 14a5 5 0 0 1 10 0M3 18h18', days: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5', set: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6', back: 'M15 5l-7 7 7 7', up: 'M5 15l7-7 7 7', down: 'M5 9l7 7 7-7', next: 'M9 5l7 7-7 7', play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', aa: 'M3 18l5-13 5 13M5 13h6M15 18l3-8 3 8M16 15h4', check: 'M5 12l5 5 9-10' };
const ic = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', ICONS[n]); s.append(p); return s; };
const toast = t => { $('toast').replaceChildren(h('span', {}, t)); clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').replaceChildren(), 2600); };
const pad = n => String(n).padStart(2, '0');
const isoOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => isoOf(new Date());
const dt = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (iso, n) => { const d = dt(iso); d.setDate(d.getDate() + n); return isoOf(d); };
const gap = (a, b) => { const u = x => { const [y, m, d] = x.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((u(b) - u(a)) / 864e5); };
const fmt = (iso, o = { weekday: 'long', month: 'long', day: 'numeric' }) => dt(iso).toLocaleDateString('en-US', o);

// ---------- saved state: one map of key -> [value, time]; the newest time wins when devices merge ----------
// s:* settings, p:* custom plans, d:<plan>:<reading> date read, h:<book>.<chapter>.<verse> highlight
const KEY = 'daily-bread-v1';
let S = {};
// Every entry is checked before it is trusted, whether it was saved here, pasted in, opened from a file or synced.
const isMap = o => !!o && typeof o === 'object' && !Array.isArray(o);
const int = (n, a, z) => Number.isInteger(n) && n >= a && n <= z;
const realDate = x => { if (typeof x !== 'string' || !/^(19|20|21)\d\d-\d\d-\d\d$/.test(x)) return false; const [y, m, d] = x.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };
const among = (...l) => v => l.includes(v);
const RULES = { name: v => typeof v === 'string' && v.length > 0 && v.length <= 24, plan: v => typeof v === 'string' && /^[a-z0-9]{1,20}$/.test(v), look: among('leather', 'clean', 'night', 'sunrise'), accent: v => v === '' || /^#[0-9a-f]{6}$/i.test(v), first: among('shelf', 'today', 'days', 'calendar'), missed: among('spread', 'owe', 'slide'), size: v => int(v, 12, 40), face: among('serif', 'sans'), layout: among('lines', 'para'), label: among('both', 'day', 'date'), rate: v => typeof v === 'number' && v >= .5 && v <= 2, reader: among('hannah', 'samuel', 'elijah', 'phone'), voice: v => typeof v === 'string' && v.length <= 300, auto: among('on', 'off'), swipe: among('on', 'off'),
  spot: o => isMap(o) && int(o.v, 1, VERSES[o.b]?.[o.c - 1] || 0) && (o.k === null || (typeof o.k === 'string' && /^d:[a-z0-9]{1,20}:[a-z0-9.-]{1,40}$/.test(o.k))) && Array.isArray(o.h) && o.h.length < 100 && o.h.every(r => Array.isArray(r) && r.length === 2 && int(r[0], 1, 176) && int(r[1], r[0], 176)) };
const goodPlan = p => isMap(p) && typeof p.name === 'string' && p.name.length > 0 && p.name.length <= 60 && int(p.days, 1, 1100) && Array.isArray(p.tracks) && int(p.tracks.length, 1, 6) &&
  p.tracks.every(t => isMap(t) && Array.isArray(t.b) && t.b.length > 0 && new Set(t.b).size === t.b.length && t.b.every(b => int(b, 0, 65)) && int(t.x, 1, 12) && (t.i == null || (typeof t.i === 'string' && /^[a-z0-9]{1,12}$/.test(t.i)))) && new Set(p.tracks.map(t => t.i ?? t)).size === p.tracks.length;
function goodEntry(k, e) {         // true when this key and its [value, time] can be used safely
  if (!Array.isArray(e) || typeof e[1] !== 'number' || !Number.isFinite(e[1]) || e[1] < 0) return false;
  const v = e[0]; let m;
  if (k.startsWith('d:')) return /^d:[a-z0-9]{1,20}:[a-z0-9.-]{1,40}$/.test(k) && (v === null || v === 'x' || realDate(v));
  if ((m = k.match(/^h:(\d{1,2})\.(\d{1,3})\.(\d{1,3})$/))) return +m[3] >= 1 && +m[3] <= (VERSES[+m[1]]?.[m[2] - 1] || 0) && (v === null || int(v, 1, 4));
  if (k.startsWith('p:')) return /^p:[a-z0-9]{1,20}$/.test(k) && k !== 'p:mch' && (v === null || goodPlan(v));
  if (k.startsWith('s:start:')) return /^s:start:[a-z0-9]{1,20}$/.test(k) && (v === null || realDate(v));
  if (k.startsWith('s:')) { const r = RULES[k.slice(2)]; return !!r && (v === null || r(v)); }
  return false;
}
{ // Anything unreadable is set aside, never silently thrown away, and can never stop the app from opening.
  let raw = null, bad = false; try { raw = localStorage.getItem(KEY); } catch {}
  if (raw) { try { const o = JSON.parse(raw); if (!isMap(o)) throw 0; for (const k in o) if (goodEntry(k, o[k])) S[k] = o[k]; else if (!/^s:/.test(k) || RULES[k.slice(2)] || k.startsWith('s:start:')) bad = true; } catch { bad = true; } }
  if (bad) try { localStorage.setItem(KEY + '-set-aside', raw); } catch {}
}
// A new reader starts today. Copies from before this rule all began on January 1, 2027, so keep that date for them.
// The tiny times (1, 2, 3) let a start date chosen in Settings or pasted in a progress code win.
if (!window.claude && !S['s:start:mch']) { S['s:start:mch'] = Object.keys(S).length ? ['2027-01-01', 3] : [today(), 1]; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }
const DEF = { name: 'Daily Bread', plan: 'mch', look: 'leather', accent: '', first: 'shelf', missed: 'spread', size: 20, face: 'serif', layout: 'lines', label: 'both', rate: 1, reader: 'hannah', voice: '', auto: 'on', swipe: 'on' };
const get = (k, d) => { const e = S[k]; return e && e[0] != null ? e[0] : d; };
const cfg = k => get('s:' + k, DEF[k]);
const put = (k, v) => { S[k] = [v, Date.now()]; dirty(k); };
const groupOf = k => k.startsWith('d:') ? 'done-' + k.split(':')[1] : k.startsWith('h:') ? 'highlights' : 'core';
const saveLocal = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch { toast('Could not save. This device may be out of space'); return false; } };
const merge = m => { let ch = false; for (const k in m) { const a = m[k], b = S[k]; if (goodEntry(k, a) && (!b || a[1] > b[1])) { S[k] = [a[0], a[1]]; ch = true; } } return ch; };
// Another window of the app saved something: take its news instead of writing over it later.
addEventListener('storage', e => { if (e.key !== KEY || !e.newValue) return; try { if (merge(JSON.parse(e.newValue))) { planCache = {}; if (!R) paint(true); } } catch {} });

// ---------- safety copy, backup files and progress codes ----------
// Before anything big (adding a backup, clearing or restarting a plan, deleting or editing one) a copy is kept, so it can be undone.
const SAFE = 'daily-bread-undo';
const snap = label => { try { localStorage.setItem(SAFE, JSON.stringify({ label, at: Date.now(), S })); return true; } catch { return false; } };
const lastSnap = () => { try { const o = JSON.parse(localStorage.getItem(SAFE)); return o && isMap(o.S) && typeof o.label === 'string' && Number.isFinite(o.at) ? o : null; } catch { return null; } };
function setAll(to) {              // make everything here match `to`, stamped as the newest change so a sync keeps it
  const t = Date.now();
  for (const k of new Set([...Object.keys(S), ...Object.keys(to)])) { const v = to[k]?.[0] ?? null; if (JSON.stringify(S[k]?.[0] ?? null) === JSON.stringify(v)) continue; S[k] = [v, t]; pend.add(groupOf(k)); }
  planCache = {}; draft = null; saveLocal(); push();
}
function undoLast() { const o = lastSnap(); if (!o) return; const now = structuredClone(S); setAll(o.S); try { localStorage.setItem(SAFE, JSON.stringify({ label: /^Undo: /.test(o.label) ? o.label.slice(6) : 'Undo: ' + o.label, at: Date.now(), S: now })); } catch {} }
function readBackup(text) {        // looks at the whole backup before anything is saved; adds nothing itself
  let m; try { m = JSON.parse(text); } catch { return { error: 'This is not a complete backup or code. Copy all of it and try again.' }; }
  if (isMap(m) && isMap(m.data)) m = m.data;
  if (!isMap(m) || !Object.keys(m).some(k => /^[sdph]:/.test(k))) return { error: 'This is not a Daily Bread backup or code.' };
  const late = Date.now(), all = {}, add = {}, c = { reads: 0, marks: 0, plans: 0, sets: 0, kept: 0, back: 0, bad: 0 };
  for (const k in m) { if (!/^[sdph]:/.test(k) || (k.startsWith('s:') && !k.startsWith('s:start:') && !RULES[k.slice(2)])) continue; if (goodEntry(k, m[k])) all[k] = [m[k][0], Math.min(m[k][1], late)]; else c.bad++; }
  if (c.bad) return { error: `This backup is damaged: ${c.bad} ${c.bad === 1 ? 'entry does' : 'entries do'} not make sense. Nothing was changed.` };
  // Each reading has to belong to a plan that is in the backup or already here.
  const keys = {}, has = id => keys[id] ||= new Set((id === 'mch' ? plan('mch').items : S['p:' + id]?.[0] ? build(S['p:' + id][0], id) : []).concat(id !== 'mch' && all['p:' + id]?.[0] ? build(all['p:' + id][0], id) : []).map(i => i.k));
  for (const k in all) if (k.startsWith('d:') && all[k][0] && !has(k.split(':')[1]).has(k)) { delete all[k]; c.lost = (c.lost || 0) + 1; }
  const pl = all['s:plan']?.[0]; if (pl && pl !== 'mch' && !all['p:' + pl]?.[0] && !S['p:' + pl]?.[0]) delete all['s:plan'];
  all['s:start:mch'] ||= ['2027-01-01', 2];
  for (const k in all) {
    const [v, t] = all[k], now = S[k]; if (v === null) continue;                    // adding never un-reads, un-highlights or deletes
    if (k.startsWith('d:')) { if (now?.[0]) continue; c.reads++; if (now) c.back++; add[k] = [v, late]; }
    else if (k.startsWith('s:')) { if ((!now || now[1] === 1 || t > now[1]) && now?.[0] !== v) { c.sets++; add[k] = [v, t]; } }
    else if (!now?.[0]) { c[k[0] === 'h' ? 'marks' : 'plans']++; add[k] = [v, late]; }
    else if (JSON.stringify(now[0]) !== JSON.stringify(v)) c.kept++;
  }
  return { all, add, c, total: Object.keys(all).filter(k => k.startsWith('d:') && all[k][0]).length };
}
const fileName = () => `Daily-Bread-backup-${today()}.json`;
async function saveFile() {
  const text = JSON.stringify({ app: 'Daily Bread', version: 1, saved: new Date().toISOString(), data: S }), file = new File([text], fileName(), { type: 'application/json' });
  try { if (/iPhone|iPad|iPod|Android/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] }); } catch (e) { if (e?.name === 'AbortError') return; }
  const u = URL.createObjectURL(file), a = h('a', { href: u, download: file.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000);
}
let imp = null;                    // the backup being looked at: { text, r }
const undoBox = o => h('div.set', { style: 'padding-bottom:6px' }, h('b', {}, 'Undo'), h('p.note', {}, `${o.label}, ${new Date(o.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}. This puts everything back to how it was just before.`), sure('Undo this', 'Tap again to go back', () => { undoLast(); imp = null; apply(); paint(); toast('Put back'); }));
function backupPanel() {
  const look = text => { imp = { text, r: readBackup(text) }; paint(); $('impr')?.focus(); }, n = (x, one, many) => `${x} ${x === 1 ? one : many || one + 's'}`;
  const finish = (label, fn) => { if (!snap(label)) return toast('Not enough space to keep a safety copy, so nothing was changed'); fn(); imp = null; apply(); paint(); toast('Done. You can undo this below'); };
  const r = imp?.r, c = r?.c, o = lastSnap(), file = h('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', hidden: true, onchange: async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 5e6) return toast('That file is too large to be a backup'); look(await f.text()); } });
  return [h('h2.sect', {}, 'Backup and moving'), h('div.panel', {},
    h('div.set', {}, h('b', {}, 'Save a copy'), h('p.note', {}, 'Your reading, highlights, plans and settings, to keep safe or move to another device.'), h('div.two', {}, h('button.btn', { onclick: saveFile }, 'Save backup file'), h('button.btn.q', { onclick: async () => { const t = JSON.stringify(S); try { await navigator.clipboard.writeText(t); toast('Code copied'); } catch { imp = { text: t }; paint(); $('bk').focus(); $('bk').select(); toast('Copy the selected text'); } } }, 'Copy my code'))),
    h('div.set', {}, h('label', { for: 'bk' }, 'Bring in a copy'), h('p.note', {}, 'You will see what it holds before anything changes.'), h('textarea', { id: 'bk', rows: 3, placeholder: 'Paste a code here', value: imp?.text || '' }), h('div.two', {}, h('button.btn', { onclick: () => $('bk').value.trim() ? look($('bk').value) : toast('Paste a code first') }, 'Check this code'), file, h('button.btn.q', { onclick: () => file.click() }, 'Open backup file')),
      r && h('div', { id: 'impr', tabindex: -1, role: 'status', style: 'border:1.5px solid var(--line);border-radius:10px;padding:12px 14px;margin-bottom:16px;outline:0' }, r.error ? h('p', { style: 'margin:0' }, r.error) : [
        h('b', {}, 'Adding this would bring in:'), h('p', { style: 'margin:6px 0' }, `${n(c.reads, 'reading')}, ${n(c.marks, 'highlight')}, ${n(c.plans, 'plan')} and ${n(c.sets, 'newer setting')}.`),
        h('p.note', {}, 'Nothing you have read or highlighted here is removed.', c.back > 0 && ` ${n(c.back, 'reading')} you unticked here would be ticked again.`, c.kept > 0 && ` ${n(c.kept, 'item is', 'items are')} different here, and this device’s version stays.`, c.lost > 0 && ` ${n(c.lost, 'reading')} did not match any plan and will be left out.`),
        h('button.btn.wide', { style: 'margin:0 0 8px', onclick: () => finish('Added a backup', () => { Object.assign(S, r.add); Object.keys(r.add).forEach(k => pend.add(groupOf(k))); planCache = {}; saveLocal(); push(); }) }, 'Add to what is here'),
        sure('Replace everything here', `Tap again: use only the backup (${n(r.total, 'reading')})`, () => finish('Replaced with a backup', () => setAll(r.all))),
        h('button.btn.q.wide', { onclick: () => { imp = null; paint(); } }, 'Cancel')])),
    o && undoBox(o))];
}
let col = null, ready = false, busy = false, where = 'on this device', pend = new Set(), timer;
const dirty = k => { saveLocal(); pend.add(groupOf(k)); clearTimeout(timer); timer = setTimeout(push, 700); };
async function push() {
  if (!ready || busy || !pend.size) return;
  busy = true;
  const g = [...pend][0]; pend.delete(g);
  const m = {}; for (const k in S) if (groupOf(k) === g) m[k] = S[k];
  let ok = true;
  try { await col.doc(g).set({ m }); where = 'to your Claude account, and on this device'; }
  catch { ok = false; pend.add(g); where = 'on this device only for now'; }
  busy = false;
  if (pend.size) { clearTimeout(timer); timer = setTimeout(push, ok ? 50 : 8000); }
}
async function connect() {
  if (!window.claude?.use) return;
  const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
  const id = user && await user.id();
  if (!db || !id) return;
  col = db.collection('data/users/' + id);
  col.onSnapshot(q => {
    let ch = false; const seen = {};
    for (const d of q.docs) { const m = d.data()?.m || {}; seen[d.id] = m; ch = merge(m) || ch; }
    if (!q.metadata.fromCache && !q.metadata.hasPendingWrites) {
      ready = true; where = 'to your Claude account, and on this device';
      for (const k in S) { const r = seen[groupOf(k)]?.[k]; if (!r || r[1] < S[k][1]) pend.add(groupOf(k)); }
      push();
    }
    if (ch) { saveLocal(); planCache = {}; paint(true); }
  }, () => { ready = false; where = 'on this device'; });
}

// ---------- plans ----------
const OT = [...Array(39).keys()], NT = [...Array(27).keys()].map(i => i + 39);
const SETS = { 'Old Testament': OT, 'New Testament': NT, 'Law': [0, 1, 2, 3, 4], 'History': OT.slice(5, 17), 'Poetry': [17, 18, 19, 20, 21], 'Prophets': OT.slice(22), 'Gospels': [39, 40, 41, 42], 'Letters': NT.slice(5, 26) };
const STARTERS = [
  { name: 'Straight through', days: 365, tracks: [{ b: [...OT, ...NT], x: 1 }] },
  { name: 'Old and New daily', days: 365, tracks: [{ b: OT, x: 1 }, { b: NT, x: 1 }] },
  { name: 'Four-part daily', days: 365, tracks: [{ b: OT.filter(i => i !== 18 && i !== 19), x: 1 }, { b: NT, x: 1 }, { b: [18], x: 2 }, { b: [19], x: 12 }] },
  { name: 'New Testament in 90 days', days: 90, tracks: [{ b: NT, x: 1 }] }];
let planCache = {};
const customs = () => Object.keys(S).filter(k => k.startsWith('p:') && S[k][0]).map(k => ({ id: k.slice(2), ...S[k][0] }));
// Each part has its own short id (t.i), and a reading is named after its part, so editing one part never moves ticks in
// another. Plans saved before this counted repeats across the whole plan; they get ids, and their ticks move, when edited.
const editable = (def, id) => ({ ...structuredClone(def), id, tracks: def.tracks.map((t, o) => ({ ...structuredClone(t), o })) });
function named(tracks) { let n = 0; const used = new Set(tracks.map(t => t.i)); return tracks.map(t => { let i = t.i; if (!i) { do i = Date.now().toString(36).slice(-5) + (n++).toString(36); while (used.has(i)); used.add(i); } return { b: t.b, x: t.x, i }; }); }
function moves(old, tracks, next, id) {   // what an edit does to readings already done: [old key, new key or null when it is no longer in the plan]
  const to = {}; build(next, id).forEach(i => to[[tracks[i.t].o, i.b, i.c, i.r]] = i.k);
  return build(old, id).filter(done).map(i => [i.k, to[[i.t, i.b, i.c, i.r]] || null]);
}
function build(def, id) {           // spread each part's chapters over the days, balanced by length
  const items = [], count = {};
  def.tracks.forEach((t, ti) => {
    const ch = []; for (let r = 0; r < t.x; r++) for (const b of t.b) WORDS[b].forEach((w, c) => ch.push([b, c + 1, w, r]));
    const tot = ch.reduce((a, c) => a + c[2], 0); let run = 0;
    for (const [b, c, w, r] of ch) { const n = count[b + '.' + c] = (count[b + '.' + c] || 0) + 1; items.push({ k: `d:${id}:${b}.${c}.${t.i ? t.i + '-' + r : n}`, r, d: Math.min(def.days, Math.floor((run + w / 2) / tot * def.days) + 1), t: ti, b, c }); run += w; }
  });
  return items.sort((a, b) => a.d - b.d || a.t - b.t);
}
function plan(id = cfg('plan')) {
  if (planCache[id]) return planCache[id];
  let p;
  const c = S['p:' + id]?.[0];
  if (c) p = { id, name: c.name, days: c.days, items: build(c, id) };
  else { id = 'mch'; p = { id, name: 'M’Cheyne', days: 365, items: MCH.flatMap((d, i) => d.flatMap((r, t) => r.map((x, n) => ({ k: `d:mch:${i + 1}.${t}.${n}`, d: i + 1, t, b: x[0], c: x[1], s: x[2], e: x[3] })))) }; }
  p.byDay = Array.from({ length: p.days + 1 }, () => []);
  p.items.forEach(i => p.byDay[i.d].push(i));
  return planCache[id] = p;
}
const startOf = id => get('s:start:' + id, '2027-01-01');
const done = i => get(i.k, null);
const words = i => i.s ? WORDS[i.b][i.c - 1] * (i.e - i.s + 1) / VERSES[i.b][i.c - 1] : WORDS[i.b][i.c - 1];
const mins = l => Math.max(1, Math.round(l.reduce((a, i) => a + words(i), 0) / 220));
const nm = b => b === 18 ? 'Psalm' : NAMES[b];
const ref = i => nm(i.b) + (WORDS[i.b].length > 1 ? ' ' + i.c : '') + (i.s ? ':' + i.s + '-' + i.e : '');
function refs(l) {                 // "Genesis 9-10, Matthew 9"
  const o = [];
  for (const i of l) { const p = o[o.length - 1]; if (p && p.b === i.b && p.z + 1 === i.c && !i.s && !p.s) p.z = i.c; else o.push({ b: i.b, c: i.c, z: i.c, s: i.s, e: i.e }); }
  return o.map(p => p.z > p.c ? (p.b === 18 ? 'Psalms' : NAMES[p.b]) + ' ' + p.c + '-' + p.z : ref(p)).join(', ');
}
// What is due now. "spread" shares missed chapters evenly over the days that are left.
function status(now = today()) {
  const p = plan(), start = startOf(p.id);
  let T = gap(start, now) + 1;
  const before = T < 1, over = T > p.days, mode = cfg('missed');
  T = Math.max(1, Math.min(p.days, T));
  if (mode === 'slide') { const f = p.byDay.findIndex((l, d) => d && l.some(i => !done(i) || done(i) === now)); if (f > 0) T = Math.min(T, f); }
  const late = p.items.filter(i => i.d < T && (!done(i) || done(i) === now));
  const left = p.days - T + 1, per = mode === 'spread' && !over ? Math.ceil(late.length / left) : late.length;
  return { p, now, start, T, before, over, late, per, own: p.byDay[T], catchup: late.slice(0, per), extra: d => mode === 'spread' && d > T ? late.slice(per * (d - T), per * (d - T + 1)) : [] };
}
// The one list of what belongs to a day, used by Today, the shelf, Days, the month and the reminder: that day's own
// chapters, then the missed ones shared to it. Catch-up leaves the list once it has all been read.
function assigned(st, d = st.T) {
  const x = d === st.T ? st.catchup : st.extra(d).filter(i => !done(i));
  return [...st.p.byDay[d], ...(x.some(i => !done(i)) ? x : [])];
}
const dateOf = (st, d) => cfg('missed') === 'slide' ? addDays(st.now, d - st.T) : addDays(st.start, d - 1);
const dayLabel = (st, d) => { const a = 'Day ' + d, b = fmt(dateOf(st, d), { weekday: 'short', month: 'short', day: 'numeric' }), l = cfg('label'); return l === 'day' ? a : l === 'date' ? b : a + ', ' + b; };
function streak() {
  const set = new Set(); for (const k in S) if (k.startsWith('d:') && /^\d{4}-/.test(S[k][0] || '')) set.add(S[k][0]);
  let d = today(), n = 0; if (!set.has(d)) d = addDays(d, -1);
  while (set.has(d)) { n++; d = addDays(d, -1); } return n;
}
const pct = p => { const n = p.items.filter(done).length / p.items.length * 100; return n && n < 10 ? n.toFixed(1) : String(Math.floor(n)); };
const tick = (i, on) => { put(i.k, on ? today() : null); if (on && get('s:spot')?.k === i.k) put('s:spot', null); };
// The place where reading or listening stopped: the verse, and which verses were already heard. Gone once that reading is done.
function place() {
  const o = get('s:spot'); if (!o) return null;
  const item = o.k && plan().items.find(i => i.k === o.k); if (item && done(item)) return null;
  return { ...o, item, name: `${nm(o.b)} ${WORDS[o.b].length > 1 ? o.c + ':' : ''}${o.v}` };
}

// A button for big changes: the first tap only asks, the second does it.
const sure = (text, again, fn) => { let armed = false; const b = h('button.btn.q.wide', { style: 'margin:0 0 10px', onclick: () => { if (!armed) { armed = true; b.textContent = again; setTimeout(() => { armed = false; b.textContent = text; }, 4000); return; } fn(); paint(true); } }, text); return b; };

// ---------- screens ----------
let tab = { calendar: 'days' }[cfg('first')] || cfg('first'), week = null, month = null, picked = null, calView = cfg('first') === 'calendar', sub = null, draft = null;
const TABS = [['shelf', 'Shelf'], ['today', 'Today'], ['days', 'Days'], ['set', 'Settings']];
const go = (t, s = null) => { tab = t; sub = s; paint(); scrollTo(0, 0); };
const head = (title, line, right) => h('div.top', {}, h('div', {}, h('h1', {}, title), line && h('p', {}, line)), right);
const itemRow = (i, list, small) => {
  const on = !!done(i);
  return h('div.row' + (on ? '.did' : ''), {}, h('button.go', { onclick: () => openReader(i, list) }, ref(i), h('small', {}, !on && place()?.item === i ? `Stopped at verse ${place().v}` : small || 'About ' + mins([i]) + ' min')),
    h('button.ck', { role: 'checkbox', 'aria-checked': on, 'aria-label': ref(i) + ' read', onclick: () => { tick(i, !on); paint(true); } }, h('i', {}, ic('check'))));
};
const COLORS = ['#7c2a22', '#2c5140', '#23406a', '#8a5a1c', '#4c2f5e', '#1f5a63', '#6b3b1c'];
const ROWS = [[0, 10], [10, 20], [20, 30], [30, 39], [39, 48], [48, 57], [57, 66]];
const V = {
  shelf() {
    const st = status(), p = st.p, n = Array(66).fill(0), t = Array(66).fill(0);
    p.items.forEach(i => { t[i.b]++; if (done(i)) n[i.b]++; });
    const full = n.filter((x, b) => t[b] && x === t[b]).length, s = streak();
    const row = ([a, z]) => h('div.shelf', {}, NAMES.slice(a, z).map((name, j) => {
      const b = a + j, f = t[b] ? n[b] / t[b] : 0, w = Math.sqrt(WORDS[b].reduce((x, y) => x + y, 0));
      return h('button.sp' + (f === 1 ? '.full' : '') + (t[b] ? '' : '.out'), { 'aria-label': `${name}, ${Math.round(f * 100)}% read`, onclick: () => go('shelf', { book: b }), style: `--c:${COLORS[(b * 3 + (b >> 2)) % 7]};--p:${f ? Math.max(6, f * 100) : 0}%;flex-grow:${(w / 60).toFixed(2)};height:${b === 21 ? 112 : 98 + (b * 7) % 5 * 3.5}px` }, name);
    }));
    return [head(cfg('name'), `Day ${st.T} of ${p.days}, ${fmt(st.now)}`, h('div.big', {}, h('b', {}, pct(p) + '%'), full ? full + ' of 66 finished' : 'read')),
      s > 0 && h('p.onbg', { style: 'margin:-6px 0 14px' }, s === 1 ? '1 day streak' : s + ' day streak'),
      h('h2.sect', {}, 'Old Testament'), ROWS.slice(0, 4).map(row), h('h2.sect', {}, 'New Testament'), ROWS.slice(4).map(row)];
  },
  book(b) {
    const p = plan(), by = {}; p.items.filter(i => i.b === b).forEach(i => (by[i.c] ||= []).push(i));
    const all = Object.values(by).flat(), n = all.filter(done).length;
    return [h('button.btn.q', { onclick: () => go('shelf'), style: 'margin-bottom:16px' }, 'Back to shelf'), head(NAMES[b], all.length ? `${n} of ${all.length} readings done in this plan` : 'Not part of this plan'),
      h('div.panel', {}, h('div.chg', {}, WORDS[b].map((_, c) => { const l = by[c + 1] || [], d = l.filter(done).length; return h('button' + (l.length && d === l.length ? '.did' : d ? '.part' : ''), { onclick: () => openReader({ b, c: c + 1 }, null), 'aria-label': `Chapter ${c + 1}` }, String(c + 1)); })), h('p.note', {}, 'Tap a chapter to read it. An outline means it has been read once and comes around again.'))];
  },
  today() {
    const st = status(), list = assigned(st), late = list.slice(st.own.length), left = list.filter(i => !done(i)), s = streak(), sp = place(), here = sp && left.includes(sp.item);
    return [head('Today', fmt(st.now), h('div.big', {}, h('b', {}, String(s)), 'day streak')),
      st.before && h('p.onbg', {}, `Your plan starts ${fmt(st.start)}. You can read ahead.`), st.over && h('p.onbg', {}, 'The last day has passed. Anything left is listed here.'),
      h('div.panel', {}, st.own.map(i => itemRow(i, list)), !st.own.length && h('p', {}, 'No new chapters today.')),
      late.length > 0 && [h('h2.sect', {}, 'Catch-up'), h('p.onbg', { style: 'margin:0 0 8px' }, cfg('missed') === 'spread' && !st.over ? `${st.late.length} missed, shared over the ${st.p.days - st.T + 1} days left. You still finish on time.` : 'Missed from earlier days'), h('div.panel', {}, late.map(i => itemRow(i, list, 'From day ' + i.d)))],
      left.length ? h('button.btn.wide', { onclick: () => openReader(here ? sp.item : left[0], list) }, here ? `Continue ${sp.name}` : `Read ${ref(left[0])}`) : h('h2', { style: 'font-size:28px;text-align:center;color:var(--gold)' }, 'All done for today'),
      sp && !here && h('button.btn.q.wide', { style: 'margin-top:10px', onclick: () => openReader({ b: sp.b, c: sp.c }, null) }, `Continue ${sp.name}`),
      h('p.onbg', { style: 'text-align:center' }, left.length ? `About ${mins(left)} minutes left, day ${st.T} of ${st.p.days}` : st.T < st.p.days ? 'Next: ' + refs(assigned(st, st.T + 1)) : 'You have reached the last day.')];
  },
  days() {                         // one week, or one month, at a time, so a whole year never has to be scrolled
    const st = status(), p = st.p, weeks = Math.ceil(p.days / 7), home = Math.ceil(st.T / 7), short = { month: 'short', day: 'numeric' };
    const row = d => {
      const due = assigned(st, d), own = st.p.byDay[d].length, ex = due.slice(own), n = due.filter(done).length, all = due.length > 0 && n === due.length;
      return h('button.day' + (all ? '.did' : '') + (d === st.T ? '.now' : ''), { id: d === st.T ? 'now' : null, onclick: () => go('days', { day: d }) },
        h('span', {}, h('small', {}, (d === st.T ? 'Today, ' : '') + dayLabel(st, d)), refs(due.slice(0, own)) || 'Rest day', ex.length > 0 && h('em', {}, ' + ' + refs(ex))), all ? ic('check') : n > 0 ? h('b', {}, `${n} of ${due.length}`) : ic('next'));
    };
    const bar = (name, line, prev, next, away, back) => h('div.mon', {}, h('button.ck', { onclick: prev, disabled: !prev, 'aria-label': 'Earlier' }, ic('back')), h('div', {}, h('h2', {}, name), away ? h('button.link', { onclick: back }, 'Go to today') : h('small', {}, line)), h('button.ck', { onclick: next, disabled: !next, 'aria-label': 'Later' }, ic('next')));
    const top = [head('Days', `${p.name}, ${pct(p)}% read`, h('div.seg.onseg', {}, [['Week', false], ['Month', true]].map(([t, v]) => h('button', { 'aria-pressed': calView === v, onclick: () => { calView = v; paint(); } }, t))))];
    if (!calView) {
      week = Math.max(1, Math.min(weeks, week || home)); const a = week * 7 - 6, z = Math.min(p.days, week * 7), mv = n => () => { week += n; paint(true); };
      return [top, h('div.panel.days', {}, bar(`${fmt(dateOf(st, a), short)} – ${fmt(dateOf(st, z), short)}`, `Week ${week} of ${weeks}`, week > 1 && mv(-1), week < weeks && mv(1), week !== home, () => { week = null; paint(true); }), Array.from({ length: z - a + 1 }, (_, x) => row(a + x)))];
    }
    const nowM = st.now.slice(0, 7); month ||= nowM;
    const [y, m] = month.split('-').map(Number), lead = new Date(y, m - 1, 1).getDay(), len = new Date(y, m, 0).getDate();
    const mv = n => () => { const d = new Date(y, m - 1 + n, 1); month = d.getFullYear() + '-' + pad(d.getMonth() + 1); picked = null; paint(true); };
    const first = dateOf(st, 1).slice(0, 7), end = dateOf(st, p.days).slice(0, 7), sel = picked || (month === dateOf(st, st.T).slice(0, 7) ? st.T : null);
    return [top, h('div.panel.days', {}, bar(new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), 'Tap a day to see its reading', (month > first || month > nowM) && mv(-1), (month < end || month < nowM) && mv(1), month !== nowM, () => { month = picked = null; paint(true); }),
      h('div.cal', {}, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(x => h('span', {}, x)), Array.from({ length: lead }, () => h('div')), Array.from({ length: len }, (_, x) => {
        const iso = month + '-' + pad(x + 1), d = gap(dateOf(st, 1), iso) + 1, ok = d >= 1 && d <= p.days, l = ok ? assigned(st, d) : [], n = l.filter(done).length;
        return h('button' + (l.length && n === l.length ? '.did' : n ? '.part' : '') + (iso === st.now ? '.now' : '') + (ok ? '' : '.off') + (d === sel ? '.sel' : ''), { disabled: !ok, 'aria-pressed': d === sel, onclick: () => { picked = d; paint(true); }, 'aria-label': fmt(iso) + (ok ? ', day ' + d : '') }, String(x + 1)); })), sel && row(sel))];
  },
  day(d) {
    const st = status(), all = assigned(st, d), ex = all.slice(st.p.byDay[d].length), full = all.length > 0 && all.every(done);
    return [h('button.btn.q', { onclick: () => go('days'), style: 'margin-bottom:16px' }, 'Back to days'), head('Day ' + d, fmt(dateOf(st, d))),
      h('div.panel', {}, all.map(i => itemRow(i, all, ex.includes(i) ? 'Catch-up from day ' + i.d : null)), !all.length && h('p', {}, 'Nothing scheduled.')),
      all.length > 0 && h('button.btn.wide', { onclick: () => { all.forEach(i => { if (!!done(i) === full) tick(i, !full); }); paint(true); } }, full ? 'Mark day unread' : 'Mark whole day read')];
  },
  set(at) {                        // a short menu; each topic opens on its own page
    const st = status(), p = st.p;
    const pick = (k, label, opts, note) => h('div.set', {}, h('b', {}, label), h('div.seg', {}, opts.map(([v, t]) => h('button', { 'aria-pressed': String(cfg(k)) === String(v), onclick: () => { put('s:' + k, v); apply(); paint(true); } }, t))), note && h('p.note', { style: 'margin-top:-6px' }, note));
    const voices = window.speechSynthesis ? speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)) : [];
    const looks = [['leather', 'Leather', '#38200f', '#f3e4c4'], ['clean', 'Clean', '#dfe3ec', '#fff'], ['night', 'Night', '#0e1524', '#2b3a61'], ['sunrise', 'Sunrise', '#1b5363', '#f7c65a']];
    const hl = Object.keys(S).filter(k => k.startsWith('h:') && S[k][0]).length;
    const s = rem.st, looks1 = looks.find(x => x[0] === cfg('look')), reader = READERS.find(x => x[0] === cfg('reader'))[1], n = p.items.filter(done).length, o = lastSnap();
    const pages = {
      plan: ['Reading plan', p.name, () => h('div.panel', {}, h('div.set', {}, h('b', {}, 'Reading plan'), h('div.seg', {}, [{ id: 'mch', name: 'M’Cheyne' }, ...customs()].map(x => h('button', { 'aria-pressed': p.id === x.id, onclick: () => { put('s:plan', x.id); paint(true); } }, x.name))), h('div', { style: 'display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap' }, h('button.btn', { onclick: () => { draft = structuredClone({ ...STARTERS[0], id: null }); go('set', { builder: 1 }); } }, 'Build my own plan'), p.id !== 'mch' && h('button.btn.q', { onclick: () => { draft = editable(S['p:' + p.id][0], p.id); go('set', { builder: 1 }); } }, 'Edit this plan'))),
        h('div.set', {}, h('label', { for: 'start' }, 'Start date'), h('input', { id: 'start', type: 'date', value: st.start, onchange: e => { if (e.target.value) { put('s:start:' + p.id, e.target.value); paint(true); } } })),
        pick('missed', 'If I miss a day', [['spread', 'Spread it out'], ['owe', 'Show what I owe'], ['slide', 'Slide the plan']], { spread: 'Missed chapters are shared over the days left, so you still finish on time.', owe: 'Every missed chapter shows on Today until it is read.', slide: 'The plan waits for you and the finish date moves.' }[cfg('missed')]),
        h('p.note', {}, 'You finish ' + fmt(dateOf(st, p.days), { month: 'long', day: 'numeric', year: 'numeric' }) + '.'))],
      rem: remPanel().length > 0 && ['Daily reminder', s.on ? clock(s.time) : 'Off', () => remPanel().slice(1)],
      listen: ['Listening', reader, () => h('div.panel', {}, pick('reader', 'Who reads aloud', READERS), h('div.set', {}, h('label', { for: 'rate' }, 'Read-aloud speed'), h('input', { id: 'rate', type: 'range', min: .7, max: 1.5, step: .1, value: cfg('rate'), onchange: e => put('s:rate', +e.target.value) })),
        voices.length > 0 && h('div.set', {}, h('label', { for: 'vo' }, 'Phone voice, when used'), (() => { const s = h('select', { id: 'vo', onchange: e => put('s:voice', e.target.value) }, h('option', { value: '' }, 'Phone default'), voices.map(v => h('option', { value: v.voiceURI }, v.name))); s.value = cfg('voice'); return s; })()),
        pick('auto', 'After a chapter is read aloud', [['on', 'Tick it and keep going'], ['off', 'Stop']]))],
      read: ['Reading page', 'Text size, verses, swipes', () => h('div.panel', {}, readOpts(pick).slice(0, 3), pick('swipe', 'Swipes while reading', [['on', 'On'], ['off', 'Off']], 'Swipe right to go back. Swipe left to listen from the top of the screen.'),
        h('button.btn.q', { style: 'margin:12px 0 14px', onclick: () => swipeTips(true) }, 'Show me how'))],
      look: ['Look', looks1[1], () => h('div.panel', {}, h('div.set', {}, h('label', { for: 'nm' }, 'App name'), h('input', { id: 'nm', value: cfg('name'), maxlength: 24, onchange: e => { put('s:name', e.target.value.trim() || DEF.name); apply(); } })),
        h('div.set', {}, h('b', {}, 'Theme'), h('div.looks', {}, looks.map(([v, t, a, b]) => h('button', { 'aria-pressed': cfg('look') === v, onclick: () => { put('s:look', v); put('s:accent', ''); apply(); paint(true); } }, h('i', { style: `background:${a};--pp:${b}` }), t)))),
        h('div.set', {}, h('b', {}, 'Accent color'), h('div.sw', {}, ['', '#8a2b22', '#2c5c9a', '#2f6b4a', '#6a3f86', '#9a5410', '#333333'].map(c => h('button', { 'aria-label': c ? 'Accent ' + c : 'Theme color', 'aria-pressed': cfg('accent') === c, style: c ? 'background:' + c : 'background:conic-gradient(#8a2b22,#9a5410,#2f6b4a,#2c5c9a,#6a3f86,#8a2b22)', onclick: () => { put('s:accent', c); apply(); paint(true); } })))),
        pick('first', 'Open to', [['shelf', 'Shelf'], ['today', 'Today'], ['days', 'Week'], ['calendar', 'Month']]),
        pick('label', 'Day titles', [['both', 'Day and date'], ['day', 'Day only'], ['date', 'Date only']]))],
      hl: ['Highlights', hl ? String(hl) : 'None yet'],
      prog: ['Progress', `${n} of ${p.items.length} readings`, () => [h('div.panel', { style: 'padding-top:16px' }, h('p.note', { style: 'margin-top:0' }, `${p.items.filter(done).length} of ${p.items.length} readings done.`),
        sure('Mark read up to yesterday', 'Tap again to mark them all', () => { snap('Marked read up to yesterday'); p.items.forEach(i => { if (i.d < st.T && !done(i)) put(i.k, 'x'); }); }),
        sure('Mark all unread', 'Tap again to clear this plan', () => { snap('Marked all unread'); p.items.forEach(i => { if (done(i)) put(i.k, null); }); }),
        sure('Start over from today', 'Tap again to restart', () => { snap('Started over'); p.items.forEach(i => { if (done(i)) put(i.k, null); }); put('s:start:' + p.id, today()); })), o && h('div.panel', {}, undoBox(o))]],
      back: ['Backup', 'Save or move your copy', () => backupPanel().slice(1)] };
    if (at && pages[at]) return [h('button.btn.q', { onclick: () => go('set'), style: 'margin-bottom:16px' }, 'Back to settings'), head(pages[at][0]), pages[at][2]()];
    return [head('Settings', `Saved ${where}`), h('div.panel.menu', {}, Object.entries(pages).filter(x => x[1]).map(([k, [t, line]]) => h('button', { onclick: () => go('set', k === 'hl' ? { hl: 1 } : { sec: k }) }, h('b', {}, t), h('small', {}, line), ic('next'))))];
  },
  hl() {
    const l = Object.keys(S).filter(k => k.startsWith('h:') && S[k][0]).map(k => k.slice(2).split('.').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    const box = h('div.panel', {}, l.map(([b, c, v]) => { const sp = h('span.h' + S[`h:${b}.${c}.${v}`][0], {}, '…'); book(b).then(x => sp.textContent = plain(x.c[c - 1][v - 1])).catch(() => {}); return h('div.row', {}, h('button.go', { onclick: () => openReader({ b, c }, null, v) }, h('small', {}, `${nm(b)} ${c}:${v}`), sp)); }), !l.length && h('p', {}, 'Tap a verse while reading, then pick a color.'));
    return [h('button.btn.q', { onclick: () => go('set'), style: 'margin-bottom:16px' }, 'Back to settings'), head('Highlights', l.length + (l.length === 1 ? ' verse' : ' verses')), box];
  },
  builder() {
    const d = draft, re = () => paint(true), good = d.tracks.length && d.tracks.every(t => t.b.length) && d.days > 0;
    const items = good ? build(d, 'x') : [], avg = good ? Math.max(1, Math.round(items.reduce((a, i) => a + words(i), 0) / d.days / 220)) : 0;
    const old = d.id && S['p:' + d.id]?.[0], tracks = good ? named(d.tracks) : [], next = { name: d.name.trim() || 'My plan', days: d.days, tracks }, mv = good && old ? moves(old, d.tracks, next, d.id) : [], lost = mv.filter(x => !x[1]).length;
    const save = () => {
      const id = d.id || 'c' + Date.now().toString(36); next.name = d.name.trim() || 'My plan'; if (old) snap(`Edited “${old.name}”`);
      const was = mv.map(([a]) => S[a][0]); mv.forEach(([a, z]) => z !== a && put(a, null)); mv.forEach(([a, z], n) => z && z !== a && put(z, was[n]));
      put('p:' + id, next); if (!d.id) put('s:start:' + id, today()); put('s:plan', id); planCache = {}; draft = null; go('today'); toast(old ? 'Plan saved' : 'Plan started');
    };
    return [h('button.btn.q', { onclick: () => go('set', { sec: 'plan' }), style: 'margin-bottom:16px' }, 'Cancel'), head(d.id ? 'Edit plan' : 'Build a plan', 'Each part is read a little every day'),
      !d.id && h('div.panel', {}, h('div.set', {}, h('b', {}, 'Start from'), h('div.seg', {}, STARTERS.map(s => h('button', { 'aria-pressed': d.name === s.name, onclick: () => { draft = structuredClone({ ...s, id: null }); re(); } }, s.name))))),
      h('div.panel', {}, h('div.set', {}, h('label', { for: 'pn' }, 'Plan name'), h('input', { id: 'pn', value: d.name, maxlength: 30, oninput: e => d.name = e.target.value })), h('div.set', {}, h('label', { for: 'pd' }, 'Days to finish'), h('input', { id: 'pd', type: 'number', inputmode: 'numeric', min: 1, max: 1100, value: d.days, onchange: e => { d.days = Math.max(1, Math.min(1100, Math.round(+e.target.value) || 365)); re(); } }))),
      d.tracks.map((t, ti) => h('div.panel', { style: 'padding-top:14px' }, h('div', { style: 'display:flex;justify-content:space-between;align-items:center' }, h('h2', { style: 'font-size:24px' }, 'Part ' + (ti + 1)), d.tracks.length > 1 && h('button.btn.q', { onclick: () => { d.tracks.splice(ti, 1); re(); } }, 'Remove')),
        h('p.note', {}, t.b.length ? t.b.length + (t.b.length === 1 ? ' book: ' : ' books, starting with ') + NAMES[t.b[0]] : 'Pick at least one book'),
        h('div.bks', {}, Object.entries(SETS).map(([n, l]) => h('button', { 'aria-pressed': l.every(b => t.b.includes(b)), onclick: () => { const on = l.every(b => t.b.includes(b)); t.b = (on ? t.b.filter(b => !l.includes(b)) : [...new Set([...t.b, ...l])]).sort((a, b) => a - b); re(); } }, n))),
        h('details', { open: !!t.open, ontoggle: e => t.open = e.target.open }, h('summary', { style: 'padding:8px 0;cursor:pointer' }, 'Choose single books'), h('div.bks', {}, NAMES.map((n, b) => h('button', { 'aria-pressed': t.b.includes(b), onclick: () => { t.b = (t.b.includes(b) ? t.b.filter(x => x !== b) : [...t.b, b]).sort((a, c) => a - c); re(); } }, n)))),
        h('div.set', {}, h('b', {}, 'Times through'), h('div.seg', {}, [1, 2, 3, 4, 6, 12].map(x => h('button', { 'aria-pressed': t.x === x, onclick: () => { t.x = x; re(); } }, String(x))))))),
      d.tracks.length < 6 && h('button.btn.q.wide', { style: 'margin-bottom:16px', onclick: () => { d.tracks.push({ b: [], x: 1 }); re(); } }, 'Add another part'),
      h('div.panel', { style: 'padding:14px 16px' }, good ? [h('b', {}, `About ${avg} minutes a day`), h('br'), 'Day 1: ' + (refs(items.filter(i => i.d === 1)) || 'rest day')] : 'Every part needs at least one book.'),
      lost > 0 && h('p.onbg', { role: 'status' }, `${lost} finished ${lost === 1 ? 'reading is' : 'readings are'} no longer in this plan and will not count. You can undo this in Settings, under Progress.`),
      !good ? h('button.btn.wide', { onclick: () => toast('Every part needs at least one book') }, d.id ? 'Save plan' : 'Save and start today') : lost ? sure('Save plan', 'Tap again to save anyway', save) : h('button.btn.wide', { onclick: save }, d.id ? 'Save plan' : 'Save and start today'),
      d.id && h('div', { style: 'margin-top:10px' }, sure('Delete this plan', 'Tap again to delete it', () => { snap(`Deleted “${old.name}”`); put('p:' + d.id, null); put('s:plan', 'mch'); planCache = {}; draft = null; go('set', { sec: 'prog' }); toast('Plan deleted. You can undo this below'); }))];
  }
};
const readOpts = pick => [
  h('div.set', {}, h('label', { for: 'fs' }, 'Text size'), h('input', { id: 'fs', type: 'range', min: 16, max: 32, step: 1, value: cfg('size'), oninput: e => document.documentElement.style.setProperty('--fs', e.target.value + 'px'), onchange: e => put('s:size', +e.target.value) })),
  pick('face', 'Typeface', [['serif', 'Old-style'], ['sans', 'Plain']]),
  pick('layout', 'Verses', [['lines', 'One per line'], ['para', 'Paragraphs']]),
  pick('reader', 'Who reads aloud', READERS)];
function apply() {
  const r = document.documentElement; r.dataset.look = cfg('look');
  const a = cfg('accent'); if (a) { r.style.setProperty('--acc', a); r.style.setProperty('--acct', '#fff'); } else { r.style.removeProperty('--acc'); r.style.removeProperty('--acct'); }
  r.style.setProperty('--fs', cfg('size') + 'px'); r.style.setProperty('--read', cfg('face') === 'sans' ? 'system-ui,sans-serif' : "'EB Garamond',Georgia,serif");
  if (!window.claude) document.title = cfg('name');
  $('txt')?.classList.toggle('para', cfg('layout') === 'para');
}
function paint(soft) {
  try { draw(soft); } catch (e) {
    console.error(e); if (sub || tab !== 'set') { sub = null; tab = 'set'; draft = imp = null; planCache = {}; try { return draw(); } catch {} }
    $('strip').hidden = true; $('main').replaceChildren(h('h1', {}, 'Something went wrong'), h('div.panel', { style: 'padding:16px' }, h('p', {}, 'Your reading is still saved on this device.'), h('button.btn.wide', { onclick: () => location.reload() }, 'Open again'), h('button.btn.q.wide', { style: 'margin-top:10px', onclick: saveFile }, 'Save backup file'), lastSnap() && h('button.btn.q.wide', { style: 'margin-top:10px', onclick: () => { undoLast(); location.reload(); } }, 'Undo the last big change')));
  }
}
function draw(soft) {
  if (soft && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && /^(nm|pn|bk|rt)$/.test(document.activeElement.id)) return;
  const view = sub ? sub.book != null ? V.book(sub.book) : sub.day ? V.day(sub.day) : sub.sec ? V.set(sub.sec) : sub.hl ? V.hl() : sub.builder && draft ? V.builder() : V[tab]() : V[tab]();
  const at = document.activeElement, box = at?.closest?.('#main,#nav'), all = b => [...b.querySelectorAll('button,input,select,summary')], spot = box ? all(box).indexOf(at) : -1;
  $('main').replaceChildren(...view.flat(9).filter(Boolean));
  $('nav').replaceChildren(...TABS.map(([t, n]) => h('button', { 'aria-current': tab === t ? 'page' : null, onclick: () => { week = month = picked = null; go(t); } }, ic(t), n)));
  if (soft && spot >= 0 && !box.inert) all(box)[spot]?.focus({ preventScroll: true });    // a redraw must not lose a keyboard's place
  const st = status(), list = assigned(st), left = list.filter(i => !done(i)), sp = place(), here = sp && left.includes(sp.item), show = tab === 'shelf' && !sub;
  $('strip').hidden = !show; rem.later();
  if (show) $('strip').replaceChildren(h('button', { onclick: () => left.length ? openReader(here ? sp.item : left[0], list) : go('today') }, h('span', {}, h('small', {}, left.length ? `Today, ${left.length} of ${list.length} left` : 'Today'), left.length ? refs(left) : 'All done'), left.length ? h('i.btn' + (here ? '.two-up' : ''), {}, here ? ['Continue', h('small', {}, sp.name)] : 'Read') : ic('check')));
}

// ---------- reader ----------
const books = {};
const book = b => books[b] ||= fetch('kjv/' + b + '.json').then(r => { if (!r.ok) throw 0; return r.json(); }).catch(e => { delete books[b]; throw e; });
const plain = t => t.replace(/[¶{}\[\]]/g, '');
function rich(t) {                // {words of Christ} [words the translators added]
  const root = h('span'), st = [root];
  for (const p of t.replace('¶', '').split(/([{}\[\]])/)) {
    if (p === '{' || p === '[') { const e = h(p === '{' ? 'q' : 'i'); st[st.length - 1].append(e); st.push(e); }
    else if (p === '}' || p === ']') st.length > 1 && st.pop(); else if (p) st[st.length - 1].append(p);
  }
  return [...root.childNodes];
}
let R = null, sel = null, opts = false;
async function openReader(i, list, at) {
  keep(); say.stop(); rec.prime();
  if (!i.k) { const m = plan().items.filter(x => x.b === i.b && x.c === i.c); i = { ...i, item: m.find(x => !done(x)) || m[0] }; } else i = { ...i, item: i };
  R = { i, list, heard: new Set() }; sel = null; opts = false;
  const box = $('reader'); box.hidden = false; ['main', 'strip', 'nav'].forEach(x => $(x).inert = true);
  box.replaceChildren(h('div.rt', {}, h('button', { 'aria-label': 'Close', onclick: () => opts ? showOpts(false) : closeReader() }, ic('back')), h('h2', { id: 'rh', tabindex: -1 }, ref(i)),
    h('button.lab', { id: 'aa', 'aria-expanded': false, onclick: () => showOpts(!opts) }, ic('aa'), 'Options'), h('button.lab', { id: 'pl', disabled: true, onclick: () => say.toggle() }, ic('play'), 'Listen')),
    h('div', { id: 'txt', 'aria-busy': true }, 'Opening…'), h('div.rb', { id: 'rb' }), h('div', { id: 'shade', hidden: true, onclick: () => showOpts(false) }), h('div', { id: 'ro', role: 'dialog', 'aria-label': 'Reading options', hidden: true }));
  box.onscroll = () => { dock(); clearTimeout(keep.t); keep.t = setTimeout(keep, 500); };
  box.scrollTop = 0; apply(); bar(); $('rh').focus({ preventScroll: true });
  const me = R; let d;
  try { d = await book(i.b); } catch { if (me === R) $('txt').setAttribute('aria-busy', false), $('txt').replaceChildren(h('p', { role: 'alert' }, 'This chapter could not load. Check your connection.'), h('button.btn', { onclick: () => openReader(i.k ? i.item : { b: i.b, c: i.c }, list) }, 'Try again')); return; }
  if (me !== R) return;
  const ch = d.c[i.c - 1], s = i.s || 1, e = i.e || ch.length; R.ch = ch; R.s = s; R.e = e;
  $('txt').replaceChildren(h('h3', {}, ref(i)), s === 1 && d.t?.[i.c] ? h('p.pt', {}, d.t[i.c]) : '', ...ch.slice(s - 1, e).flatMap((t, x) => { const v = s + x; return [x && t[0] === '¶' ? h('span.br') : '', h('span.v', { id: 'v' + v, tabindex: x ? -1 : 0, onclick: () => { sel = sel === v ? null : v; mark(); bar(); } }, h('sup', {}, String(v)), rich(t))]; }));
  $('txt').setAttribute('aria-busy', false); $('pl').disabled = false; bar();      // nothing can be ticked or played before the words are here
  const sp = !at && place();        // pick up where this chapter was left
  if (sp && sp.b === i.b && sp.c === i.c && (sp.k || null) === (i.item?.k || null) && sp.v >= s && sp.v <= e) {
    sp.h.forEach(([a, z]) => say.hear(a, z));
    if (sp.v > s) { say.at = sp.v; box.scrollTop += $('v' + sp.v).getBoundingClientRect().top - pageTop() - 10; toast('Picked up at verse ' + sp.v); }
  }
  mark(); if (at) { $('v' + at)?.scrollIntoView({ block: 'center' }); }
  swipeTips();
  const nx = nextItem(); if (nx) book(nx.b).catch(() => {});
}
$('reader').addEventListener('keydown', e => {          // with a keyboard: Tab reaches one verse, arrows move, Enter picks it
  const v = e.target.closest?.('.v'); if (!v) return; const l = [...document.querySelectorAll('#txt .v')], to = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); v.click(); } else if (to) { const n = l[l.indexOf(v) + to]; if (n) { e.preventDefault(); v.tabIndex = -1; n.tabIndex = 0; n.focus(); } }
});
const nextItem = () => R?.list?.find(x => !done(x) && x.k !== R.i.item?.k);
const mark = () => document.querySelectorAll('#txt .v').forEach(e => { const v = +e.id.slice(1), c = get(`h:${R.i.b}.${R.i.c}.${v}`, 0); e.className = 'v' + (c ? ' h' + c : '') + (v === sel ? ' on' : '') + (v === say.v ? ' say' : ''); });
function keep() {                  // remember the place: the verse being read aloud, the one paused on, or the first whole one on the screen
  clearTimeout(keep.t); if (!R?.ch) return; const { b, c, item } = R.i, k = item?.k || null; if (item && done(item)) return;
  const seen = v => { const r = $('v' + v)?.getBoundingClientRect(); return r && r.bottom > pageTop() && r.top < innerHeight; };
  const v = say.on ? say.v : say.at && seen(say.at) ? say.at : topVerse(), o = { b, c, v, k, h: [] }, was = get('s:spot');
  for (const n of [...R.heard].sort((x, y) => x - y)) { const l = o.h[o.h.length - 1]; if (l && l[1] === n - 1) l[1] = n; else o.h.push([n, n]); }
  if (v <= R.s && !o.h.length) { if (was && was.b === b && was.c === c && was.k === k) put('s:spot', null); return; }   // back at the top is a fresh start
  if (JSON.stringify(was) !== JSON.stringify(o)) put('s:spot', o);
}
function closeReader() { keep(); say.stop(); R = null; $('reader').hidden = true; $('reader').replaceChildren(); ['main', 'strip', 'nav'].forEach(x => $(x).inert = false); paint(true); if (document.activeElement === document.body) { const e = $('main').querySelector('h1'); if (e) { e.tabIndex = -1; e.focus({ preventScroll: true }); } } }
function showOpts(on) {             // a sheet over the page, closed by Done, the dimmed page, Aa again or the back arrow
  opts = on; $('ro').hidden = $('shade').hidden = !on; $('aa').setAttribute('aria-expanded', on); if (on) { drawOpts(); $('ro').scrollTop = 0; } else $('aa').focus({ preventScroll: true });
}
function drawOpts() {
  const pick = (k, label, o) => h('div.set', {}, h('b', {}, label), h('div.seg', {}, o.map(([v, t]) => h('button', { 'aria-pressed': String(cfg(k)) === String(v), onclick: () => { put('s:' + k, v); apply(); if (k === 'reader' && say.on) say.start(say.v); drawOpts(); } }, t))));
  $('ro').replaceChildren(h('div.rohead', {}, h('h3', {}, 'Reading options'), h('button.btn', { onclick: () => showOpts(false) }, 'Done')), h('div.robody', {}, readOpts(pick)));
}
// While a chapter is read aloud the bottom bar slides away, leaving an arrow. It comes back for the last two verses,
// at the bottom of the page, when paused, and when there is something to choose. The arrow overrides all of that.
function dock() {
  const rb = $('rb'); if (!R || !rb) return;
  const end = $('v' + R.e)?.getBoundingClientRect(), last = !!end && end.bottom < innerHeight - 20, near = last || (say.on && say.v >= R.e - 1);
  if (near !== R.near) { R.near = near; if (near) R.hand = null; }
  const down = say.on && !sel && !$('ch') && (R.hand ? R.hand === 'down' : !near);
  let tab = $('tab');
  if (!say.on || sel || $('ch')) tab?.remove();
  else {
    if (!tab) rb.append(tab = h('button', { id: 'tab', onclick: () => { R.hand = rb.classList.contains('down') ? 'up' : 'down'; dock(); } }));
    if (tab.dataset.d !== String(down)) { tab.dataset.d = down; tab.replaceChildren(ic(down ? 'up' : 'down')); tab.setAttribute('aria-label', down ? 'Show the bottom bar' : 'Hide the bottom bar'); tab.setAttribute('aria-expanded', !down); }
  }
  rb.classList.toggle('down', down); if (rb.firstElementChild && rb.firstElementChild !== tab) rb.firstElementChild.inert = down;
}
function bar() { drawBar(); dock(); }
function drawBar() {
  const { i } = R, it = i.item, k = v => `h:${i.b}.${i.c}.${v}`;
  if (sel) return $('rb').replaceChildren(h('div', {}, [1, 2, 3, 4].map(c => h('button.dot.h' + c, { 'aria-label': ['Yellow', 'Green', 'Blue', 'Pink'][c - 1] + ' highlight', onclick: () => { put(k(sel), get(k(sel), 0) === c ? null : c); sel = null; mark(); bar(); } })),
    h('button.btn.q', { onclick: async () => { const t = `${plain(R.ch[sel - 1])} (${nm(i.b)} ${i.c}:${sel} KJV)`; try { await navigator.clipboard.writeText(t); toast('Verse copied'); } catch { toast('Copying is blocked here'); } sel = null; mark(); bar(); } }, 'Copy'), h('button.btn.q', { onclick: () => { const v = sel; sel = null; bar(); say.ask(v); } }, 'Listen')));
  const nx = nextItem(), on = it && done(it);
  const jump = (d, t, l) => say.via !== 'phone' && h('button.btn.q', { style: 'flex:none;width:96px;padding:0', 'aria-label': l, onclick: () => say.skip(d) }, t);
  const ns = say.on && h('div.jumps', {}, jump(-15, '− 15 sec', 'Back 15 seconds'), h('button.note', { style: 'flex:1;text-align:center;margin:0;min-height:44px;text-decoration:underline', onclick: () => help() }, 'No sound?'), jump(15, '+ 15 sec', 'Ahead 15 seconds'));
  const pc = i.c > 1 ? { b: i.b, c: i.c - 1 } : null, nc = i.c < WORDS[i.b].length ? { b: i.b, c: i.c + 1 } : null;
  $('rb').replaceChildren(h('div', {}, !R.list && pc && h('button.btn.q', { style: 'flex:none', 'aria-label': 'Previous chapter', onclick: () => openReader(pc) }, ic('back')),
    it ? h('button.btn' + (on ? '.q' : ''), { disabled: !R.ch, onclick: () => { if (on && nx) return openReader(nx, R.list); tick(it, !on); if (!on && nx) openReader(nx, R.list); else if (!on && R.list) { closeReader(); toast('All done. Well read!'); } else bar(); } }, on ? (nx ? 'Next: ' + ref(nx) : 'Read. Tap to undo') : nx ? 'Mark read, next ' + ref(nx) : 'Mark read') : h('span.note', { style: 'flex:1;text-align:center' }, 'Not in this plan'),
    !R.list && nc && h('button.btn.q', { style: 'flex:none', 'aria-label': 'Next chapter', onclick: () => openReader(nc) }, ic('next')),
    h('button.btn.q', { id: 'pl2', disabled: !R.ch, style: 'flex:none;width:62px;padding:0;color:var(--acc)', 'aria-label': say.on ? 'Pause' : 'Listen', onclick: () => say.toggle() }, ic(say.on ? 'pause' : 'play')), ns));   // the same as the button at the top, within thumb's reach
}

// ---------- swipes: right goes back, left reads from the first whole verse on the screen ----------
const swipe = { x: 0, y: 0, on: null };
const pageTop = () => document.querySelector('#reader .rt')?.getBoundingClientRect().bottom || 0;
function topVerse() {
  const t = pageTop() - 2, l = [...document.querySelectorAll('#txt .v')], e = l.find(x => x.getBoundingClientRect().top >= t) || l[l.length - 1];
  return e ? +e.id.slice(1) : R.s;
}
function swipeHint(dx) {
  let p = $('swp'); if (!dx) { p?.remove(); $('txt')?.style.removeProperty('transform'); return; }
  const ready = Math.abs(dx) > 70, back = dx > 0;
  if (!p) $('reader').append(p = h('div', { id: 'swp', 'aria-hidden': 'true' }));
  p.className = (back ? 'l' : 'r') + (ready ? ' go' : ''); const t = back ? 'Back' : 'Read from verse ' + swipe.v;
  if (p.dataset.t !== t) { p.dataset.t = t; p.replaceChildren(ic(back ? 'back' : 'play'), t); }
  $('txt').style.transform = `translateX(${Math.sign(dx) * Math.min(60, Math.abs(dx) * .45)}px)`;
}
$('reader').addEventListener('touchstart', e => { swipe.on = null; if (e.touches.length !== 1 || cfg('swipe') !== 'on' || opts || !R?.ch || $('tips') || !e.target.closest('#txt')) { swipe.x = null; return; } const t = e.touches[0]; swipe.x = t.clientX; swipe.y = t.clientY; }, { passive: true });
$('reader').addEventListener('touchmove', e => {
  if (swipe.x == null) return; const t = e.touches[0], dx = t.clientX - swipe.x, dy = t.clientY - swipe.y;
  if (e.touches.length > 1) { swipe.x = null; return swipeHint(0); }
  if (swipe.on == null && Math.hypot(dx, dy) > 12) { swipe.on = Math.abs(dx) > 1.6 * Math.abs(dy); if (swipe.on) swipe.v = topVerse(); else swipe.x = null; }   // up and down stays scrolling
  if (swipe.on) { if (e.cancelable) e.preventDefault(); swipe.dx = dx; swipeHint(dx || 1); }
}, { passive: false });
const swipeEnd = ok => { if (!swipe.on) return; const dx = swipe.dx, v = swipe.v; swipe.on = null; swipe.x = null; swipe.at = performance.now(); swipeHint(0); if (!ok || Math.abs(dx) < 70 || !R) return; if (dx > 0) closeReader(); else { sel = null; say.ask(v); } };
$('reader').addEventListener('touchend', () => swipeEnd(true)); $('reader').addEventListener('touchcancel', () => swipeEnd(false));
$('reader').addEventListener('click', e => { if (swipe.at && performance.now() - swipe.at < 350) { e.stopPropagation(); e.preventDefault(); } }, true);   // the end of a swipe is not a tap
// The example: shown once, the first time a chapter is opened, and again from Settings.
const TIPS = 'daily-bread-tips';
function swipeTips(force) {
  let seen = ''; try { seen = localStorage.getItem(TIPS); } catch {}
  if ($('tips') || (!force && (seen || cfg('swipe') !== 'on'))) return;
  const line = w => h('i', { style: `width:${w}%` }), page = (cls, label) => h('div.demo.' + cls, { 'aria-hidden': 'true' }, h('div.dp', {}, line(38), h('p.first', {}, h('b', {}, '20'), line(74), line(88)), h('p', {}, h('b', {}, '21'), line(80), line(52))), h('div.arrow', {}), h('div.finger', {}), h('div.tag', {}, ic(cls === 'goback' ? 'back' : 'play'), label));
  const close = () => { try { localStorage.setItem(TIPS, '1'); } catch {} box.remove(); };
  const box = h('div', { id: 'tips', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tipt', tabindex: -1 }, h('div.panel', {}, h('h2', { id: 'tipt' }, 'Two quick swipes'),
    page('goback', 'Back'), h('p', {}, h('b', {}, 'Swipe right'), ' to go back.'),
    page('listen', 'Verse 20'), h('p', {}, h('b', {}, 'Swipe left'), ' to listen. It starts at the first full verse at the top of your screen.'),
    h('button.btn.wide', { onclick: close }, 'Got it'), h('p.note', {}, 'You can turn swipes off in Settings.')));
  document.body.append(box); box.focus();
}

// ---------- read aloud, with the device's own voice ----------
// Phones differ a lot here, so this code: never clears the voice unless it is really talking (Safari can lose the
// next words), always names a voice, speaks in short pieces, tries again, and moves on even if a phone never says "done".
const READERS = [['hannah', 'Hannah'], ['samuel', 'Samuel'], ['elijah', 'Elijah'], ['phone', 'My phone’s voice']];
const AUDIO = 'https://raw.githubusercontent.com/csopeytonholden/daily-bread/audio/';
const HUSH = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
const rec = {                      // recorded chapters: fetched once, the last 60 are kept on the device for offline
  el: null, url: null, soon: {},
  async get(who, b, c) {
    const base = `${AUDIO}${who}/${b}/${c}`, box = window.caches ? await caches.open('db-audio').catch(() => null) : null;
    const one = async u => { const hit = box && await box.match(u); if (hit) return hit; const res = await fetch(u, window.AbortSignal?.timeout ? { signal: AbortSignal.timeout(45000) } : {}); if (!res.ok) throw res.status; if (box) await box.put(u, res.clone()).catch(() => {}); return res; };
    const [a, t] = await Promise.all([one(base + '.mp3'), one(base + '.json')]), out = { blob: new Blob([await a.arrayBuffer()], { type: 'audio/mpeg' }), t: await t.json() };   // phones need the type spelled out
    if (box) box.keys().then(k => k.slice(0, Math.max(0, k.length - 120)).forEach(x => box.delete(x))).catch(() => {});
    return out;
  },
  load(who, b, c) { const k = `${who}.${b}.${c}`; return this.soon[k] ||= this.get(who, b, c).finally(() => setTimeout(() => delete this.soon[k], 0)); },
  prime() {                        // iPhones only let a tap start sound, so borrow the tap that opened the chapter; "ambient" leaves other apps' music playing
    if (this.el || cfg('swipe') !== 'on' || !navigator.audioSession) return;
    try { navigator.audioSession.type = 'ambient'; this.el = new Audio(HUSH); this.el.play().catch(() => {}); } catch {}
  },
  ready() { try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} const a = this.el ||= new Audio(); a.onended = a.ontimeupdate = a.onerror = a.onpause = a.onseeking = a.onloadedmetadata = null; a.src = HUSH; a.play().catch(() => {}); return a; },  // unlocks sound inside the tap
  hush() { if (this.el) { this.el.onended = this.el.onseeking = this.el.ontimeupdate = this.el.onerror = this.el.onpause = null; this.el.pause(); } if (this.url) { URL.revokeObjectURL(this.url); this.url = null; } }
};
const say = {
  v: 0, id: 0, on: false, at: 0, tries: 0,
  icon() { const b = $('pl'); if (b) { b.replaceChildren(ic(this.on ? 'pause' : 'play'), this.on ? 'Pause' : 'Listen'); } },
  quiet() { clearInterval(this.watch); rec.hush(); const s = window.speechSynthesis; if (s && (s.speaking || s.pending)) { s.cancel(); this.cutAt = Date.now(); } return Date.now() - (this.cutAt || 0) < 250; },
  stop() { this.id++; const was = this.on; this.on = false; this.v = 0; this.at = 0; const cut = this.quiet(); this.icon(); if (was && R) bar(); return cut; },
  toggle() { if (this.on) { const v = this.v; this.stop(); this.at = v; if (R) mark(); } else this.ask(this.at || R?.s || 1); },
  skip(d) {                        // jump within the recording, never past this reading's own verses
    const c = this.clip; if (!this.on || !c) return; const a = c.a, end = Math.min(c.hi, a.duration || Infinity) - .5; a.currentTime = Math.max(c.lo, Math.min(end, a.currentTime + d));
  },
  hear(a, z) { for (let v = a; v <= z; v++) R?.heard.add(v); },                   // verses really played, so a reading is only ticked when all of it was
  ask(v) { if (!R?.ch) return; R.hand = R.near = null; if (S['s:reader']?.[0]) this.start(v); else chooser(v); },          // the first play asks who should read; after that it just plays
  voice() {
    const l = speechSynthesis.getVoices(), en = l.filter(x => /^en/i.test(x.lang)), us = en.filter(x => /^en[-_]US/i.test(x.lang));
    return l.find(x => x.voiceURI === cfg('voice')) || us.find(x => x.default) || us.find(x => x.localService) || us[0] || en.find(x => x.localService) || en[0] || null;
  },
  start(v) {
    if (!R?.ch) return;
    if (cfg('reader') !== 'phone') return this.recorded(v);
    this.phone(v);
  },
  async recorded(v) {
    this.stop(); const id = ++this.id, me = R, { b, c } = R.i, who = cfg('reader'); this.on = true; this.via = who; this.v = v; this.icon(); bar(); hideHelp(); mark();
    const a = rec.ready(); let d;
    try { d = await rec.load(who, b, c); } catch (e) { if (id !== this.id || me !== R) return; this.stop(); toast(e === 404 ? 'Not recorded yet. Using your phone’s voice' : 'No internet. Using your phone’s voice'); return this.phone(v); }
    if (id !== this.id || me !== R) return;
    const at = d.t.v, last = R.e < at.length ? at[R.e] : Infinity;
    this.clip = { a, lo: R.s > 1 ? at[R.s - 1] : 0, hi: last };
    rec.url = URL.createObjectURL(d.blob); a.src = rec.url; a.preservesPitch = true;
    let set = false, jump = false; a.onseeking = () => jump = true;       // also the slider on the lock screen: verses jumped over were not heard
    a.onloadedmetadata = () => { if (id !== this.id) return; set = true; a.playbackRate = cfg('rate'); if (v > 1) a.currentTime = Math.max(0, at[v - 1] - .15); };
    a.ontimeupdate = () => {
      if (id !== this.id || !set) return; if (a.currentTime >= last - .2 && !jump) { this.hear(this.v, R.e); return this.end(); }
      let n = at.findIndex(x => x > a.currentTime + .2); n = n < 0 ? at.length : Math.max(1, n); n = Math.max(R.s, Math.min(R.e, n));
      const over = jump; jump = false; if (n !== this.v) { if (!over) this.hear(this.v, n - 1); this.v = n; mark(); dock(); this.follow(n); keep(); }
    };
    a.onended = () => { if (id === this.id) { this.hear(this.v, R.e); this.end(); } };
    a.onerror = () => { if (id === this.id) { this.stop(); this.phone(v); } };
    a.onpause = () => { if (id === this.id && !a.ended) { const w = this.v; this.stop(); this.at = w; mark(); } };   // a call or headphones pulled out
    try { navigator.mediaSession.metadata = new MediaMetadata({ title: ref(R.i), artist: cfg('name'), artwork: [{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' }] }); navigator.mediaSession.setActionHandler('pause', () => this.on && this.toggle()); navigator.mediaSession.setActionHandler('play', () => !this.on && R && this.toggle()); navigator.mediaSession.setActionHandler('seekbackward', () => this.skip(-15)); navigator.mediaSession.setActionHandler('seekforward', () => this.skip(15)); } catch {}
    a.play().catch(() => { if (id === this.id) { this.stop(); this.at = v; mark(); toast('Tap Listen to start'); } });
    const nx = nextItem(); if (nx) rec.load(who, nx.b, nx.c).catch(() => {});      // have the next chapter waiting
  },
  follow(v) { const e = $('v' + v), b = e?.getBoundingClientRect(); if (b && (b.top < pageTop() || b.bottom > innerHeight - ($('rb')?.classList.contains('down') ? 80 : $('rb')?.offsetHeight + 20))) e.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); },
  phone(v) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return help();
    if (!R?.ch) return;
    const cut = this.stop(), id = ++this.id; this.on = true; this.via = 'phone'; this.tries = 0; this.icon(); bar(); hideHelp();
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    const go = () => this.line(v, id);
    if (cut) setTimeout(go, 250); else go();       // the first words must start straight from the tap on iPhones
  },
  line(v, id) {
    if (id !== this.id || !R) return;
    if (v > R.e) return this.end();
    this.v = v; mark(); dock(); this.follow(v); keep();
    const parts = plain(R.ch[v - 1]).match(/.{1,170}(?:[,.;:?!](?=\s)|\s|$)/g)?.map(x => x.trim()).filter(Boolean) || [];
    this.piece(parts, 0, v, id);
  },
  piece(parts, n, v, id) {
    if (id !== this.id || !R) return;
    if (n >= parts.length) { this.hear(v, v); return this.line(v + 1, id); }
    clearInterval(this.watch);
    const s = speechSynthesis, u = this.u = new SpeechSynthesisUtterance(parts[n]), vo = this.tries < 2 ? this.voice() : null;
    if (vo) { u.voice = vo; u.lang = vo.lang.replace('_', '-'); } else u.lang = 'en-US';
    u.rate = cfg('rate');
    let begun = false, over = false, idle = 0; const t0 = Date.now();
    const next = () => { if (over || id !== this.id) return; over = true; clearInterval(this.watch); this.piece(parts, n + 1, v, id); };
    const again = () => {
      if (over || id !== this.id) return; over = true; clearInterval(this.watch);
      if (++this.tries > 3) { this.stop(); this.at = v; mark(); return help(); }
      this.quiet(); setTimeout(() => this.piece(parts, n, v, id), 300);
    };
    u.onstart = () => { begun = true; this.tries = 0; }; u.onend = () => begun || Date.now() - t0 > 300 ? next() : again(); u.onerror = again;
    this.watch = setInterval(() => {
      if (s.speaking && !s.pending) { begun = true; idle = 0; return; }
      idle++;
      if (begun && !s.speaking && !s.pending && idle >= 5) next();   // finished, but the phone never said so
      else if (!begun && idle >= 40) again();                         // four seconds with nothing spoken
    }, 100);
    s.resume?.(); s.speak(u);
  },
  async end() {
    this.stop(); if (!R) return; mark();
    const it = R.i.item; if (cfg('auto') !== 'on' || !it || !R.list) return bar();
    let n = 0; for (let v = R.s; v <= R.e; v++) if (R.heard.has(v)) n++;
    if (n > R.e - R.s || done(it)) return this.next(); finished(n);
  },
  async next() {                   // tick this reading and keep going with the next
    const it = R.i.item; if (!done(it)) tick(it, true); const nx = nextItem();
    if (nx) { await openReader(nx, R.list); if (R?.ch) this.start(this.at || R.s); } else { closeReader(); toast('All done for today'); }
  }
};
function finished(n) {             // listened to only part of it: ask, never assume
  const it = R.i.item, nx = nextItem();
  $('rb').replaceChildren(h('div', { id: 'ch', role: 'group', 'aria-label': 'Finished?' }, h('h3', { style: 'flex:1 0 100%;font-size:25px' }, `Finished ${ref(it)}?`), h('p.note', { style: 'flex:1 0 100%;margin:0', role: 'status' }, `You listened to ${n} of ${R.e - R.s + 1} verses.`),
    h('button.btn.q', { onclick: bar }, 'Not yet'), h('button.btn', { onclick: () => say.next() }, nx ? 'Yes, play next' : 'Yes, mark it read')));
  dock();
}
function chooser(v) {
  if (!R) return;
  const about = { hannah: 'Very soft and slow', samuel: 'Easygoing and steady', elijah: 'Deeper', phone: 'Works with no internet' }, now = S['s:reader']?.[0];
  $('rb').replaceChildren(h('div', { id: 'ch', role: 'group', 'aria-label': 'Who should read?' }, h('h3', { style: 'flex:1 0 60%;font-size:25px' }, 'Who should read?'), h('button.btn.q', { style: 'flex:none', onclick: bar }, 'Close'),
    READERS.map(([k, n]) => h('button.btn' + (k === now ? '' : '.q'), { 'aria-pressed': k === now, style: 'flex:1 0 40%;flex-direction:column;min-height:62px;line-height:1.2', onclick: () => { put('s:reader', k); say.start(v); } }, n, h('small', { style: 'font-weight:400;font-size:14px' }, about[k]))),
    h('p.note', { style: 'flex:1 0 100%;margin:0;text-align:center' }, 'Your choice is saved for next time')));
  dock();
}
const hideHelp = () => $('hp')?.remove();
function help() {
  hideHelp(); if (!R) return;
  const ua = navigator.userAgent, apple = /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1), inside = /FBAN|FBAV|Instagram|Snapchat|TikTok|; wv\)/i.test(ua);
  const tips = [inside && `You are inside another app’s browser. Open the link in ${apple ? 'Safari' : 'Chrome'} instead.`,
    ...(apple ? ['Turn off Silent Mode, with the switch or Action button on the side or in Control Center.', 'Turn the volume up while it is reading.', 'Disconnect Bluetooth, in case the sound is going to a car or headphones.', 'Close the app fully, open it again and press play.']
      : ['Turn up the media volume while it is reading.', 'In the Play Store, install or update “Speech Recognition & Synthesis” from Google.', 'Open this app in Chrome.', 'Close the app fully, open it again and press play.'])].filter(Boolean);
  $('txt').before(h('div.opts', { id: 'hp' }, h('div.set', { style: 'padding-bottom:16px' }, h('h3', { style: 'font-size:26px' }, 'No sound?'), h('ol', { style: 'padding-left:22px' }, tips.map(t => h('li', { style: 'margin-bottom:6px' }, t))), h('div', { style: 'display:flex;gap:8px' }, window.speechSynthesis && h('button.btn', { onclick: () => say.start(say.at || R.s || 1) }, 'Try again'), h('button.btn.q', { onclick: hideHelp }, 'Close')))));
  $('reader').scrollTop = 0;
}

// ---------- daily reminder (the sender is in notifier/) ----------
const PUSH = 'https://daily-bread-notifier.playstatemates.workers.dev';   // the reminder service (code in notifier/); empty hides everything about reminders
const rem = {
  key: 'daily-bread-reminder', busy: '', note: '',
  get st() { try { return { time: '07:00', ...JSON.parse(localStorage.getItem(this.key) || '{}') }; } catch { return { time: '07:00' }; } },
  put(o) { try { localStorage.setItem(this.key, JSON.stringify({ ...this.st, ...o })); } catch {} },     // kept apart from progress, because each phone has its own
  get able() { return !!PUSH && !window.claude && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; },
  get home() { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; },
  async call(path, body) { const q = await fetch(PUSH + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); if (!q.ok) throw q.status; return q.json(); },
  async join(time) {
    const reg = await navigator.serviceWorker.ready, { key } = await this.call('/key'), raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    let sub = await reg.pushManager.getSubscription(); const old = sub?.options?.applicationServerKey;
    if (sub && old && String(new Uint8Array(old)) !== String(raw)) { await sub.unsubscribe(); sub = null; }
    sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
    const j = sub.toJSON(), tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    await this.call('/on', { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, time, tz });
    this.put({ sig: [j.endpoint, time, tz].join(), at: Date.now() });
  },
  async on(time) {
    this.note = ''; let p = 'denied'; try { p = await Notification.requestPermission(); } catch {}
    if (p !== 'granted') { this.note = 'Notifications are blocked. In your phone’s Settings, find Daily Bread under Notifications, allow them, then try again.'; return false; }
    clearTimeout(this.rt); this.put({ on: true, time }); if (await this.settle()) return true;
    if (this.st.on) { this.put({ on: false }); await this.settle(); this.note = 'Could not turn it on. Check your internet and try again.'; } return false;
  },
  // The newest choice always wins. What the person wants is written down first; one worker at a time then tells the
  // sender, and starts over if the choice changed while it was waiting.
  async leave() {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (!sub) return;
    const told = await this.call('/off', { endpoint: sub.endpoint }).then(() => true, () => false);
    if (!await sub.unsubscribe() && !told) throw 0;      // either one is enough to stop them
  },
  settle() {
    this.turn = (this.turn || 0) + 1;
    return this.run ||= (async () => {
      let n, ok; this.put({ pending: true });
      do { n = this.turn; const s = this.st; try { await (s.on ? this.join(s.time) : this.leave()); ok = true; } catch { ok = false; } } while (n !== this.turn);
      this.run = null; if (ok) this.put({ pending: false }); if (this.st.on) await this.outline(); return ok;
    })();
  },
  line() { const s = this.st; return this.busy || this.note || (s.on ? (s.pending ? `Not saved yet: ${clock(s.time)}. It will try again when you open the app with internet.` : `Saved. You will get the day’s reading at ${clock(s.time)}.`) : s.pending ? 'Off here, but not confirmed yet. It will try again when you open the app with internet.' : 'Reminders are off.'); },
  retime(t) {                      // phone time wheels report every step, so wait until the person settles on one
    const show = x => { const e = $('rn'); if (e) e.textContent = x; }; clearTimeout(this.rt); this.put({ pending: true }); show('Saving…');
    this.rt = setTimeout(() => { if (this.st.on) this.settle().then(() => show(this.line())); }, 900);
  },
  async off() { clearTimeout(this.rt); this.note = ''; this.put({ on: false }); await this.settle(); },
  async sync() {                   // on opening: keep the sender right after travel, a new phone address or a changed permission
    const s = this.st; if (!this.able || this.run || (!s.on && !s.pending)) return;
    if (!s.on) return this.settle();
    if (Notification.permission !== 'granted') { this.put({ on: false }); return this.settle(); }
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription(), sig = [sub?.endpoint, s.time, Intl.DateTimeFormat().resolvedOptions().timeZone].join();
    if (!sub || s.pending || sig !== s.sig || Date.now() - s.at > 3 * 864e5) await this.settle(); else await this.outline();
  },
  outline() {                      // leaves the coming readings on the phone, so the reminder can name them without telling the sender anything
    if (!this.able || !this.st.on || !window.caches) return;
    // Each coming morning is worked out as the app would show it then if nothing more were read. Reading more redraws it.
    // Past two months without opening the app, the reminder just says a reading is ready.
    const now = today(), days = {};
    for (let i = 0; i < 60; i++) {
      const iso = addDays(now, i), st = status(iso); if (st.before) continue;
      const l = assigned(st), all = refs(l), n = l.length - st.own.length;
      days[iso] = [st.T, (all.length > 140 && n ? `${refs(st.own)}, and ${n} to catch up` : all) || 'a rest day'];
    }
    const t = assigned(status()), o = { name: cfg('name'), days, done: t.length && t.every(done) ? now : '' };
    return caches.open('db-next').then(c => c.put('next.json', new Response(JSON.stringify(o)))).catch(() => {});
  },
  later() { clearTimeout(this.t); this.t = setTimeout(() => this.outline(), 800); }
};
const clock = t => { const [x, m] = t.split(':').map(Number); return new Date(2000, 0, 1, x, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };
async function setRem(on, time) { rem.busy = on ? 'Turning on…' : 'Turning off…'; paint(true); const ok = on ? await rem.on(time) : (await rem.off(), true); rem.busy = ''; paint(true); return ok; }
function remPanel() {
  const s = rem.st;
  if (!PUSH || window.claude) return [];
  if (!rem.able || (!rem.home && /iPhone|iPad|iPod/.test(navigator.userAgent))) return [h('h2.sect', {}, 'Daily reminder'), h('div.panel', {}, h('p.note', {}, 'To get reminders, add Daily Bread to your Home Screen and open it from the icon.'))];
  return [h('h2.sect', {}, 'Daily reminder'), h('div.panel', { id: 'rem' },
    h('div.set', {}, h('b', {}, 'Notify me every day'), h('div.seg', {}, [[true, 'On'], [false, 'Off']].map(([v, t]) => h('button', { 'aria-pressed': !!s.on === v, onclick: () => !rem.busy && !!rem.st.on !== v && setRem(v, rem.st.time) }, t))),
      h('p.note', { id: 'rn', style: 'margin-top:-6px', 'aria-live': 'polite' }, rem.line())),
    h('div.set', {}, h('label', { for: 'rt' }, 'Time'), h('input', { id: 'rt', type: 'time', value: s.time, onchange: e => { const t = e.target.value.slice(0, 5); if (!t) return; rem.put({ time: t }); if (rem.st.on) rem.retime(t); } })),
    s.on && h('div.set', {}, h('button.btn.q', { style: 'margin-bottom:14px', onclick: async () => { try { const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); await rem.call('/test', { endpoint: sub.endpoint }); toast('Sent. It should arrive in a few seconds'); } catch (e) { toast(e === 429 ? 'Wait ten seconds, then try again' : 'Could not send a test. Turn it off and on'); } } }, 'Send me a test')))];
}
function remAsk() {                // asks once, the first time the app is opened from its icon
  if (!rem.able || !rem.home || rem.st.asked || rem.st.on || R) return;
  const box = h('div', { id: 'ask', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'askt' }), close = () => { rem.put({ asked: true }); box.remove(); };
  const msg = h('p.note', { 'aria-live': 'polite' }, 'You can change this any time in Settings.'), time = h('input', { id: 'at', type: 'time', value: rem.st.time });
  const yes = h('button.btn.wide', { onclick: async () => { if (rem.busy) return; const t = time.value.slice(0, 5) || '07:00'; rem.put({ time: t }); rem.busy = yes.textContent = 'Turning on…'; const ok = await rem.on(t); rem.busy = ''; if (ok) { close(); toast('You will hear from Daily Bread at ' + clock(t)); } else { yes.textContent = 'Try again'; msg.textContent = rem.note; } paint(true); } }, 'Turn on');
  box.append(h('div.panel', {}, h('h2', { id: 'askt' }, 'Want a daily reminder?'), h('p', {}, 'Get a notification each day with that day’s reading.'), h('div.set', {}, h('label', { for: 'at' }, 'Time'), time), yes, h('button.btn.q.wide', { style: 'margin-top:10px', onclick: close }, 'No thanks'), msg));
  box.tabIndex = -1; document.body.append(box); box.focus();
}

// ---------- start ----------
apply();
const h0 = window.claude?.hot?.data; if (h0?.tab) { tab = h0.tab; draft = h0.draft || null; if (draft) sub = { builder: 1 }; }
window.claude?.hot?.snapshot?.(() => ({ tab, draft }));
paint();
connect().catch(() => {});
const toToday = () => { if (location.hash === '#today') history.replaceState(null, '', location.pathname); $('ask')?.remove(); if (R) closeReader(); go('today'); };
if (location.hash === '#today' && !window.claude) toToday();
navigator.serviceWorker?.addEventListener('message', e => e.data === 'today' && toToday());
remAsk(); setTimeout(() => rem.sync().then(() => tab === 'set' && (!sub || sub.sec === 'rem') && paint(true)).catch(() => {}), 1500);
try { speechSynthesis.getVoices(); speechSynthesis.addEventListener?.('voiceschanged', () => speechSynthesis.getVoices()); } catch {}
let seenDay = today();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (seenDay !== today()) { seenDay = today(); week = month = picked = null; if (!R) paint(); } } else { keep(); push(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('tips')) { e.preventDefault(); $('tips').querySelector('.btn').click(); } else if (e.key === 'Escape' && R) { e.preventDefault(); opts ? showOpts(false) : closeReader(); } });
// Updates: look for a new version on opening and on coming back to the app, then switch to it unless someone is reading.
if (!window.claude && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && document.querySelector('link[rel=manifest]')) {
  const sw = navigator.serviceWorker, had = !!sw.controller; let fresh = false;
  const swap = () => { if (fresh && !R && !draft && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) { fresh = false; location.reload(); } };
  sw.addEventListener('controllerchange', () => { if (had) { fresh = true; swap(); } });
  sw.register('sw.js', { updateViaCache: 'none' }).then(reg => document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { swap(); reg.update().catch(() => {}); } })).catch(() => {});
}
}
