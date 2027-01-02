import { DurableObject } from 'cloudflare:workers';

const MAX_PHONES = 5000, BATCH = 40;      // the free plan allows 50 outside requests per run
const PUSH_HOSTS = [/^web\.push\.apple\.com$/, /\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
const te = new TextEncoder();
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const join = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

// The next moment, after `after`, when clocks in `tz` read `time` (HH:MM), once a day.
// When clocks jump forward over that time, it is the first moment after the jump (2:30 becomes 3:00).
// When clocks fall back and the time comes twice, it is the first of the two.
export function nextAt(time, tz, after) {
  const [h, m] = time.split(':').map(Number), DAY = 864e5;
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  const wall = t => { const p = Object.fromEntries(f.formatToParts(t).map(x => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second); };
  const d = new Date(wall(after));
  for (let i = 0; i < 4; i++) {
    const want = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + i, h, m);
    const a = want - (wall(want - DAY) - (want - DAY)), b = want - (wall(want + DAY) - (want + DAY));   // using the clock of the day before, and of the day after
    let t = wall(a) === want ? a : wall(b) === want ? b : null;
    if (t === null) { let lo = Math.min(a, b) - 36e5, hi = Math.max(a, b) + 36e5; while (hi - lo > 1000) { const c = Math.floor((lo + hi) / 2000) * 1000; if (wall(c) >= want) hi = c; else lo = c; } t = hi; }
    if (t > after) return t;
  }
}

// Web Push encryption (RFC 8291, aes128gcm)
export async function encrypt(text, p256dh, auth) {
  const ua = un64(p256dh), secret = un64(auth), salt = crypto.getRandomValues(new Uint8Array(16));
  const me = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', me.publicKey));
  const them = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: them }, me.privateKey, 256);
  const hkdf = async (ikm, s, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  const ikm = await hkdf(shared, secret, join(te.encode('WebPush: info\0'), ua, pub), 32);
  const cek = await hkdf(ikm, salt, te.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(ikm, salt, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, join(te.encode(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, 65]), pub, body);
}

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS phones (endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, time TEXT NOT NULL, tz TEXT NOT NULL, next INTEGER NOT NULL, fails INTEGER NOT NULL DEFAULT 0, tested INTEGER NOT NULL DEFAULT 0)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS due ON phones (next)');
  }
  async keys() {
    let k = await this.ctx.storage.get('vapid');
    if (!k) {
      const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      k = { pub: b64(await crypto.subtle.exportKey('raw', p.publicKey)), jwk: await crypto.subtle.exportKey('jwk', p.privateKey) };
      await this.ctx.storage.put('vapid', k);
    }
    return k;
  }
  async key() { return (await this.keys()).pub; }
  async save(s) {
    const known = this.sql.exec('SELECT 1 FROM phones WHERE endpoint = ?', s.endpoint).toArray().length;
    if (!known && this.sql.exec('SELECT count(*) n FROM phones').one().n >= MAX_PHONES) return 'full';
    this.sql.exec('INSERT INTO phones (endpoint, p256dh, auth, time, tz, next) VALUES (?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh, auth=excluded.auth, time=excluded.time, tz=excluded.tz, next=excluded.next, fails=0', s.endpoint, s.p256dh, s.auth, s.time, s.tz, nextAt(s.time, s.tz, Date.now()));
    await this.wake(); return 'ok';
  }
  async drop(endpoint) { this.sql.exec('DELETE FROM phones WHERE endpoint = ?', endpoint); await this.wake(); return 'ok'; }
  async test(endpoint) {
    const p = this.sql.exec('SELECT * FROM phones WHERE endpoint = ?', endpoint).toArray()[0];
    if (!p) return 'unknown'; if (Date.now() - p.tested < 10000) return 'wait';
    this.sql.exec('UPDATE phones SET tested = ? WHERE endpoint = ?', Date.now(), endpoint);
    const r = await this.send(p, 'test'); return r < 300 ? 'ok' : 'failed ' + r;
  }
  async wake() { const n = this.sql.exec('SELECT min(next) n FROM phones').one().n; if (n) await this.ctx.storage.setAlarm(Math.max(n, Date.now() + 500)); else await this.ctx.storage.deleteAlarm(); }
  async send(p, kind) {
    const k = await this.keys(), key = await crypto.subtle.importKey('jwk', k.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const head = b64(te.encode('{"typ":"JWT","alg":"ES256"}')) + '.' + b64(te.encode(JSON.stringify({ aud: new URL(p.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: this.env.ORIGINS.split(',')[0] + '/daily-bread/' })));
    const sig = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(head)));
    try {
      const r = await fetch(p.endpoint, { method: 'POST', body: await encrypt(JSON.stringify({ kind }), p.p256dh, p.auth), headers: { Authorization: `vapid t=${head}.${sig}, k=${k.pub}`, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '21600', Urgency: 'high', Topic: 'daily-bread' } });
      if (r.status >= 300) console.log('push refused', r.status, new URL(p.endpoint).host, (await r.text()).slice(0, 200)); return r.status;
    } catch (e) { console.log('push failed', String(e)); return 599; }
  }
  async alarm() {
    const now = Date.now(), due = this.sql.exec('SELECT * FROM phones WHERE next <= ? ORDER BY next LIMIT ?', now, BATCH).toArray();
    for (const p of due) this.sql.exec('UPDATE phones SET next = ? WHERE endpoint = ?', nextAt(p.time, p.tz, now), p.endpoint);   // moved on first, so nobody is told twice
    await Promise.all(due.filter(p => now - p.next < 6 * 3600e3).map(async p => {
      const s = await this.send(p, 'daily');
      if (s === 404 || s === 410 || (s >= 300 && p.fails >= 13)) this.sql.exec('DELETE FROM phones WHERE endpoint = ?', p.endpoint);   // turned off, or two weeks of failures
      else this.sql.exec('UPDATE phones SET fails = ? WHERE endpoint = ?', s < 300 ? 0 : p.fails + 1, p.endpoint);
    }));
    await this.wake();
  }
}

