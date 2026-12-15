import { gunzipSync, strFromU8 } from 'fflate';
import {
  record,
  regime,
  angle,
  state,
  fixed,
  angles,
  wrap,
  DEG,
  DAY,
  family,
  clamp,
  len,
  R,
} from './dynamics.js';
import { createView, classes, palette } from './render.js';
import { createBank } from './bank.js';
const C = window.Cesium,
  $ = (id) => document.getElementById(id),
  all = (s) => Array.from(document.querySelectorAll(s)),
  icon = (s) => ATLAS.icons[s];
const fmt = (n) => n.toLocaleString('en-US'),
  press = (el, on) => el.setAttribute('aria-pressed', String(on));
const iso = (t) => new Date(t).toISOString(),
  timeName = (t) => iso(t).slice(11, 19);
const dateName = (t) =>
  new Date(t).toLocaleDateString('en-GB', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)),
  clock = () => performance.now(),
  small = () => innerWidth <= 980 || innerHeight < 620;
const getBin = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const cat = JSON.parse(strFromU8(gunzipSync(getBin(ATLAS.orbits))));
const rows = cat.rows,
  N = rows.length;
const labels = [
  'Active satellites',
  'Inactive satellites',
  'Status unknown',
  'Debris & unclassified',
  'Rocket bodies',
];
const layer = (r) => (r[12] === 5 ? 3 : r[12]),
  clrs = palette.map((c) => [1, 3, 5].map((i) => parseInt(c.substring(i, i + 2), 16) / 255));
const meta = rows.map((r, i) => ({ r, i, kind: layer(r), orbit: regime(r), family: family(r) }));
const byId = new Map(meta.map((m) => [m.r[0], m]));
const positions = new Float32Array(N * 3),
  style = new Float32Array(N * 4);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const BASE = Math.floor((cat.asOf - 6 * 3600000) / DAY) * DAY + (18 * 60 + 19) * 60 * 1000;
const START = byId.get(25544) || meta.find((m) => m.kind === 0);

// Keep the original North America composition for the supplied snapshot.
const initialVector = state(record(START.r), BASE)?.position;
const [startLon, startLat] = initialVector ? angles(fixed(initialVector, angle(BASE))) : [-64, 24];
const nearStart = Math.abs(wrap(startLon + 64)) < 45 && Math.abs(startLat - 24) < 35;
const homeLon = nearStart ? -64 : wrap(startLon + 17),
  homeLat = nearStart ? 24 : startLat;
const settings = {
  lon: homeLon,
  lat: homeLat,
  radius: 0.342,
  tilt: 0,
  orbit: true,
  ground: true,
  cone: false,
  half: 45,
  touring: false,
  size: 1,
};
let time = BASE,
  centerTime = BASE,
  rate = 1,
  playing = !reduced,
  direction = 1,
  space = false,
  following = false,
  live = false;
let layers = [true, true, true, false, false],
  bands = [true, true, true, true],
  group = '',
  visibleCount = 0;
let selected = null,
  sat = null,
  flight = null,
  view,
  bank,
  ready = false,
  lastDraw = 0,
  dirty = true,
  lastHUD = 0,
  pending = null;
let tour = null,
  hover = null,
  lastHover = 0,
  notice,
  failed = false;
const displayTime = (t) => dateName(t) + ' ' + timeName(t) + ' UTC';
const infoMsg =
  'This snapshot has ' +
  fmt(N) +
  ' objects with usable positions out of ' +
  fmt(cat.total) +
  ' on-orbit catalog entries. The remainder lack a matching usable element set within 30 days or failed the propagation check. No substitute orbits were created.';
$('coverage').textContent = infoMsg;
$('freshness').textContent =
  'Snapshot taken ' +
  displayTime(cat.asOf) +
  '. Satellite.js uses SGP4 to estimate position and inertial speed. The farther the clock moves from a record’s epoch, the less reliable that estimate becomes. Now uses your device clock with the saved elements.';
