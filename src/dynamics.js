// Import the JS routines alone. The package root also initializes its optional WASM runtime.
import { json2satrec } from '../node_modules/satellite.js/dist/io.js';
import { sgp4, gstime } from '../node_modules/satellite.js/dist/propagation.js';
import { sunPos } from '../node_modules/satellite.js/dist/sun.js';
export const R = 6378137,
  B = 6356752.314245,
  DAY = 86400000,
  DEG = Math.PI / 180,
  STEP = 180000;
export const jd = (t) => 2440587.5 + t / DAY;
export const angle = (t) => gstime(jd(t));
export const fields = [
  'NORAD_CAT_ID',
  'OBJECT_NAME',
  'EPOCH',
  'MEAN_MOTION',
  'ECCENTRICITY',
  'INCLINATION',
  'RA_OF_ASC_NODE',
  'ARG_OF_PERICENTER',
  'MEAN_ANOMALY',
  'BSTAR',
  'MEAN_MOTION_DOT',
  'MEAN_MOTION_DDOT',
];
export const record = (r) => json2satrec(Object.fromEntries(fields.map((k, i) => [k, r[i]])));
export const state = (sat, ms) => sgp4(sat, (jd(ms) - sat.jdsatepoch) * 1440);
export function fixed(p, theta) {
  const c = Math.cos(theta),
    s = Math.sin(theta);
  return [(c * p.x + s * p.y) * 1000, (c * p.y - s * p.x) * 1000, p.z * 1000];
}
export function sunlight(ms) {
  return norm(fixed(sunPos(jd(ms)).rsun, angle(ms)));
}
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a) => Math.sqrt(dot(a, a));
export const norm = (a) => mul(a, 1 / (len(a) || 1));
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const angles = (p) => [
  Math.atan2(p[1], p[0]) / DEG,
  Math.atan2(p[2], Math.hypot(p[0], p[1])) / DEG,
];
export const unit = (lo, la) => [
  Math.cos(lo * DEG) * Math.cos(la * DEG),
  Math.sin(lo * DEG) * Math.cos(la * DEG),
  Math.sin(la * DEG),
];
export const wrap = (x) => (((x % 360) + 540) % 360) - 180;
export function regime(r) {
  const radius = 398600.4418 ** (1 / 3) * (86400 / (2 * Math.PI * r[3])) ** (2 / 3);
  const ap = radius * (1 + r[4]) - 6378.137;
  if (ap < 2000) return 0;
  if (Math.abs(radius - 42164) < 300 && r[4] < 0.05) return 2;
  if (ap < 35786 && r[4] < 0.25) return 1;
  return 3;
}
export function family(r) {
  const n = r[1];
  if (r[12] > 2) return '';
  if (/STARLINK/i.test(n)) return 'Starlink';
  if (/ONEWEB/i.test(n)) return 'OneWeb';
  if (/(GPS B|NAVSTAR|^GPS )/i.test(n)) return 'GPS';
  if (/GALILEO/i.test(n)) return 'Galileo';
  if (/GLONASS/i.test(n)) return 'GLONASS';
  if (/BEIDOU|COMPASS-/i.test(n)) return 'BeiDou';
  if (/^(ISS |ISS$|CSS |TIANHE|TIANGONG|SZ-|SOYUZ MS|PROGRESS MS|DRAGON |CYGNUS )/i.test(n))
    return 'Space stations';
  if (/^(NOAA |GOES |METOP|METEOSAT|HIMAWARI|FENGYUN|METEOR-M|SUOMI NPP|JPSS|ELEKTRO-L)/i.test(n))
    return 'Weather';
  if (
    /^(LANDSAT|SENTINEL-|AQUA$|TERRA$|WORLDVIEW|PLEIADES|SPOT |RADARSAT|FLOCK |DOVE |SKYSAT|KOMPSAT|ICEYE|RESOURCESAT|SAOCOM|ALOS|GAOFEN|HAIYANG|JILIN)/i.test(
      n
    )
  )
    return 'Earth observation';
  if (/^(IRIDIUM)/i.test(n)) return 'Iridium';
  if (/^(AMAZON |KUIPER)/i.test(n)) return 'Amazon Leo';
  return '';
}
// Cubic Hermite interpolation in the inertial frame, then a single Earth rotation.
// Position units are km, velocities km/s, the output is meters.
export function interpolate(first, last, u, theta, out) {
  const h = u * u * (3 - 2 * u),
    a = (1 - h) * 1000,
    b = h * 1000,
    c = u * (1 - u) * (1 - u) * STEP,
    d = (u - 1) * u * u * STEP;
  const cos = Math.cos(theta),
    sin = Math.sin(theta);
  for (let i = 0, j = 0; i < first.length; i += 6, j += 3) {
    const x = a * first[i] + b * last[i] + c * first[i + 3] + d * last[i + 3];
    const y = a * first[i + 1] + b * last[i + 1] + c * first[i + 4] + d * last[i + 4];
    out[j] = x * cos + y * sin;
    out[j + 1] = y * cos - x * sin;
    out[j + 2] = a * first[i + 2] + b * last[i + 2] + c * first[i + 5] + d * last[i + 5];
  }
  return out;
}
export function sample(records, ms) {
  const v = new Float32Array(records.length * 6);
  const date = jd(ms);
  for (let i = 0, j = 0; i < records.length; i++, j += 6) {
    const sat = records[i],
      sv = sgp4(sat, (date - sat.jdsatepoch) * 1440);
    if (!sv || !Number.isFinite(sv.position.x + sv.position.y + sv.position.z)) {
      v[j] = NaN;
      continue;
    }
    const { position: p, velocity: w } = sv;
    v[j] = p.x;
    v[j + 1] = p.y;
    v[j + 2] = p.z;
    v[j + 3] = w.x;
    v[j + 4] = w.y;
    v[j + 5] = w.z;
  }
  return v;
}
// Intersection with a WGS84 ellipsoid. Returns first forward hit, or null past the limb.
export function intercept(p, d) {
  const a = (d[0] ** 2 + d[1] ** 2) / (R * R) + d[2] ** 2 / (B * B);
  const b = (d[0] * p[0] + d[1] * p[1]) / (R * R) + (d[2] * p[2]) / (B * B);
  const c = (p[0] ** 2 + p[1] ** 2) / (R * R) + p[2] ** 2 / (B * B) - 1;
  const det = b * b - a * c;
  if (det < 0 || b > 0) return null;
  return add(p, mul(d, (-b - Math.sqrt(det)) / a));
}
export function footprint(p, halfAngle, segments = 120) {
  const down = mul(norm(p), -1),
    right = norm(cross(down, Math.abs(down[2]) > 0.999 ? [1, 0, 0] : [0, 0, 1])),
    front = cross(down, right);
  let clipped = false;
  const edge = Array.from({ length: segments }, (_, i) => {
    const t = (Math.PI * 2 * i) / segments,
      side = add(mul(right, Math.cos(t)), mul(front, Math.sin(t)));
    const cast = (a) => intercept(p, add(mul(down, Math.cos(a)), mul(side, Math.sin(a))));
    let hi = halfAngle * DEG,
      lo = 0,
      q = cast(hi);
    if (q) return q;
    clipped = true;
    for (let j = 0; j < 20; j++) {
      const mid = (lo + hi) / 2;
      if (cast(mid)) lo = mid;
      else hi = mid;
    }
    return cast(lo);
  });
  return { edge, clipped };
}
