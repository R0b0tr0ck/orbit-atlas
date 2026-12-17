import { jd, angle, state, DEG, record, clamp, dot, cross, mul, add } from '../../src/dynamics.js';
import { ecfToLookAngles, eciToEcf } from '../../node_modules/satellite.js/dist/transforms.js';
import { shadowFraction } from '../../node_modules/satellite.js/dist/shadow.js';
import { sunPos } from '../../node_modules/satellite.js/dist/sun.js';
import rows from '../data/replay.json' with { type: 'json' };

export const start = Date.parse('2026-12-17T11:04:30Z');
export const nyc = { lat: 40.71, lon: -74.01, name: 'New York City' };
export const replay = rows.map(makeSatellite);
export function makeSatellite(row) {
  return { row, sat: record(row) };
}
export const bearing = (a) => ((a % 360) + 360) % 360;
export const direction = (a) =>
  [
    'N',
    'NNE',
    'NE',
    'ENE',
    'E',
    'ESE',
    'SE',
    'SSE',
    'S',
    'SSW',
    'SW',
    'WSW',
    'W',
    'WNW',
    'NW',
    'NNW',
  ][Math.round(bearing(a) / 22.5) % 16];
export const title = (s) => (s.id === 25544 ? 'International Space Station' : s.row[1]);
export const label = (s) => (s.id === 25544 ? 'ISS' : s.row[1].split(' (')[0]);
export const light = (s) => (s.lit > 0.999 ? 'Sunlit' : s.lit > 0.001 ? 'Partial sun' : 'In shadow');
export function frame({ lat, lon }, time) {
  return {
    time,
    site: { latitude: lat * DEG, longitude: lon * DEG, height: 0 },
    theta: angle(time),
    sun: sunPos(jd(time)).rsun,
  };
}
export function look({ row, sat }, f, onlyUp = false) {
  const v = state(sat, f.time);
  if (!v?.position) return;
  const a = ecfToLookAngles(f.site, eciToEcf(v.position, f.theta));
  if (!Number.isFinite(a.elevation) || (onlyUp && a.elevation < 0)) return;
  return {
    row,
    id: row[0],
    az: a.azimuth / DEG,
    el: a.elevation / DEG,
    km: a.rangeSat,
    lit: 1 - shadowFraction(f.sun, v.position),
  };
}
export function path(target, site, t) {
  const points = [];
  for (let i = -90; i <= 90; i += 3) points.push(look(target, frame(site, t + i * 1000)));
  return points;
}
// East, north, up. The optical axis of the outward-facing camera is -Z.
export function ray(az, el) {
  const a = az * DEG,
    b = el * DEG;
  return [Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b)];
}
export function view(az, el) {
  const forward = ray(az, el),
    right = ray(az + 90, 0);
  return { az: bearing(az), el, forward, right, up: cross(right, forward) };
}
export function sensorView(alpha, beta, gamma, screenAngle = 0, correction = 0) {
  const a = (alpha - correction) * DEG,
    b = beta * DEG,
    g = gamma * DEG,
    r = screenAngle * DEG;
  const ca = Math.cos(a),
    sa = Math.sin(a),
    cb = Math.cos(b),
    sb = Math.sin(b),
    cg = Math.cos(g),
    sg = Math.sin(g);
  const forward = [-ca * sg - sa * sb * cg, -sa * sg + ca * sb * cg, -cb * cg];
  const x = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg];
  const y = [-sa * cb, ca * cb, sb];
  const right = add(mul(x, Math.cos(r)), mul(y, -Math.sin(r)));
  return {
    forward,
    right,
    up: cross(right, forward),
    az: bearing(Math.atan2(forward[0], forward[1]) / DEG),
    el: Math.asin(clamp(forward[2], -1, 1)) / DEG,
  };
}
export function separation(q, aim) {
  return Math.acos(clamp(dot(ray(q.az, q.el), aim.forward), -1, 1)) / DEG;
}
export function project(az, el, aim, focal, w, h) {
  const p = ray(az, el),
    z = dot(p, aim.forward);
  return z <= 0.035
    ? null
    : [w / 2 + (focal * dot(p, aim.right)) / z, h / 2 - (focal * dot(p, aim.up)) / z];
}