$('sourceDate').textContent = 'Data · ' + dateName(cat.asOf);
function error(e) {
  if (failed) return;
  failed = true;
  console.error(e);
  $('startup').hidden = false;
  $('startup').querySelector('span').textContent =
    'Unable to start Orbit Atlas. Open it in a current browser with WebGL 2 and hardware acceleration enabled. ' +
    e.message;
  const feedback = document.createElement('button');
  feedback.className = 'flat';
  feedback.textContent = 'Report a display problem';
  feedback.onclick = () => $('feedback').showModal();
  $('startup').append(feedback);
}
function message(s, ms = 2800) {
  clearTimeout(notice);
  $('toast').textContent = s;
  $('toast').hidden = false;
  notice = setTimeout(() => ($('toast').hidden = true), ms);
}
const layerButtons = labels.map((name, i) => {
  const b = document.createElement('button');
  b.innerHTML = '<i>' + icon('check') + '</i>' + name + '<span></span>';
  b.onclick = () => {
    layers[i] = !layers[i];
    filter();
  };
  $('layerlist').append(b);
  return b;
});
const bandButtons = classes.map((name, i) => {
  const b = document.createElement('button');
  b.innerHTML = '<i></i>' + name;
  b.style.setProperty('--shade', palette[i]);
  b.title =
    ['Low Earth orbit', 'Medium Earth orbit', 'Geosynchronous band', 'High and elliptical orbits'][
      i
    ] + ' · Toggle layer';
  b.onclick = () => {
    bands[i] = !bands[i];
    filter();
  };
  $('regimes').append(b);
  return b;
});
[...new Set(meta.map((m) => m.family).filter(Boolean))]
  .sort()
  .forEach((n) => $('family').add(new Option(n, n)));