const str = (x, n) => typeof x === 'string' && x.length > 0 && x.length <= n;
export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '', okOrigin = env.ORIGINS.split(',').includes(origin), path = new URL(req.url).pathname;
    const head = { 'Access-Control-Allow-Origin': okOrigin ? origin : 'null', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin', 'Cache-Control': 'no-store' };
    const say = (o, status = 200) => Response.json(o, { status, headers: head });
    if (req.method === 'OPTIONS') return new Response(null, { headers: head });
    if (path === '/' && req.method === 'GET') return say({ ok: true, service: 'Daily Bread reminders', version: 2 });
    if (!okOrigin) return say({ error: 'not allowed' }, 403);
    const hub = env.HUB.get(env.HUB.idFromName('main'));
    if (path === '/key' && req.method === 'GET') return say({ key: await hub.key() });
    if (req.method !== 'POST') return say({ error: 'not found' }, 404);
    let b; try { const t = await req.text(); if (t.length > 4000) throw 0; b = JSON.parse(t); } catch { return say({ error: 'bad request' }, 400); }
    let u; try { u = new URL(b.endpoint); } catch {}
    const extra = env.DEV_PUSH_HOST;
    if (!str(b?.endpoint, 2000) || !u || !((u.protocol === 'https:' && PUSH_HOSTS.some(h => h.test(u.hostname))) || (extra && u.host === extra))) return say({ error: 'bad address' }, 400);
    if (path === '/off') return say({ result: await hub.drop(b.endpoint) });
    if (path === '/test') { const r = await hub.test(b.endpoint); return say({ result: r }, r === 'ok' ? 200 : r === 'wait' ? 429 : 502); }
    if (path === '/on') {
      try { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time) || !str(b.tz, 64) || un64(b.p256dh).length !== 65 || un64(b.auth).length !== 16) throw 0; new Intl.DateTimeFormat('en-US', { timeZone: b.tz }); } catch { return say({ error: 'bad details' }, 400); }
      const r = await hub.save(b); return say({ result: r }, r === 'ok' ? 200 : 503);
    }
    return say({ error: 'not found' }, 404);
  }
};
