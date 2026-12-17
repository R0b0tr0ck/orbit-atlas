import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { dot, len } from '../src/dynamics.js';
import {
  start,
  nyc,
  replay,
  frame,
  look,
  project,
  view,
  sensorView,
  separation,
  path,
  makeSatellite,
} from '../sky/src/sky.js';
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, a + ' ≠ ' + b);

test('New York replay matches the ISS pass and eclipse exit', () => {
  const ISS = (sec) => look(replay[0], frame(nyc, start + sec * 1000));
  const s = ISS(90);
  assert.equal(s.id, 25544);
  near(s.az, 341.17, 0.01);
  near(s.el, 20.61, 0.01);
  near(s.km, 1007.3, 0.1);
  assert.equal(ISS(0).lit, 0);
  assert.ok(ISS(40).lit > 0 && ISS(40).lit < 1);
  assert.equal(ISS(45).lit, 1);
  assert.deepEqual(path(replay[0], nyc, start + 90000)[30], s);
  for (const sat of replay)
    for (const sec of [0, 90, 180]) assert.ok(look(sat, frame(nyc, start + sec * 1000), true));
});
test('Rear camera orientation, roll, heading correction and portrait/landscape', () => {
  const north = sensorView(0, 90, 0);
  near(north.az, 0);
  near(north.el, 0);
  near(sensorView(270, 90, 0).az, 90);
  near(sensorView(0, 90, 0, 0, -12).az, 348);
  near(sensorView(0, 115, 0).el, 25);
  for (const angle of [0, 90, 180, 270]) {
    const { right, up, forward } = sensorView(22, 119, -8, angle);
    for (const axis of [right, up, forward]) near(len(axis), 1);
    near(dot(right, up), 0);
    near(dot(right, forward), 0);
    near(dot(up, forward), 0);
  }
  const rotated = sensorView(0, 90, 0, 90);
  near(rotated.up[0], 1);
  near(rotated.right[2], -1);
});
test('Perspective crosses north continuously and hides objects behind the user', () => {
  const aim = view(359, 0);
  near(separation({ az: 1, el: 0 }, aim), 2);
  near(project(359, 0, aim, 500, 400, 600)[0], 200);
  assert.ok(project(1, 0, aim, 500, 400, 600)[0] > 200);
  assert.ok(project(359, 10, aim, 500, 400, 600)[1] < 300);
  assert.equal(project(179, 0, aim, 500, 400, 600), null);
});
test('Catalog has unique, usable public records and horizon filtering works', () => {
  const { at, rows } = JSON.parse(gunzipSync(readFileSync('docs/sky/orbits.gz')));
  assert.equal(rows.length, new Set(rows.map((r) => r[0])).size);
  assert.ok(rows.length > 10000 && rows.some((r) => r[0] === 25544));
  const f = frame(nyc, at);
  const above = rows.map((row) => look(makeSatellite(row), f, true)).filter(Boolean);
  assert.ok(above.length > 100 && above.length < rows.length / 2);
  assert.ok(above.every((s) => s.km > 0 && s.el >= 0 && s.el <= 90 && s.lit >= 0 && s.lit <= 1));
});
test('The app and its offline cache stay under the Sky View directory', () => {
  const dir = 'docs/sky/',
    manifest = JSON.parse(readFileSync(dir + 'manifest.webmanifest'));
  assert.equal(manifest.scope, './');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.display, 'standalone');
  for (const { src, sizes } of manifest.icons) {
    const png = readFileSync(dir + src);
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), sizes);
  }
  const sw = readFileSync(dir + 'sw.js', 'utf8');
  const files = JSON.parse(sw.match(/FILES=(\[.*?\])/)[1]);
  for (const file of files) {
    assert.match(file, /^[a-z0-9-]+\.[a-z0-9]+$/);
    assert.ok(readFileSync(dir + file).length > 0);
  }
  for (const file of ['app.js', 'worker.js', 'index.html', 'orbits.gz'])
    assert.ok(files.includes(file));
});
