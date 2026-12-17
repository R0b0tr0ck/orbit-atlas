import { DEG, wrap, clamp } from '../../src/dynamics.js';
import { project, direction, bearing, label } from './sky.js';

let seed = 883733;
function rand() {
  return (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
const stars = Array.from({ length: 4050 }, () => [
  rand() * 360,
  Math.asin(rand()) / DEG,
  0.34 + rand() ** 6 * 1.05,
  0.27 + rand() * 0.65,
]);
const towers = Array.from({ length: 320 }, (_, i) => [
  i * 1.125,
  0.7 + rand() ** 2 * 3.9,
  0.9 + rand() * 1.5,
  rand(),
  Array.from({ length: 125 }, rand),
]);
const aqua = '#73ffec',
  gold = '#ffd381',
  ink = '#e9f5ff',
  base = '#081426';
function dot(c, x, y, r, color) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}
function rule(c, x, y, u, v, color, width = 1) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(u, v);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
function wash(c, w, h, y0, y1, stops) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  for (const [p, color] of stops) g.addColorStop(p, color);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}
function city(c, w, h, y, aim, f) {
  const unit = f * DEG,
    cos = Math.max(0.4, Math.cos(aim.el * DEG));
  if (y > h + 10 * unit) return;
  for (let layer = 0; layer < 3; layer++) {
    for (const [a, height, width, z, lights] of towers) {
      const angle = wrap(a - aim.az + layer * 2.9);
      if (Math.abs(angle) > 78) continue;
      const x = w / 2 + (f * Math.tan(angle * DEG)) / cos;
      const b = (width * unit * (layer === 2 ? 0.95 : 1.35)) / Math.cos(angle * DEG) ** 2;
      if (x + b < 0 || x - b > w) continue;
      const spire = height > 4 && z > 0.42;
      const top =
        y -
        unit *
          (layer === 0
            ? 2.7 + height * 0.65
            : layer === 1
              ? 1.3 + height
              : height * (spire ? 1.62 : 1));
      const left = x - b / 2;
      c.fillStyle = ['#5b4762aa', '#302e48', '#111f36'][layer];
      c.fillRect(left, top, b + 1, y - top + 1);
      if (layer === 0) continue;
      if (spire) {
        for (let i = 1; i <= 3; i++)
          c.fillRect(left + b * i * 0.12, top - i * unit * 0.38, b * (1 - i * 0.24), unit * 0.52);
        rule(c, x, top - unit, x, top - 2.5 * unit, '#132136', 1.5);
        dot(c, x, top - 2.5 * unit, 1, '#ff8e67');
      } else if (z > 0.42) c.fillRect(left + b * 0.25, top - unit * 0.24, b * 0.37, unit * 0.3);
      const spacing = Math.max(2.7, unit * 0.37);
      for (let i = 0; (i + 1) * spacing < b; i++)
        for (let j = 0; (j + 1) * spacing < y - top; j++) {
          const l = lights[(i * 21 + j) % 125];
          if (l < 0.68) continue;
          c.fillStyle = layer === 1 ? '#ffbe7144' : l > 0.84 ? '#ffd493b0' : '#bcd8ff5c';
          c.fillRect(
            left + (i + 0.5) * spacing,
            top + (j + 0.7) * spacing,
            spacing * 0.46,
            spacing * 0.46
          );
        }
    }
  }
  c.fillStyle = '#111f36';
  c.fillRect(0, y - 1, w, Math.max(0, h - y + 1));
  if (y < h)
    wash(c, w, h, y, h, [
      [0, '#06112200'],
      [1, '#061120'],
    ]);
}
function scene(c, w, h, aim, f, demo) {
  const p = aim.el * DEG,
    horizon = h / 2 + f * Math.tan(clamp(p, -1.52, 1.52));
  const end = clamp(horizon, h * 0.23, h * 2.8);
  if (demo)
    wash(c, w, h, 0, end, [
      [0, '#060f21'],
      [0.27, '#10274a'],
      [0.55, '#25477e'],
      [0.74, '#74629b'],
      [0.86, '#da8291'],
      [0.96, '#ffc284'],
      [1, '#ffe3af'],
    ]);
  else
    wash(c, w, h, 0, h, [
      [0, '#061024'],
      [0.67, '#123456'],
      [1, '#20577a'],
    ]);
  for (const [a, e, r, o] of stars) {
    const pt = project(a, e, aim, f, w, h);
    if (!pt || pt[0] < 0 || pt[0] > w || pt[1] < 0 || pt[1] > h) continue;
    c.globalAlpha = o * clamp(e / 13, 0, 1);
    dot(c, ...pt, r, ink);
  }
  c.globalAlpha = 1;
  if (demo) city(c, w, h, horizon, aim, f);
  else {
    // Rotate the artificial horizon with the device, including landscape use.
    c.save();
    c.translate(w / 2, h / 2);
    c.rotate(Math.atan2(aim.right[2], aim.up[2]));
    const d = f * Math.tan(clamp(p, -1.56, 1.56)),
      size = w + h;
    c.fillStyle = '#091827';
    c.fillRect(-size, d, size * 2, Math.max(0, size - d));
    rule(c, -size, d, size, d, '#94e8ff77');
    c.restore();
  }
}
function compass(c, w, h, aim, f) {
  wash(c, w, h, 0, 88, [
    [0, '#06101ff2'],
    [0.52, '#06101fa6'],
    [1, '#06101f00'],
  ]);
  for (let a = Math.ceil((aim.az - 95) / 5) * 5; a < aim.az + 95; a += 5) {
    const x = w / 2 + (a - aim.az) * Math.max(w / 85, 5.1);
    if (x < 0 || x > w) continue;
    const major = a % 15 === 0,
      card = a % 45 === 0;
    rule(c, x, 12, x, major ? 24 : 18, major ? '#d4e9ffaf' : '#d4e9ff66');
    if (major && x > 12 && x < w - 12) {
      c.fillStyle = card ? aqua : '#d5e3f6';
      c.font = (card ? 'bold 12' : '11') + 'px Mono, monospace';
      c.fillText(card ? direction(a) : bearing(a) + '°', x, 39);
    }
  }
  c.fillStyle = aqua;
  c.beginPath();
  c.moveTo(w / 2 - 5, 3);
  c.lineTo(w / 2 + 5, 3);
  c.lineTo(w / 2, 12);
  c.fill();
}
function targetMark(c, x, y, lit) {
  c.save();
  c.translate(x, y);
  const glow = c.createRadialGradient(0, 0, 1, 0, 0, 38);
  glow.addColorStop(0, '#ffad4388');
  glow.addColorStop(1, '#ffad4300');
  dot(c, 0, 0, 38, glow);
  c.shadowColor = '#100c15';
  c.shadowBlur = 3;
  c.lineWidth = 1.6;
  c.strokeStyle = gold;
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.arc(0, 0, 19, 0.22, Math.PI / 2 - 0.22);
    c.stroke();
    rule(c, 15, 0, 25, 0, gold, 1.7);
    c.rotate(Math.PI / 2);
  }
  dot(c, 0, 0, 5.3, gold);
  dot(c, 0, 0, 3.3, lit > 0.01 ? '#fffde4' : base);
  c.restore();
}
function caption(c, x, y, str, selected) {
  const color = selected ? gold : ink;
  c.font = selected ? 'bold 13px Manrope, sans-serif' : '11px Mono, monospace';
  const width = c.measureText(str).width + 14;
  c.beginPath();
  c.roundRect(x - width / 2, y - 11, width, 22, 5);
  c.fillStyle = selected ? '#121b2bf2' : '#06101fbc';
  c.fill();
  c.fillStyle = color;
  c.fillText(str, x, y + 0.5);
  return width;
}
// Markers are selectable only when drawn. The selected spacecraft always gets priority.
export function render(c, { w, h, aim, f, objects, target, trail, demo, camera }) {
  const xy = (s) => s && project(s.az, s.el, aim, f, w, h);
  c.clearRect(0, 0, w, h);
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  if (!camera) scene(c, w, h, aim, f, demo);
  compass(c, w, h, aim, f);
  const hits = [],
    boxes = [
      [w - 39, h - 35, 27, 27],
      [Math.min(130, w / 3), h - 24, Math.min(130, w / 3), 24],
    ];
  c.save();
  c.beginPath();
  c.rect(0, 53, w, h - 54);
  c.clip();
  if (trail) {
    const mid = (trail.length - 1) / 2;
    for (let k = 0; k < 2; k++) {
      c.beginPath();
      let pen = false;
      for (let i = k * mid; i <= (k + 1) * mid; i++) {
        const s = trail[i],
          p = xy(s);
        if (!p || s.el < 0) {
          pen = false;
          continue;
        }
        if (pen) c.lineTo(...p);
        else c.moveTo(...p);
        pen = true;
      }
      c.setLineDash(k ? [5, 6] : []);
      c.lineWidth = 1.65;
      c.strokeStyle = k ? gold : '#ffcf81b0';
      c.shadowColor = '#151427';
      c.shadowBlur = 3;
      c.stroke();
      c.shadowBlur = 0;
    }
    c.setLineDash([]);
  }
  const visible = (p) => p && p[0] > 7 && p[0] < w - 7 && p[1] > 59 && p[1] < h - 12;
  const center = xy(target);
  if (target && visible(center)) {
    const [x, y] = center;
    targetMark(c, x, y, target.lit);
    boxes.push([x, y, 26, 26]);
    const txt = label(target).slice(0, 24),
      ly = y > 106 ? y - 40 : y + 40;
    const lx = clamp(
      x,
      Math.min(103, txt.length * 4.5 + 11),
      w - Math.min(103, txt.length * 4.5 + 11)
    );
    boxes.push([lx, ly, caption(c, lx, ly, txt, true) / 2 + 4, 14]);
    hits.push([x, y, target.id]);
  }
  if (!center || Math.hypot(w / 2 - center[0], h / 2 - center[1]) > 32) {
    for (const i of [-1, 1]) {
      rule(c, w / 2 + i * 5, h / 2, w / 2 + i * 13, h / 2, ink, 1.5);
      rule(c, w / 2, h / 2 + i * 5, w / 2, h / 2 + i * 13, ink, 1.5);
    }
    boxes.push([w / 2, h / 2, 16, 16]);
  }
  const free = (x, y, b, r) =>
    !boxes.some(([a, e, m, n]) => Math.abs(a - x) < m + b && Math.abs(e - y) < n + r);
  const marks = [];
  for (const obj of objects) {
    if (obj.id === target?.id || obj.el < 0) continue;
    const p = xy(obj);
    if (!visible(p)) continue;
    const [x, y] = p;
    if (!free(x, y, demo ? 4 : 9, demo ? 4 : 9)) continue;
    boxes.push([x, y, 7, 7]);
    marks.push([x, y, obj]);
    hits.push([x, y, obj.id]);
    if (marks.length >= (demo ? 8 : Math.min(75, Math.ceil((w * h) / 8500)))) break;
  }
  let count = 0;
  for (const [x, y, obj] of marks) {
    dot(c, x, y, 8, '#5bfff42b');
    dot(c, x, y, 5, '#041927bd');
    dot(c, x, y, 3.45, aqua);
    if (obj.lit < 0.01) dot(c, x, y, 2, base);
    if (count >= (demo ? 7 : w > 660 ? 9 : 4)) continue;
    const txt = label(obj).slice(0, 21),
      r = txt.length * 3.4 + 9;
    for (const [u, v] of [
      [x, y - 23],
      [x, y + 23],
      [x + r + 10, y],
      [x - r - 10, y],
    ]) {
      if (u < r + 1 || u > w - r - 1 || v < 66 || v > h - 68 || !free(u, v, r, 12)) continue;
      caption(c, u, v, txt, false);
      boxes.push([u, v, r, 12]);
      hits.push([u, v, obj.id, r]);
      count++;
      break;
    }
  }
  c.restore();
  wash(c, w, h, h - 76, h, [
    [0, '#06101f00'],
    [1, '#06101fde'],
  ]);
  return hits;
}