$('family').onchange = (e) => {
  group = e.target.value;
  if (group && !meta.some((m) => m.family === group && layers[m.kind] && bands[m.orbit])) {
    layers = [true, true, true, false, false];
    bands.fill(true);
  }
  filter();
  if (group && visibleCount) {
    const rs = meta
        .filter((m) => m.show)
        .map((m) => m.r[3])
        .sort((a, b) => a - b),
      med = rs[Math.floor(rs.length / 2)];
    camera(settings.lon, 17, med < 1.2 ? 0.054 : med < 5 ? 0.088 : 0.285, 900);
  }
};
function reset() {
  layers = [true, true, true, false, false];
  bands.fill(true);
  group = '';
  filter();
  home();
}
$('showall').onclick = $('clearEmpty').onclick = reset;
function filter() {
  const counts = [0, 0, 0, 0, 0],
    ns = [0, 0, 0, 0];
  visibleCount = 0;
  for (const m of meta) {
    const ok = !group || group === m.family;
    if (ok && bands[m.orbit]) counts[m.kind]++;
    if (ok && layers[m.kind]) ns[m.orbit]++;
    m.show = ok && bands[m.orbit] && layers[m.kind];
    if (m.show) visibleCount++;
  }
  if (selected && !selected.show) unselect();
  for (let i = 0; i < 5; i++) {
    press(layerButtons[i], layers[i]);
    layerButtons[i].querySelector('span').textContent = fmt(counts[i]);
  }
  for (let i = 0; i < 4; i++) {
    const b = bandButtons[i];
    press(b, bands[i]);
    b.setAttribute('aria-label', classes[i] + ' · ' + fmt(ns[i]) + ' objects');
  }
  $('family').value = group;
  $('total').textContent = fmt(visibleCount);
  $('countlabel').textContent = visibleCount === 1 ? 'object shown' : 'objects shown';
  $('legend').textContent = 'Low · Medium · Geosynchronous · Other';
  $('empty').hidden = visibleCount > 0 || !!tour;
  settings.size =
    visibleCount < 120 ? 2.15 : visibleCount < 1400 ? 1.46 : visibleCount < 7000 ? 1.17 : 1;
  for (const m of meta) {
    let k = m.i * 4,
      col = clrs[m.orbit];
    const factor = m.kind === 3 ? 0.75 : m.kind === 1 ? 0.88 : 1;
    style[k] = col[0] * factor;
    style[k + 1] = col[1] * factor;
    style[k + 2] = col[2] * factor;
    style[k + 3] = m.show ? (m.orbit === 0 ? (m.kind === 3 ? 2.75 : 3.4) : 5.7) : 0;
  }
  view?.style();
  dirty = true;
  $('hover').hidden = true;
  hover = null;
}
function showCatalog(open) {
  $('catalog').hidden = !open;
  $('catalogButton').hidden = open;
  if (open && small()) openDetail(false);
}
function openDetail(open) {
  $('inspect').hidden = !open || !selected;
  $('brief').hidden = open || !selected;
  if (open && small()) showCatalog(false);
}
$('collapse').onclick = () => showCatalog(false);
$('catalogButton').onclick = () => showCatalog(true);
$('brief').onclick = () => openDetail(true);
$('closeObject').onclick = () => {
  if (small()) openDetail(false);
  else unselect();
};
function unselect() {
  sat = null;
  selected = null;
  follow(false);
  openDetail(false);
  dirty = true;
}
function select(m, fly = true) {
  if (!m) return;
  flight = null;
  if (!m.show) {
    if (group && m.family !== group) group = '';
    layers[m.kind] = true;
    bands[m.orbit] = true;
    filter();
  }
  selected = m;
  sat = record(m.r);
  follow(false);
  $('details').open = false;
  $('inspect').scrollTop = 0;
  const r = m.r;
  $('objectTitle').textContent = r[1];
  $('brief').querySelector('span').textContent = r[1];
  $('objectType').textContent = 'NORAD ' + r[0] + '  /  ' + classes[m.orbit];
  $('incl').textContent = r[5].toFixed(2) + '°';
  $('period').innerHTML =
    (1440 / r[3]).toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' <small>min</small>';
  $('record').replaceChildren();
  const details = [
    [
      'Class',
      ['Active', 'Inactive', 'Unknown status', 'Debris', 'Rocket body', 'Unclassified'][r[12]],
    ],
    ['Designator', r[15] || '—'],
    ['Owner code', r[13] || '—'],
    ['Launch', r[14] || '—'],
    ['Eccentricity', r[4].toFixed(6)],
    ['RAAN', r[6].toFixed(3) + '°'],
    ['Epoch (UTC)', r[2].slice(0, 16).replace('T', ' ')],
    ['Elements', ['CelesTrak', 'SatChecker', 'Above Us'][r[16]]],
  ];
  for (let [k, v] of details) {
    const dt = document.createElement('dt'),
      dd = document.createElement('dd');
    dt.textContent = k;
    dd.textContent = v;
    $('record').append(dt, dd);
  }
  openDetail(!small() || (fly && innerWidth > 700));
  if (fly) locate();
  lastHUD = -Infinity;
  dirty = true;
}
function follow(v) {
  following = v;
  press($('follow'), v);
  $('follow').innerHTML = icon('crosshair') + (v ? 'Following' : 'Follow');
  if (v) {
    space = false;
    frameControls();
  }
}
function sensorView(p, zoomRadius) {
  const [lon, lat] = angles(p),
    ratio = len(p) / R;
  const separation = Math.min(38, lat + 87),
    r = zoomRadius ?? clamp(0.83 / (1 + (ratio - 1) * 2), 0.014, 0.83);
  // Aim midway between the subpoint and the spacecraft. Looking obliquely
  // separates the sensor apex and the surface rather than hiding one behind the other.
  const d = Math.hypot(
    1,
    (1.32 * surface.clientHeight) / (r * Math.min(surface.clientWidth, surface.clientHeight))
  );
  const mid = (1 + ratio) / 2,
    t = separation * DEG;
  const tilt = Math.atan2(mid * Math.sin(t), d - mid * Math.cos(t));
  return { lon, lat: lat - separation, radius: r, tilt };
}
function target(p, zoomRadius) {
  const [lon, lat] = angles(p);
  return settings.cone
    ? sensorView(p, zoomRadius)
    : { lon, lat, radius: clamp((0.375 * R) / len(p), 0.014, 0.39), tilt: 0 };
}
function locate() {
  const p = selectedPosition(time);
  if (!p) return;
  const { lon, lat, radius, tilt } = target(p);
  camera(lon, lat, radius, 950, following, tilt);
}
function selectedPosition(t) {
  const v = sat && state(sat, t);
  return v ? fixed(v.position, angle(t)) : null;
}
$('follow').onclick = () => {
  if (following) {
    follow(false);
    flight = null;
  } else {
    follow(true);
    locate();
  }
  if (small()) openDetail(false);
};
$('focus').onclick = () => {
  locate();
  if (small()) openDetail(false);
};
function overlayUI() {
  all('[data-overlay]').forEach((b) => press(b, settings[b.dataset.overlay]));
  press($('showCone'), settings.cone);
  $('coneTools').hidden = !settings.cone;
  $('angle').value = settings.half;
  $('degrees').textContent = settings.half + '°';
}
all('[data-overlay]').forEach(
  (b) =>
    (b.onclick = () => {
      const name = b.dataset.overlay;
      settings[name] = !settings[name];
      overlayUI();
      dirty = true;
    })
);
$('showCone').onclick = () => {
  settings.cone = !settings.cone;
  overlayUI();
  dirty = true;
  locate();
  if (settings.cone) {
    $('coneTools').scrollIntoView({ block: 'nearest' });
    if (small()) message('Tap the globe to close the panel and see the footprint.');
  }
};
$('angle').oninput = (e) => {
  settings.half = +e.target.value;
  $('degrees').textContent = settings.half + '°';
  dirty = true;
};
function frameControls() {
  press($('earth'), !space);
  press($('space'), space);
}
$('earth').onclick = () => {
  space = false;
  follow(false);
  frameControls();
};
$('space').onclick = () => {
  space = true;
  follow(false);
  frameControls();
};
function camera(lon, lat, radius, duration = 700, keep = false, tilt = 0) {
  if (!keep) follow(false);
  flight = {
    start: clock(),
    duration: reduced ? 0 : duration,
    from: { ...settings },
    to: { lon, lat, radius, tilt },
  };
  dirty = true;
}
function home() {
  camera(homeLon, homeLat, 0.342, 700);
}
$('home').onclick = home;
function zoom(k) {
  flight = null;
  settings.radius = clamp(settings.radius * k, 0.014, 2.15);
  if (!following && settings.tilt) {
    const p = selectedPosition(time);
    settings.tilt =
      p && settings.cone
        ? sensorView(p, settings.radius).tilt
        : Math.min(settings.tilt, Math.atan(settings.radius / 1.32) * 0.85);
  }
  dirty = true;
}
$('plus').onclick = () => zoom(1.32);
$('minus').onclick = () => zoom(1 / 1.32);
const smooth = (t) => t * t * (3 - 2 * t);
function tween(start, end, f) {
  settings.lon = start.lon + wrap(end.lon - start.lon) * f;
  settings.lat = start.lat + (end.lat - start.lat) * f;
  settings.radius = start.radius * Math.pow(end.radius / start.radius, f);
  settings.tilt = (start.tilt || 0) * (1 - f) + (end.tilt || 0) * f;
}
function orient(t, prev, now, p) {
  if (flight) {
    const f = flight.duration ? clamp((now - flight.start) / flight.duration, 0, 1) : 1;
    if (following && p) flight.to = target(p);
    tween(flight.from, flight.to, smooth(f));
    if (f === 1) flight = null;
  } else if (following && p) {
    const { lon, lat, tilt } = target(p, settings.radius);
    Object.assign(settings, { lon, lat, tilt });
  } else if (space) settings.lon = wrap(settings.lon + wrap((angle(prev) - angle(t)) / DEG));
}
function syncPlay() {
  $('play').innerHTML = icon(playing ? 'pause' : 'play');
  $('play').setAttribute('aria-label', playing ? 'Pause simulation' : 'Play simulation');
  $('rate').value = rate;
  press($('direction'), direction < 0);
  press($('now'), live);
  dirty = true;
}
function playPause() {
  playing = !playing;
  live = false;
  syncPlay();
}
$('play').onclick = playPause;
$('rate').onchange = (e) => {
  rate = +e.target.value;
  playing = true;
  live = false;
  syncPlay();
};
$('direction').onclick = () => {
  direction *= -1;
  live = false;
  playing = true;
  syncPlay();
};
function setRail() {
  const ticks = $('ticks');
  ticks.replaceChildren();
  for (let h = -12; h <= 12; h += 3) {
    const label = document.createElement('span'),
      t = centerTime + h * 3600000;
    label.textContent = timeName(t).slice(0, 5);
    ticks.append(label);
  }
}
function clockUI(ms) {
  $('clock').innerHTML = timeName(ms) + ' <small>UTC</small>';
  $('day').textContent = dateName(ms);
  const value = clamp((ms - centerTime) / 1000 + 43200, 0, 86400);
  $('scrub').value = value;
  $('scrub').style.setProperty('--progress', value / 864 + '%');
  $('scrub').setAttribute('aria-valuetext', displayTime(ms));
}
function jump(ms) {
  pending = ms;
  dirty = true;
  clockUI(ms);
  bank?.seek(ms, direction);
}
$('scrub').oninput = (e) => {
  playing = false;
  live = false;
  syncPlay();
  jump(centerTime + (Number(e.target.value) - 43200) * 1000);
};
$('now').onclick = () => {
  live = true;
  playing = true;
  direction = 1;
  rate = 1;
  centerTime = Date.now();
  setRail();
  jump(centerTime);
  syncPlay();
  if (Math.abs(centerTime - cat.asOf) > 3 * DAY)
    message('The saved catalog is over three days from now. Positions are extrapolated.', 5500);
};
function hud(ms, p, sv) {
  clockUI(ms);
  const stale = Math.abs(ms - cat.asOf) > 3 * DAY;
  $('sourceDate').textContent = (stale ? 'Old data · ' : 'Data · ') + dateName(cat.asOf);
  $('sourceDate').style.color = stale ? 'var(--gold)' : '';
  if (!selected) return;
  if (!p) {
    $('conetext').textContent = 'No estimate at this time';
    $('alt').textContent = '—';
    $('speed').textContent = '—';
    $('location').textContent = 'No estimate at this time';
    return;
  }
  const g = C.Cartographic.fromCartesian(C.Cartesian3.fromArray(p));
  const lat = g.latitude / DEG,
    lon = g.longitude / DEG;
  $('alt').innerHTML = fmt(Math.round(g.height / 1000)) + ' <small>km</small>';
  $('speed').innerHTML =
    Math.hypot(sv.velocity.x, sv.velocity.y, sv.velocity.z).toFixed(2) + ' <small>km/s</small>';
  $('location').textContent =
    Math.abs(lat).toFixed(2) +
    '° ' +
    (lat < 0 ? 'S' : 'N') +
    '   ' +
    Math.abs(lon).toFixed(2) +
    '° ' +
    (lon < 0 ? 'W' : 'E');
}
let matches = [],
  cursor = 0;
