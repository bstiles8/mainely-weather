// Checks src/sun.js against US Naval Observatory (USNO) reference values. Run: node sun.test.mjs
// Sun references fetched 2026-12-30 from https://aa.usno.navy.mil/api/rstt/oneday?date=DATE&coords=LAT,LON&tz=TZ
//   (times are local clock time at the given tz offset, rounded to the minute by USNO).
// Moon phase dates fetched 2026-12-30 from https://aa.usno.navy.mil/api/moon/phases/year?year=2027 (times in UT).
// Moon illumination fetched 2026-12-30 from the same rstt/oneday API with coords=0,0&tz=0 ("fracillum" is at local noon, i.e. 12:00 UT).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
vm.runInThisContext(readFileSync(new URL('./src/sun.js', import.meta.url), 'utf8'));

let pass = 0, fail = 0, worstSun = 0, worstLit = 0;
const ok = (cond, msg) => { cond ? pass++ : fail++; console.log((cond ? 'PASS ' : 'FAIL ') + msg); };
// local "YYYY-MM-DD", "HH:MM", tz hours -> UTC ms
const at = (date, hm, tz) => Date.parse(date + 'T' + hm + ':00Z') - tz * 36e5;
const fmt = (ms, tz) => ms == null ? 'none' : new Date(ms + tz * 36e5).toISOString().slice(11, 16);

const SUN = [ // name, lat, lon, date, tz, dawn, rise, noon, set, dusk  (USNO)
  ['Bath ME', 43.9106, -69.8206, '2026-12-31', -5, '06:41', '07:14', '11:42', '16:11', '16:44'],
  ['Bath ME', 43.9106, -69.8206, '2027-03-20', -4, '06:14', '06:43', '12:47', '18:51', '19:20'],
  ['Bath ME', 43.9106, -69.8206, '2027-06-21', -4, '04:20', '04:57', '12:41', '20:25', '21:02'],
  ['Bath ME', 43.9106, -69.8206, '2027-09-23', -4, '05:59', '06:27', '12:32', '18:35', '19:04'],
  ['Bath ME (DST starts)', 43.9106, -69.8206, '2027-03-14', -4, '06:25', '06:54', '12:48', '18:44', '19:13'],
  ['Bath ME (DST ends)', 43.9106, -69.8206, '2027-11-07', -5, '05:53', '06:23', '11:23', '16:22', '16:53'],
  ['Fort Kent ME', 47.2587, -68.5895, '2027-06-21', -4, '03:58', '04:38', '12:36', '20:34', '21:14'],
  ['Miami FL', 25.76, -80.19, '2027-01-15', -5, '06:44', '07:09', '12:30', '17:52', '18:16'],
  ['Seattle WA', 47.61, -122.33, '2027-07-04', -7, '04:37', '05:18', '13:14', '21:10', '21:50'],
];
const KEYS = ['dawn', 'rise', 'noon', 'set', 'dusk'];
for (const [name, lat, lon, date, tz, ...ref] of SUN) {
  const s = sunTimes(lat, lon, at(date, '12:00', tz));
  KEYS.forEach((k, j) => {
    const err = s[k] == null ? Infinity : Math.abs(s[k] - at(date, ref[j], tz)) / 6e4; // minutes (USNO rounds, so up to 0.5 is rounding)
    worstSun = Math.max(worstSun, err);
    ok(err <= 2, `${name} ${date} ${k}: got ${fmt(s[k], tz)}, USNO ${ref[j]} (off ${err.toFixed(1)} min)`);
  });
}
// Same local day asked at 00:30, 12:00 and 23:30 must give the same sunrise.
// Without a time zone the function uses the solar day (solar noon +/- 12 h): fine in winter / east of a zone,
// but in summer at Bath 00:30 EDT is more than 12 h before solar noon (12:41), so the tz argument is needed there.
for (const [name, lat, lon, date, tz] of [SUN[0], SUN[7]]) {
  const r = ['00:30', '12:00', '23:30'].map(h => sunTimes(lat, lon, at(date, h, tz)).rise);
  ok(r[0] === r[1] && r[1] === r[2], `${name} ${date} (no tz): same sunrise at 00:30, 12:00, 23:30 local (${r.map(x => fmt(x, tz)).join(', ')})`);
}
for (const [name, lat, lon, date, tz, , ref] of [SUN[0], SUN[2], SUN[6], SUN[8]]) {
  const r = ['00:30', '12:00', '23:30'].map(h => sunTimes(lat, lon, at(date, h, tz), tz * 60).rise);
  ok(r[0] === r[1] && r[1] === r[2] && Math.abs(r[0] - at(date, ref, tz)) <= 12e4, `${name} ${date} (with tz): same sunrise at 00:30, 12:00, 23:30 local (${r.map(x => fmt(x, tz)).join(', ')}; USNO ${ref})`);
}
// Maine in winter at 10 PM: still that evening's day, not tomorrow's.
ok(Math.abs(sunTimes(43.9106, -69.8206, at('2026-12-31', '22:00', -5)).set - at('2026-12-31', '16:11', -5)) <= 12e4, 'Bath 2026-12-31 22:00 EST (no tz): sunset is that day 16:11');
// Far north: midsummer at 70 N has no sunset, midwinter no sunrise.
const n = sunTimes(70, 25, Date.parse('2027-06-21T12:00Z')), w = sunTimes(70, 25, Date.parse('2027-12-21T12:00Z'));
ok(n.rise === null && n.set === null && w.rise === null && w.set === null, '70 N: no sunrise/sunset at midsummer and midwinter (null)');

