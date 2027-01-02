// node tests/notifier.test.mjs : when the daily reminder goes out, around clock changes
import fs from 'node:fs'; import assert from 'node:assert/strict';
const s = fs.readFileSync(new URL('../notifier/src/index.js', import.meta.url), 'utf8'), { nextAt } = await import('data:text/javascript,' + encodeURIComponent(s.slice(s.indexOf('export function nextAt'), s.indexOf('// Web Push encryption'))));
const at = (time, tz, from) => new Date(nextAt(time, tz, Date.parse(from))).toISOString(), C = 'America/Chicago';
assert.equal(at('07:00', C, '2027-01-02T12:00:00Z'), '2027-01-02T13:00:00.000Z');
assert.equal(at('07:00', C, '2027-01-02T13:00:00Z'), '2027-01-03T13:00:00.000Z');
assert.equal(at('02:30', C, '2027-03-14T00:00:00-06:00'), '2027-03-14T08:00:00.000Z');       // 3:00 AM daylight time
assert.equal(at('02:00', C, '2027-03-14T00:00:00-06:00'), '2027-03-14T08:00:00.000Z');
assert.equal(at('02:30', C, '2027-03-14T08:00:00Z'), '2027-03-15T07:30:00.000Z');            // and only once that day
assert.equal(at('07:00', C, '2027-03-13T14:00:00Z'), '2027-03-14T12:00:00.000Z');
assert.equal(at('01:30', C, '2027-11-07T00:00:00-05:00'), '2027-11-07T06:30:00.000Z');       // the first 1:30
assert.equal(at('01:30', C, '2027-11-07T06:30:00Z'), '2027-11-08T07:30:00.000Z');            // never the second
assert.equal(at('02:15', 'Australia/Lord_Howe', '2027-10-02T12:00:00Z'), '2027-10-02T15:30:00.000Z');   // a half-hour change
for (const tz of [C, 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Australia/Sydney', 'America/St_Johns', 'Pacific/Auckland', 'America/Havana']) for (const time of ['00:00', '00:30', '01:30', '02:30', '03:00', '07:00', '23:59']) {
  let t = Date.parse('2026-12-31T12:00:00Z'), day = ''; const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz });
  for (let i = 0; i < 400; i++) { const n = nextAt(time, tz, t), d = f.format(n); assert.ok(n > t && n - t < 26 * 36e5, `${tz} ${time} ${d}`); assert.notEqual(d, day, `twice in a day: ${tz} ${time} ${d}`); day = d; t = n; }
}
console.log('notifier: all good');