const box = $('search'),
  results = $('results');
function closeSearch() {
  results.hidden = true;
  box.setAttribute('aria-expanded', 'false');
  $('app').classList.remove('searching');
  box.value = '';
  box.blur();
}
function pickSearch(m) {
  if (m) {
    closeSearch();
    select(m);
  }
}
function list() {
  const q = box.value
    .trim()
    .toUpperCase()
    .replace(/^NORAD\s*#?/, '');
  const promoted = [25544, 20580, 49260, 43013, 41866, 5].map((id) => byId.get(id)).filter(Boolean);
  if (q) {
    matches = meta.filter(
      (m) =>
        String(m.r[0]).includes(q) ||
        m.r[1].toUpperCase().includes(q) ||
        m.family.toUpperCase().includes(q) ||
        (q === 'HUBBLE' && m.r[0] === 20580)
    );
    const rank = (m) =>
      q === 'HUBBLE' && m.r[0] === 20580
        ? -1
        : String(m.r[0]) === q
          ? 0
          : m.r[1].toUpperCase() === q
            ? 1
            : String(m.r[0]).startsWith(q) || m.r[1].toUpperCase().startsWith(q)
              ? 2
              : m.kind === 0
                ? 3
                : 4;
    matches.sort((a, b) => rank(a) - rank(b));
  } else matches = promoted;
  cursor = 0;
  results.replaceChildren();
  const intro = document.createElement('p');
  intro.textContent = q
    ? matches.length
      ? fmt(matches.length) + ' matches in the full catalog'
      : 'No matches. Try ISS or 25544.'
    : 'Explore the catalog';
  results.append(intro);
  matches = matches.slice(0, 12);
  matches.forEach((m, i) => {
    const b = document.createElement('button'),
      s = document.createElement('span'),
      n = document.createElement('small');
    s.textContent = m.r[0] === 20580 ? 'HST · Hubble Space Telescope' : m.r[1];
    n.textContent = m.r[0] + ' · ' + classes[m.orbit];
    b.append(s, n);
    b.classList.toggle('lead', !i);
    b.onclick = () => pickSearch(m);
    results.append(b);
  });
  results.hidden = false;
  box.setAttribute('aria-expanded', 'true');
}
function searchOpen() {
  $('app').classList.add('searching');
  box.focus();
  list();
}
box.onfocus = list;
box.oninput = list;
$('openSearch').onclick = () => (results.hidden ? searchOpen() : closeSearch());
box.onkeydown = (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    pickSearch(matches[cursor]);
    return;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    cursor = clamp(cursor + (e.key === 'ArrowDown' ? 1 : -1), 0, Math.max(0, matches.length - 1));
    all('#results button').forEach((b, i) => {
      b.classList.toggle('lead', i === cursor);
      if (i === cursor) b.scrollIntoView({ block: 'nearest' });
    });
  }
};
document.addEventListener('pointerdown', (e) => {
  if (!results.hidden && !e.target.closest('#searchbox,#openSearch')) closeSearch();
});
$('feedbackButton').onclick = () => $('feedback').showModal();
$('feedback').onclick = (e) => {
  const rect = e.currentTarget.getBoundingClientRect();
  if (
    e.target === e.currentTarget &&
    (e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom)
  )
    e.currentTarget.close();
};
$('about').onclick = $('dataInfo').onclick = () => $('info').showModal();
$('dismiss').onclick = () => $('info').close();
$('info').onclick = (e) => {
  const box = $('info').getBoundingClientRect();
  if (
    e.target === $('info') &&
    (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
  )
    $('info').close();
};
$('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    message('Use the browser full-screen command in this window.');
  }
};
document.onfullscreenchange = () => {
  $('full').innerHTML = icon(document.fullscreenElement ? 'shrink' : 'maximize');
  $('full').setAttribute(
    'aria-label',
    document.fullscreenElement ? 'Exit full screen' : 'Enter full screen'
  );
};
const surface = $('scene'),
  fingers = new Map();