const PHASES = [ // USNO 2027 primary phases, UT
  ['2027-01-07T20:24', 'New moon', 0], ['2027-01-15T20:34', 'First quarter', 0.5], ['2027-01-22T12:17', 'Full moon', 1],
  ['2027-01-29T10:55', 'Last quarter', 0.5], ['2027-06-04T19:40', 'New moon', 0], ['2027-06-19T00:44', 'Full moon', 1],
  ['2027-07-10T18:39', 'First quarter', 0.5], ['2027-09-23T10:20', 'Last quarter', 0.5], ['2027-10-15T13:47', 'Full moon', 1],
  ['2027-12-27T20:12', 'New moon', 0],
];
for (const [t, name, lit] of PHASES) {
  const ms = Date.parse(t + 'Z'), m = moonPhase(ms), day = t.slice(0, 10);
  const noonM = moonPhase(Date.parse(day + 'T12:00Z'));
  const err = Math.abs(m.lit - lit); worstLit = Math.max(worstLit, err);
  ok(m.name === name && noonM.name === name && err <= 0.03, `${t} UT ${name}: got "${m.name}" lit ${m.lit} (noon UT that day: "${noonM.name}")`);
  // the event should not still be named 3 days before or after
  ok(moonPhase(ms - 3 * 864e5).name !== name && moonPhase(ms + 3 * 864e5).name !== name, `${day} ${name}: not named 3 days either side`);
}
// USNO day-by-day names around Jan 2027 events (noon UT): 01-06 Waning crescent, 01-07 & 01-08 New Moon,
// 01-21 Waxing gibbous, 01-23 Waning gibbous, 01-28 Waning gibbous, 01-30 Waning crescent.
for (const [day, name] of [['2027-01-06', 'Waning crescent'], ['2027-01-08', 'New moon'], ['2027-01-21', 'Waxing gibbous'],
  ['2027-01-23', 'Waning gibbous'], ['2027-01-28', 'Waning gibbous'], ['2027-01-30', 'Waning crescent']]) {
  const m = moonPhase(Date.parse(day + 'T12:00Z')); ok(m.name === name, `${day} noon UT: "${m.name}", USNO "${name}"`);
}
const ILLUM = [['2027-01-11', 0.12, 'Waxing crescent'], ['2027-05-24', 0.85, 'Waning gibbous'], ['2027-09-03', 0.11, 'Waxing crescent'],
  ['2027-04-10', 0.15, 'Waxing crescent'], ['2026-12-31', 0.41, 'Waning crescent']]; // last one: Bath query above, tz=-5 so noon EST
for (const [day, lit, name] of ILLUM) {
  const ms = Date.parse(day + 'T12:00Z') + (day === '2026-12-31' ? 5 * 36e5 : 0), m = moonPhase(ms);
  const err = Math.abs(m.lit - lit); worstLit = Math.max(worstLit, err);
  ok(err <= 0.03 && m.name === name, `${day} noon: lit ${m.lit} "${m.name}", USNO ${lit} "${name}" (off ${err.toFixed(2)}, USNO rounds to 1%)`);
}
console.log(`worst sun error ${worstSun.toFixed(1)} min, worst moon lit error ${worstLit.toFixed(2)}`);
console.log(`${pass} pass, ${fail} not`);
process.exit(fail ? 1 : 0);
