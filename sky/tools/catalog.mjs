import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { parse } from 'csv-parse/sync';
import { fields } from '../../src/dynamics.js';
const source = 'https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=csv';
const [file, time, destination = 'docs/sky/orbits.gz'] = process.argv.slice(2);
let csv, at;
if (file && file !== 'download') {
  csv = readFileSync(file, 'utf8');
  at = Date.parse(time);
} else {
  if (existsSync(destination)) {
    const previous = JSON.parse(gunzipSync(readFileSync(destination)));
    if (Date.now() - previous.at < 2.1 * 3600000) {
      console.log('Keeping the recent CelesTrak snapshot.');
      process.exit(0);
    }
  }
  const response = await fetch(source, { signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw Error('CelesTrak returned ' + response.status);
  csv = await response.text();
  at = Date.now();
}
const rows = parse(csv, { columns: true, bom: true, trim: true, skip_empty_lines: true }).map((x) =>
  fields.map((k, i) => (i === 1 || i === 2 ? x[k] : x[k]?.length ? Number(x[k]) : NaN))
);
const ids = new Set(rows.map((r) => r[0]));
if (
  !Number.isFinite(at) ||
  rows.length < 10000 ||
  ids.size !== rows.length ||
  !ids.has(25544) ||
  rows.some(
    (r) =>
      !Number.isSafeInteger(r[0]) ||
      !r[1] ||
      !Number.isFinite(Date.parse(r[2] + 'Z')) ||
      !r.slice(3).every(Number.isFinite) ||
      r[3] <= 0 ||
      r[4] < 0 ||
      r[4] >= 1
  ) ||
  rows.filter((r) => Math.abs(Date.parse(r[2] + 'Z') - at) < 3 * 86400000).length < rows.length * 0.7
)
  throw Error('Incomplete or outdated satellite catalog. Keeping the previous snapshot.');
writeFileSync(destination, gzipSync(JSON.stringify({ at, rows }), { level: 9 }));
console.log(rows.length, 'active satellites downloaded', new Date(at).toISOString());
