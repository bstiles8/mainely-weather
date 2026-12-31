// Sun and moon math for Mainely Weather. Formulas follow NOAA's solar calculator and Jean Meeus's
// "Astronomical Algorithms" (the standard textbook). All times are UTC milliseconds.

// Degrees-to-radians helpers, so the formulas below can be written in degrees like the textbook.
var _sunR = Math.PI / 180, _sunSin = function (d) { return Math.sin(d * _sunR); }, _sunCos = function (d) { return Math.cos(d * _sunR); };

// Where the sun sits at a given instant: its declination (how far north or south of the equator it is overhead, degrees)
// and the "equation of time" (minutes the real sun runs ahead of or behind clock-perfect noon). NOAA's equations.
function _sunPos(ms) {
  var t = (ms / 864e5 + 2440587.5 - 2451545) / 36525;                       // centuries since the year 2000
  var L = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;            // sun's average position along its yearly path
  var M = 357.52911 + t * (35999.05029 - 0.0001537 * t);                     // how far along Earth is in its oval orbit
  var e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);               // how oval Earth's orbit is
  var C = _sunSin(M) * (1.914602 - t * (0.004817 + 0.000014 * t)) + _sunSin(2 * M) * (0.019993 - 0.000101 * t) + _sunSin(3 * M) * 0.000289;
  var om = 125.04 - 1934.136 * t, lam = L + C - 0.00569 - 0.00478 * _sunSin(om); // true position, corrected for Earth's wobble
  var eps = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 + 0.00256 * _sunCos(om); // Earth's tilt
  var y = Math.pow(Math.tan(eps * _sunR / 2), 2);
  var eq = 4 / _sunR * (y * _sunSin(2 * L) - 2 * e * _sunSin(M) + 4 * e * y * _sunSin(M) * _sunCos(2 * L) - 0.5 * y * y * _sunSin(4 * L) - 1.25 * e * e * _sunSin(2 * M));
  return { dec: Math.asin(_sunSin(eps) * _sunSin(lam)) / _sunR, eq: eq };
}

// The moment (UTC ms) the sun crosses a given height above or below the horizon, morning (side -1) or evening (side +1),
// on the solar day whose noon is near `noon`. Worked out twice, the second time using the sun's position at that moment.
// Returns null if the sun never gets that high or never gets that low that day (summer or winter far north).
function _sunAt(lat, lon, noon, alt, side) {
  var ms = noon;
  for (var i = 0; i < 2; i++) {
    var p = _sunPos(ms), c = (_sunSin(alt) - _sunSin(lat) * _sunSin(p.dec)) / (_sunCos(lat) * _sunCos(p.dec));
    if (c < -1 || c > 1) return null;
    var day = Math.floor(noon / 864e5) * 864e5;                              // UTC midnight before this solar noon
    ms = day + (720 - 4 * lon - p.eq + side * 4 * Math.acos(c) / _sunR) * 6e4;
  }
  return ms;
}

// Dawn, sunrise, solar noon, sunset and dusk for the local solar day nearest the instant `dayMs`.
// "Dawn" and "dusk" are civil twilight: sun 6 degrees below the horizon, when it is light enough to see outdoors.
// Sunrise/sunset use -0.833 degrees, which allows for the sun's size and the air bending its light.
// Optional `tzMin` (minutes ahead of UTC, e.g. -new Date().getTimezoneOffset()) picks the local calendar day instead,
// so 00:30 on a summer night still means today in places where the clock runs well ahead of the sun.
function sunTimes(lat, lon, dayMs, tzMin) {
  var d = tzMin == null ? Math.round(dayMs / 864e5 + lon / 360 - 0.5) : Math.floor((dayMs + tzMin * 6e4) / 864e5); // which day
  var noon = (d + 0.5 - lon / 360) * 864e5; noon = d * 864e5 + (720 - 4 * lon - _sunPos(noon).eq) * 6e4;
  return { dawn: _sunAt(lat, lon, noon, -6, -1), rise: _sunAt(lat, lon, noon, -0.833, -1), noon: noon,
           set: _sunAt(lat, lon, noon, -0.833, 1), dusk: _sunAt(lat, lon, noon, -6, 1) };
}

// Moon phase at instant `ms`: `lit` is the share of the moon's face lit (0 to 1), `name` the everyday phase name.
// Uses the moon's and sun's positions with the main corrections for the moon's uneven orbit (Meeus chapter 48),
// so it stays accurate for decades instead of drifting like a simple 29.5-day counter.
function moonPhase(ms) {
  var t = (ms / 864e5 + 2440587.5 - 2451545) / 36525;
  var D = 297.8501921 + 445267.1114034 * t, M = 357.5291092 + 35999.0502909 * t, Mm = 134.9633964 + 477198.8675055 * t;
  var i = 180 - D - 6.289 * _sunSin(Mm) + 2.1 * _sunSin(M) - 1.274 * _sunSin(2 * D - Mm) - 0.658 * _sunSin(2 * D) - 0.214 * _sunSin(2 * Mm) - 0.11 * _sunSin(D);
  var age = ((180 - i) % 360 + 360) % 360;                                   // degrees the moon is ahead of the sun: 0 new, 180 full
  var names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
  var k = Math.floor(age / 90), off = age - k * 90;                          // the four main phases get 9 degrees (about 18 hours) either side
  var name = off < 9 ? names[2 * k] : off > 81 ? names[(2 * k + 2) % 8] : names[2 * k + 1];
  return { name: name, lit: Math.round((1 + _sunCos(i)) / 2 * 100) / 100 };
}
