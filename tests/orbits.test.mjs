import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import {
  DAY,
  R,
  B,
  STEP,
  DEG,
  state,
  record,
  angle,
  fixed,
  sample,
  interpolate,
  regime,
  family,
  footprint,
  intercept,
  len,
  sub,
  dot,
  norm,
  unit,
  mul,
  angles,
  sunlight,
  wrap,
} from '../src/dynamics.js';

const input = JSON.parse(gunzipSync(readFileSync('inputs/orbits.json.gz')));
const { rows, metadata, asOf } = input;
const near = (a, b, tol) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b + ' ± ' + tol);
const vector = (v, ref, tol) => Object.values(v).forEach((n, i) => near(n, ref[i], tol));

test('Vallado verification case 5 reproduces position and velocity at epoch and 360 minutes', () => {
  // Vallado et al., AIAA 2006-6753, SGP4-VER.TLE and tcppver.out
  // https://celestrak.org/publications/AIAA/2006-6753/
  const r = [
    5,
    'VANGUARD 1',
    '2000-06-27T18:50:19.733568',
    10.82419157,
    0.1859667,
    34.2682,
    348.7242,
    331.7664,
    19.3264,
    0.28098e-4,
    0.00000023,
    0,
  ];
  const sat = record(r),
    epoch = Date.UTC(2000, 5, 27, 18, 50, 19) + 733.568;
  const start = state(sat, epoch),
    end = state(sat, epoch + 360 * 60000);
  vector(start.position, [7022.46529266, -1400.08296755, 0.03995155], 1e-6);
  vector(start.velocity, [1.893841015, 6.405893759, 4.53480725], 1e-8);
  vector(end.position, [-7154.03120202, -3783.17682504, -3536.19412294], 1e-6);
  vector(end.velocity, [4.741887409, -4.151817765, -2.093935425], 1e-8);
});
test('TEME to fixed frame rotates west and converts kilometers to meters', () => {
  vector(fixed({ x: 1, y: 0, z: 2 }, Math.PI / 2), [0, -1000, 2000], 1e-8);
  near(angle(Date.UTC(2000, 0, 1, 12)) / DEG, 280.46061837, 1e-6);
  near(wrap(179 - -179), -2, 1e-10);
});
test('subsolar point is in the southern hemisphere at December solstice', () => {
  const p = sunlight(Date.UTC(2026, 11, 21, 12));
  near(len(p), 1, 1e-9);
  const [lon, lat] = angles(p);
  near(lat, -23.44, 0.08);
  near(lon, 0, 1.5);
});
test('catalog has unique IDs, valid epochs and finite SGP4 solutions at snapshot time', () => {
  assert.ok(rows.length >= 27000);
  const idSet = new Set(rows.map((r) => r[0]));
  assert.equal(idSet.size, rows.length);
  assert.ok(
    rows.some((r) => r[0] > 99999),
    'six-digit catalog numbers must survive'
  );
  assert.ok(idSet.has(25544));
  assert.ok(metadata.length >= rows.length);
  for (const r of rows) {
    assert.ok(Number.isInteger(r[0]) && r[0] > 0 && r[1]);
    assert.ok(Number.isInteger(r[12]) && r[12] >= 0 && r[12] <= 5);
    assert.ok(Math.abs(Date.parse(r[2].replace(/Z?$/, 'Z')) - asOf) <= 30 * DAY);
    const sv = state(record(r), asOf);
    assert.ok(
      sv &&
        Object.values(sv.position).every(Number.isFinite) &&
        Object.values(sv.velocity).every(Number.isFinite),
      String(r[0])
    );
  }
});
test('payload and off-by-default layers reconcile with snapshot counts', () => {
  if (asOf !== Date.parse('2026-12-15T03:01:18Z')) return;
  assert.equal(metadata.length, 35727);
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5].map((i) => rows.filter((r) => r[12] === i).length),
    [16953, 1440, 1408, 10416, 2221, 7]
  );
  assert.deepEqual(
    [0, 1, 2, 3].map((i) => rows.filter((r) => regime(r) === i).length),
    [27935, 1047, 1138, 2325]
  );
  assert.equal(rows.filter((r) => family(r) === 'Starlink' && r[12] === 0).length, 11150);
  assert.equal(rows.filter((r) => family(r) === 'GPS' && r[12] === 0).length, 40);
  const ms = Date.parse('2026-12-14T18:19:00Z');
  const loc = angles(fixed(state(record(rows.find((r) => r[0] === 25544)), ms).position, angle(ms)));
  vector(loc, [-98.15554, 42.40634], 0.0001); // Geocentric, unlike the geodetic coordinates in the UI.
});
test('orbit bands use apogee and near-geosynchronous eccentricity', () => {
  for (const [n, e, k] of [
    [15.5, 0.001, 0],
    [2.005, 0.01, 1],
    [1.0027, 0.0003, 2],
    [2, 0.72, 3],
    [0.6, 0.02, 3],
  ])
    assert.equal(regime([0, '', '', n, e]), k);
});
test('worker interpolation stays close to direct propagation on the snapshot interval', (t) => {
  const sats = rows.map(record),
    t0 = Math.floor(asOf / STEP) * STEP,
    t1 = t0 + STEP,
    tMid = t0 + STEP / 2;
  const a = sample(sats, t0),
    b = sample(sats, t1),
    out = new Float32Array(sats.length * 3);
  interpolate(a, b, 0.5, angle(tMid), out);
  const errors = [];
  for (let i = 0; i < sats.length; i++) {
    const v = state(sats[i], tMid);
    if (!v || !Number.isFinite(a[6 * i] + b[6 * i])) continue;
    const actual = fixed(v.position, angle(tMid));
    const err = len(sub(actual, out.subarray(3 * i, 3 * i + 3)));
    assert.ok(Number.isFinite(err));
    errors.push(err);
  }
  errors.sort((x, y) => x - y);
  const p95 = errors[Math.floor(errors.length * 0.95)];
  t.diagnostic(
    errors.length +
      ' midpoint comparisons, 95th percentile ' +
      p95.toFixed(1) +
      ' m, maximum ' +
      errors.at(-1).toFixed(1) +
      ' m. These compare two calculations, not observations.'
  );
  assert.ok(errors.length > 0.995 * rows.length);
  assert.ok(p95 < 100);
});
test('nadir intersection and misses respect ellipsoid flattening', () => {
  vector(intercept([R + 400000, 0, 0], [-1, 0, 0]), [R, 0, 0], 1e-6);
  vector(intercept([0, 0, B + 400000], [0, 0, -1]), [0, 0, B], 1e-6);
  assert.equal(intercept([R + 400000, 0, 0], [0, 1, 0]), null);
  assert.equal(intercept([R + 400000, 0, 0], [1, 0, 0]), null);
});
test('sensor boundary lies on WGS84 for polar, LEO and GEO views', () => {
  for (const p of [
    [R + 420000, 0, 0],
    [0, 0, B + 420000],
    mul(unit(155, -39), R + 500000),
    [42164000, 0, 0],
  ]) {
    const narrow = footprint(p, 4),
      wide = footprint(p, 89);
    assert.ok(!narrow.clipped);
    assert.ok(wide.clipped);
    for (const f of [narrow, wide]) {
      assert.equal(f.edge.length, 120);
      for (const q of f.edge) {
        const [x, y, z] = q;
        near((x ** 2 + y ** 2) / R ** 2 + z ** 2 / B ** 2, 1, 1e-9);
        const ray = norm(sub(q, p));
        if (f.clipped) near(dot(ray, norm([x / R ** 2, y / R ** 2, z / B ** 2])), 0, 0.006);
        else near(dot(ray, mul(norm(p), -1)), Math.cos(4 * DEG), 1e-9);
      }
    }
  }
});
