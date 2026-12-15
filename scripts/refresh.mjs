import {
  readFileSync as read,
  writeFileSync as write,
  existsSync as exists,
  mkdirSync,
  renameSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { gzipSync, gunzipSync } from 'node:zlib';
import { unzipSync } from 'fflate';
import { parse } from 'csv-parse/sync';
import { fields, record, state, DAY, regime, family } from '../src/dynamics.js';
const local = process.argv.includes('--local');
const activeURL = 'https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=csv';
const satcatURL = 'https://celestrak.org/pub/satcat.csv';
const satcheckerURL = 'https://satchecker.cps.iau.org/tools/omms-at-epoch/?format=zip';
const base = 'inputs/',
  name = base + 'orbits.json.gz';
mkdirSync(base, { recursive: true });
let previous = exists(name) ? JSON.parse(gunzipSync(read(name))) : null;
const clock = Date.now();
if (!local && previous && clock - previous.asOf < 2.1 * 3600000) {
  console.log('Using the latest cached orbit file.');
  process.exit(0);
}
const fresh = local ? Date.parse(read(base + 'omm.headers', 'utf8').match(/date: (.+)/i)[1]) : clock;

function download(file, url, wait = 2.1 * 3600000) {
  const fn = base + file,
    stamp = fn + '.stamp';
  if (local) return read(fn);
  if (exists(fn) && exists(stamp) && clock - Number(read(stamp, 'utf8')) < wait) return read(fn);
  const data = execFileSync(
    'curl',
    ['--compressed', '--fail', '--silent', '--show-error', '--max-time', '120', url],
    { maxBuffer: 50000000 }
  );
  if (!data.length || data[0] === 60) throw Error('Unexpected response for ' + file);
  write(fn, data);
  write(stamp, String(clock));
  return data;
}
function csv(bytes) {
  return parse(bytes, { bom: true, columns: true, skip_empty_lines: true, trim: true });
}
const cat =
  !local && previous && previous.satcatAt + DAY > fresh
    ? null
    : csv(download('satcat.csv', satcatURL, DAY));
const active = csv(download('active.csv', activeURL)),
  check = csv(Object.values(unzipSync(download('omm.zip', satcheckerURL)))[0]);
if (active.length < 10000 || check.length < 10000 || (cat && cat.length < 40000))
  throw Error('Incomplete feed. Retaining previous build.');
let metadata = cat
  ? cat
      .filter((r) => !r.DECAY_DATE)
      .map((r) => [
        +r.NORAD_CAT_ID,
        r.OBJECT_TYPE,
        r.OPS_STATUS_CODE,
        r.OWNER,
        r.LAUNCH_DATE,
        r.OBJECT_NAME,
        r.OBJECT_ID,
      ])
  : previous.metadata;
const status = new Map(metadata.map((m) => [m[0], m]));
const newest = new Map();
function accept(r) {
  const id = r[0],
    epoch = Date.parse(r[2].replace(/Z?$/, 'Z'));
  if (
    !Number.isFinite(epoch) ||
    Math.abs(fresh - epoch) > 30 * DAY ||
    !(r[3] > 0) ||
    !(r[4] >= 0 && r[4] < 1) ||
    !r.slice(3, 12).every(Number.isFinite)
  )
    return;
  if (!newest.has(id) || r[2] > newest.get(id)[2]) newest.set(id, r);
}
function take(row, provider) {
  let r = fields.map((k, i) => (i === 1 || i === 2 ? row[k] : Number(row[k])));
  r[16] = provider;
  accept(r);
}
if (local && exists(base + 'catalog.json.gz')) {
  const archive = JSON.parse(gunzipSync(read(base + 'catalog.json.gz')));
  for (let obj of archive.objects) if (obj.provenance.orbitSource === 'spacetrack') take(obj.omm, 2);
}
if (previous) for (let r of previous.rows) accept(r);
for (let r of check) take(r, 1);
for (let r of active) take(r, 0);
const ids = new Set(active.map((x) => +x.NORAD_CAT_ID));
let rows = [],
  omitted = 0;
for (let [id, r] of newest) {
  let m = status.get(id);
  if (!m) {
    if (!ids.has(id)) continue;
    m = [id, 'PAY', '+', '', '', r[1], ''];
    metadata.push(m);
  }
  let [, type, op, owner, date, n, cospar] = m;
  r[1] = n || r[1];
  r[12] =
    type === 'DEB'
      ? 3
      : type === 'R/B'
        ? 4
        : type !== 'PAY'
          ? 5
          : ids.has(id) || ['+', 'P', 'B', 'S', 'X'].includes(op)
            ? 0
            : op === '-'
              ? 1
              : 2;
  r[13] = owner;
  r[14] = date;
  r[15] = cospar;
  r[17] = op;
  const p = state(record(r), fresh)?.position;
  if (!p || !Number.isFinite(p.x + p.y + p.z) || Math.hypot(p.x, p.y, p.z) < 6356.75) {
    omitted++;
    continue;
  }
  rows.push(r);
}
rows.sort((a, b) => a[0] - b[0]);
const catalog = {
  rows,
  metadata,
  asOf: fresh,
  satcatAt: cat ? fresh : previous.satcatAt,
  omitted,
  source: [activeURL, satcheckerURL, 'https://aboveus.space/en/api/'],
  satcatURL,
};
if (rows.length < 27000) throw Error('Coverage dropped. Retaining prior cache.');
write(name + '.part', gzipSync(JSON.stringify(catalog), { level: 9 }));
renameSync(name + '.part', name);
const count = (fn) =>
  rows.reduce((a, r) => {
    const key = fn(r);
    a[key] = (a[key] || 0) + 1;
    return a;
  }, {});
console.log(
  new Date(fresh),
  rows.length,
  'from',
  metadata.length,
  'invalid',
  omitted,
  count((r) => r[12]),
  count((r) => r[16]),
  count(regime),
  count(family)
);