let origin = null,
  moved = false;
function turn(dx, dy) {
  flight = null;
  follow(false);
  settings.lon = wrap(settings.lon + dx);
  settings.lat = clamp(settings.lat + dy, -89.8, 89.8);
  dirty = true;
}
surface.onpointerdown = (e) => {
  if (tour) return;
  const closing = small() && (!$('catalog').hidden || !$('inspect').hidden);
  if (closing) {
    openDetail(false);
    showCatalog(false);
  }
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  surface.setPointerCapture(e.pointerId);
  $('hover').hidden = true;
  if (fingers.size === 1) {
    origin = [e.clientX, e.clientY];
    moved = closing;
  } else moved = true;
};
surface.onpointermove = (e) => {
  if (tour) return;
  const x = e.clientX,
    y = e.clientY;
  if (!fingers.has(e.pointerId)) {
    if (e.pointerType === 'mouse') hover = [x, y];
    return;
  }
  let [px, py] = fingers.get(e.pointerId);
  if (fingers.size === 2) {
    const q = [...fingers.entries()].find(([id]) => id !== e.pointerId)[1];
    zoom(Math.hypot(x - q[0], y - q[1]) / Math.max(1, Math.hypot(px - q[0], py - q[1])));
  } else if (origin && Math.hypot(x - origin[0], y - origin[1]) > 4) {
    moved = true;
    const d = 50 / Math.max(170, Math.min(innerWidth, innerHeight) * settings.radius);
    turn((px - x) * d, (y - py) * d);
  }
  fingers.set(e.pointerId, [x, y]);
};
surface.onpointerleave = () => {
  hover = null;
  $('hover').hidden = true;
};
surface.onpointercancel = (e) => {
  moved = true;
  fingers.delete(e.pointerId);
};
surface.onpointerup = (e) => {
  if (tour || !fingers.delete(e.pointerId) || moved) return;
  const i = view.pick(e.clientX, e.clientY, e.pointerType === 'mouse' ? 8 : 17);
  if (i !== -1) {
    select(meta[i], false);
    if (small()) openDetail(true);
  } else if (selected) unselect();
};
surface.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (!tour) zoom(Math.exp(-clamp(e.deltaY, -180, 180) * 0.0017));
  },
  { passive: false }
);
function showHover(now) {
  if (!hover || now - lastHover < 100 || fingers.size || tour) return;
  lastHover = now;
  const el = $('hover'),
    [x, y] = hover,
    i = view.pick(x, y, 5);
  el.hidden = i < 0;
  surface.style.cursor = i < 0 ? 'grab' : 'pointer';
  if (i >= 0) {
    el.textContent = rows[i][1];
    const small = document.createElement('small');
    small.textContent = 'NORAD ' + rows[i][0] + ' · ' + classes[meta[i].orbit];
    el.append(small);
    el.style.left = Math.min(x + 14, innerWidth - el.offsetWidth - 6) + 'px';
    el.style.top = Math.max(10, y - el.offsetHeight - 8) + 'px';
  }
}
window.onkeydown = (e) => {
  if ($('info').open || $('feedback').open) return;
  if (e.key === 'Escape') {
    if (tour) stopTour();
    else if (!results.hidden) closeSearch();
    else if (small() && !$('catalog').hidden) showCatalog(false);
    else if (small() && !$('inspect').hidden) openDetail(false);
    else unselect();
    return;
  }
  if (e.target.matches('input,select,textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'Space' && !e.target.matches('button,summary')) {
    e.preventDefault();
    if (tour) pauseTour();
    else playPause();
    return;
  }
  if (tour) return;
  const commands = {
    '/': searchOpen,
    h: home,
    '+': () => zoom(1.2),
    '=': () => zoom(1.2),
    '-': () => zoom(0.83),
    ArrowUp: () => turn(0, 6),
    ArrowDown: () => turn(0, -6),
    ArrowLeft: () => turn(-8, 0),
    ArrowRight: () => turn(8, 0),
  };
  if (commands[e.key]) {
    e.preventDefault();
    commands[e.key]();
  }
};
let wasSmall = small();
window.addEventListener('resize', () => {
  dirty = true;
  if (small() !== wasSmall) {
    wasSmall = small();
    showCatalog(!wasSmall);
    openDetail(!wasSmall);
  }
});
document.onvisibilitychange = () => {
  lastDraw = clock();
};

const chapters = [
  [
    0,
    'What’s orbiting Earth?',
    'Each dot is a satellite. The clock turns orbital data into an estimated position.',
  ],
  [
    6,
    'Starlink up close',
    'From this distance, thousands of satellites form a thin layer around Earth.',
  ],
  [12, 'How far out is GPS?', 'Roughly 20,200 km up, GPS satellites circle Earth about twice a day.'],
  [
    18,
    'What else is up there?',
    'Now add rocket bodies, debris and objects that have yet to be classified.',
  ],
  [
    24,
    'One orbit, two paths',
    'Gold marks the ISS orbit. The dotted line traces its path over the rotating Earth.',
  ],
  [
    30,
    'What could a sensor see?',
    'As this simulated cone widens, Earth’s curvature limits the footprint.',
  ],
];
const DURATION = 37;
function startTour() {
  if (tour || !ready) return;
  tour = {
    s: 0,
    k: -1,
    paused: false,
    saved: {
      settings: { ...settings },
      time,
      centerTime,
      layers: [...layers],
      bands: [...bands],
      group,
      selected,
      following,
      space,
      playing,
      direction,
      rate,
      live,
      cat: !$('catalog').hidden,
      detail: !$('inspect').hidden,
    },
  };
  $('app').classList.add('touring');
  $('tourBlock').hidden = false;
  $('tourPause').setAttribute('aria-label', 'Pause tour');
  $('tourPause').innerHTML = icon('pause');
  $('hover').hidden = true;
  hover = null;
  live = false;
  pending = null;
  flight = null;
  settings.touring = true;
  space = false;
  playing = false;
  dirty = true;
}
function stopTour() {
  if (!tour) return;
  const saved = tour.saved;
  tour = null;
  $('app').classList.remove('touring');
  $('tourBlock').hidden = true;
  Object.assign(settings, saved.settings);
  ({ layers, bands, group, centerTime, space, playing, direction, rate, live } = saved);
  unselect();
  filter();
  if (saved.selected) select(saved.selected, false);
  follow(saved.following);
  frameControls();
  syncPlay();
  overlayUI();
  showCatalog(saved.cat);
  openDetail(saved.detail);
  time = saved.time;
  setRail();
  jump(live ? Date.now() : saved.time);
  dirty = true;
}
function pauseTour() {
  if (!tour) return;
  tour.paused = !tour.paused;
  $('tourPause').innerHTML = icon(tour.paused ? 'play' : 'pause');
  $('tourPause').setAttribute('aria-label', tour.paused ? 'Play tour' : 'Pause tour');
}
$('tour').onclick = startTour;
$('exitTour').onclick = stopTour;
$('tourPause').onclick = pauseTour;
function stageTour(s) {
  const k = Math.min(5, Math.floor(s / 6)),
    part = chapters[k],
    p = (s - part[0]) / (k === 5 ? 7 : 6);
  if (k !== tour.k) {
    tour.k = k;
    unselect();
    layers = [true, true, true, k === 3, k === 3];
    bands.fill(true);
    group = k === 1 ? 'Starlink' : k === 2 ? 'GPS' : '';
    if (k === 1 || k === 2) layers = [true, false, false, false, false];
    filter();
    if (k >= 4) {
      select(START, false);
      settings.orbit = true;
      settings.ground = true;
      settings.cone = k === 5;
    }
    $('segment').textContent =
      'ORBIT ATLAS    /    0' + (k + 1) + '    /    ' + fmt(visibleCount) + ' OBJECTS';
    $('tourTitle').textContent = part[1];
    $('caption').textContent = part[2];
  }
  $('progress').style.width = (s / DURATION) * 100 + '%';
  $('chapter').style.opacity = String(Math.min(1, (p + 0.025) * 12, (1 - p) * 16));
  const ms =
    BASE +
    1000 *
      (s < 6
        ? s * 30
        : s < 12
          ? 180 + (s - 6) * 90
          : s < 18
            ? 720 + (s - 12) * 600
            : s < 24
              ? 4320 + (s - 18) * 192
              : s < 30
                ? 5472 + (s - 24) * 32
                : 5664 + (s - 30) * 4);
  const key = [
    [-60, 26, 0.327],
    [-108, 12, 0.35],
    [-154, 17, 0.28],
    [-219, 23, 0.083],
    [-157, 24, 0.328],
  ];
  if (!nearStart) {
    const future = BASE + 5472000;
    const arrival = state(record(START.r), future);
    if (arrival) {
      const [lon, lat] = angles(fixed(arrival.position, angle(future)));
      key[4] = [lon - 18, lat - 10, 0.328];
    }
  }
  const obj = ([lon, lat, radius]) => ({ lon, lat, radius, tilt: 0 });
  let from = key[k] && obj(key[k]),
    to = key[k + 1] && obj(key[k + 1]);
  if (k >= 4) {
    const point = selectedPosition(ms),
      [lon, lat] = angles(point);
    const arrival = { lon: lon - 12, lat: lat - 9, radius: 0.48, tilt: 0 };
    if (k === 4) to = arrival;
    if (k === 5) {
      from = arrival;
      to = sensorView(point);
      settings.half = 18 + 56 * smooth(clamp((p - 0.18) / 0.75, 0, 1));
    }
  }
  const progress = k === 2 ? p * 1.8 : k === 5 ? p * 1.95 : p;
  tween(from, to, smooth(Math.min(1, progress)));
  return ms;
}
function render(ms, now, skipClock = false) {
  const sv = sat && state(sat, ms),
    p = sv && fixed(sv.position, angle(ms));
  if (!tour) orient(ms, time, now, p);
  time = ms;
  if (selected && p) positions.set(p, selected.i * 3);
  view.draw(ms, settings, selected, p);
  if (!tour && !skipClock && (now - lastHUD > 120 || dirty || !playing)) {
    hud(ms, p, sv);
    lastHUD = now;
  }
  showHover(now);
  dirty = false;
}
function frame(now) {
  if (failed) return;
  try {
    const delta = lastDraw ? Math.min((now - lastDraw) / 1000, 0.2) : 0;
    if (!ready) {
      if (bank.seek(time)) {
        render(time, now);
        ready = true;
        $('startup').hidden = true;
        $('app').dataset.ready = 'true';
        if (new URLSearchParams(location.search).has('tour')) startTour();
      }
    } else if (tour) {
      if (tour.paused && !dirty) {
        lastDraw = now;
        requestAnimationFrame(frame);
        return;
      }
      const s = tour.s + (tour.paused ? 0 : delta);
      if (s >= DURATION) stopTour();
      else {
        const ms = stageTour(s);
        if (bank.seek(ms)) {
          tour.s = s;
          render(ms, now, true);
        }
      }
    } else {
      const ms =
        pending ?? (live ? Date.now() : playing ? time + delta * 1000 * rate * direction : time);
      if (ms !== time || dirty || flight || pending !== null) {
        if (bank.seek(ms, direction)) {
          if (Math.abs(ms - centerTime) > DAY / 2) {
            centerTime = ms;
            setRail();
          }
          pending = null;
          render(ms, now);
        } else if (dirty || flight) render(time, now, true);
      } else showHover(now);
    }
    lastDraw = now;
    requestAnimationFrame(frame);
  } catch (e) {
    error(e);
  }
}
async function boot() {
  filter();
  select(START, false);
  syncPlay();
  setRail();
  clockUI(time);
  showCatalog(!small());
  openDetail(!small());
  bank = createBank(rows, positions, error);
  bank.seek(time);
  view = await createView(positions, style);
  view.style();
  requestAnimationFrame(frame);
  if (new URLSearchParams(location.search).has('studio')) {
    window.studio = {
      get state() {
        return {
          time,
          visibleCount,
          selected: selected?.r[0],
          satellites: rows.length,
          ready,
          following,
          space,
          group,
          settings,
          rate,
          playing,
          live,
          tour: tour?.s,
        };
      },
      async shot(s) {
        if (!tour) startTour();
        tour.paused = true;
        const ms = stageTour(s);
        dirty = false;
        while (!bank.seek(ms)) await sleep(4);
        tour.s = s;
        render(ms, clock(), true);
      },
      check() {
        return {
          class: view.scene.constructor.name,
          version: C.VERSION,
          primitives: view.scene.primitives.length,
          selected: !!selected && view.project(selectedPosition(time)),
          count: visibleCount,
        };
      },
    };
  }
}
boot().catch(error);
