import magnet from 'geomagnetism';
import { DEG, clamp, wrap, DAY } from '../../src/dynamics.js';
import {
  start,
  nyc,
  replay,
  frame,
  look,
  path,
  view,
  sensorView,
  title,
  label,
  light,
  direction,
  bearing,
  makeSatellite,
  separation,
} from './sky.js';
import { render } from './render.js';

const $ = (id) => document.getElementById(id),
  ctx = $('sky').getContext('2d'),
  num = (n) => Math.round(n).toLocaleString('en-US');
const put = (id, text) => {
  if ($(id).textContent !== text) $(id).textContent = text;
};
const press = (id, v) => $(id).setAttribute('aria-pressed', v);
const icon = (name) =>
  $('icons')
    .content.querySelector('.lucide-' + name)
    .cloneNode(true);
let demo = true,
  site = nyc,
  seconds = 90,
  playing = false,
  rate = 10,
  selected = 25544,
  follow = true;
let w,
  h,
  f,
  aim = view(341, 21),
  objects = [],
  hits = [],
  focus,
  trail,
  trailTime = 0;
let worker,
  at = 0,
  total = 0,
  poll,
  liveSet = [],
  busy = false,
  now,
  lastList = 0,
  limit,
  dirty = true;
let stream,
  motion = false,
  scan = false,
  compass,
  declination = 0,
  motionWait,
  cameraRequest = 0,
  motionRequest = 0;
let messageTimer,
  dialogCount = 0;
const video = $('video');
function notice(s, duration = 4500) {
  clearTimeout(messageTimer);
  put('notice', s);
  $('notice').hidden = !s;
  if (s)
    messageTimer = setTimeout(() => {
      $('notice').hidden = true;
    }, duration);
}
function resize() {
  const rect = $('sky').getBoundingClientRect();
  w = rect.width;
  h = rect.height;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  $('sky').width = Math.round(w * ratio);
  $('sky').height = Math.round(h * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  dirty = true;
}
new ResizeObserver(resize).observe($('sky'));
document.fonts.ready.then(() => (dirty = true));
function clock(t) {
  return new Date(t).toISOString().slice(11, 19);
}
function age(t) {
  return Math.max(0, Math.floor((Date.now() - t) / DAY));
}
function liveStatus(s) {
  if (!at) return 'Loading orbit data…';
  const date = Date.parse(s.row[2] + 'Z'),
    days = Math.max(age(at), age(date));
  $('status').classList.toggle('warn', days >= 3);
  return days >= 3
    ? 'Older data · ' + days + ' days · Estimates'
    : 'Orbit data · ' + new Date(at).toISOString().slice(0, 10);
}
function select(id, lock = true) {
  if (!objects.some((s) => s.id === id)) return;
  selected = id;
  trailTime = lastList = 0;
  scan = false;
  follow = !motion && lock;
  dirty = true;
}
function row(s) {
  const btn = document.createElement('button'),
    name = document.createElement('span'),
    info = document.createElement('small'),
    elev = document.createElement('span');
  btn.className = 'row' + (s.id === selected ? ' current' : '') + (s.lit < 0.01 ? ' shadow' : '');
  name.textContent = label(s);
  info.textContent = '№ ' + s.id + ' · ' + light(s);
  name.append(info);
  elev.textContent = s.el.toFixed(1) + '° ' + direction(s.az);
  btn.append(name, elev);
  btn.onclick = () => {
    btn.blur();
    select(s.id);
    $('catalogue').close();
  };
  return btn;
}
function results() {
  const query = $('search').value.trim().toLowerCase();
  const list = objects
    .filter((s) => (s.id + ' ' + s.row[1] + ' ' + title(s)).toLowerCase().includes(query))
    .sort((a, b) => b.el - a.el);
  put(
    'results',
    list.length
      ? num(list.length) + (demo ? ' in this replay' : ' above the horizon') + ' · Highest first'
      : 'No matches ' + (demo ? 'in this replay.' : 'above the horizon.')
  );
  $('entries').replaceChildren(...list.slice(0, limit).map(row));
  $('more').hidden = limit >= list.length;
}
$('search').oninput = () => {
  limit = 40;
  results();
};
$('more').onclick = () => {
  limit += 40;
  results();
};
function show(s) {
  put('catalog', motion && scan ? 'NEAREST · ' + s.id : 'NORAD ' + s.id);
  put('name', title(s));
  put('az', s.az.toFixed(1) + '°');
  put('el', s.el.toFixed(1) + '°');
  put('km', num(s.km) + ' km');
  if ($('lit').textContent !== light(s)) {
    $('sun').firstElementChild.replaceWith(icon(s.lit > 0.01 ? 'sun' : 'moon'));
    $('sun').classList.toggle('dark', s.lit < 0.01);
    put('lit', light(s));
  }
  put('status', demo ? '17 Dec 2026 · Modeled pass' : liveStatus(s));
  const delta = wrap(s.az - aim.az),
    rise = s.el - aim.el;
  const guide =
    motion && aim.el < 0
      ? 'Tilt up toward the sky'
      : separation(s, aim) < 2
        ? motion
          ? 'On target · ' + label(s)
          : 'Drag to look around'
        : (Math.abs(delta) > 2
            ? Math.round(Math.abs(delta)) + '° ' + (delta > 0 ? 'right' : 'left') + '  '
            : '') +
          (Math.abs(rise) > 1 ? Math.round(Math.abs(rise)) + '° ' + (rise > 0 ? 'up' : 'down') : '');
  put('guide', guide);
  put(
    'heading',
    bearing(Math.round(aim.az)) +
      '° ' +
      direction(aim.az) +
      '  ·  ' +
      Math.abs(Math.round(aim.el)) +
      '° ' +
      (aim.el < 0 ? 'below' : 'up')
  );
  const active = motion ? scan : follow,
    caption = motion ? (scan ? 'Pin target' : 'Scan sky') : follow ? 'Following' : 'Follow';
  const b = $('follow');
  if (b.lastElementChild.textContent !== caption) {
    b.firstElementChild.replaceWith(icon(motion ? 'scan-line' : 'locate-fixed'));
    b.lastElementChild.textContent = caption;
    press('follow', active);
  }
  $('center').hidden = motion;
  if ($('align').open) put('calHeading', 'Current heading · ' + $('heading').textContent);
  if (
    (performance.now() - lastList > 1200 || !lastList) &&
    !$('nearby').contains(document.activeElement)
  ) {
    lastList = performance.now();
    const list = demo ? objects : objects.slice(0, 7);
    $('nearby').replaceChildren(...list.map(row));
  }
}
function draw() {
  const t = demo ? start + seconds * 1000 : Date.now();
  if (!w || !h) return;
  const current = frame(site, t);
  if (demo) {
    objects = replay.map((s) => look(s, current)).filter(Boolean);
    $('time').value = seconds;
  } else if (!liveSet.length) return;
  else {
    for (const item of liveSet) item.distance = separation(item, aim);
    if (scan || !selected || !liveSet.some((s) => s.id === selected)) {
      let nearest = liveSet[0];
      for (const s of liveSet) if (s.distance < nearest.distance) nearest = s;
      const prev = liveSet.find((s) => s.id === selected);
      if (selected && !prev && !scan) {
        follow = false;
        notice('Target set below the horizon. Showing the nearest satellite.');
      }
      if (!prev || prev.distance > nearest.distance + 0.45) selected = nearest.id;
    }
    objects = liveSet.sort((a, b) => a.distance - b.distance);
  }
  const obj = objects.find((s) => s.id === selected) ?? objects[0];
  if (!obj) return;
  if (focus?.row[0] !== obj.id) {
    focus = makeSatellite(obj.row);
    trailTime = 0;
  }
  const target = look(focus, current) ?? obj;
  if (follow) aim = view(target.az, target.el);
  if (Math.abs(t - trailTime) > 400) {
    trail = path(focus, site, t);
    trailTime = t;
  }
  f = demo ? Math.min(w * 0.91, h * 1.04) : w / (2 * Math.tan((+$('fov').value * DEG) / 2));
  hits = render(ctx, { w, h, aim, f, objects, target, trail, demo, camera: !!stream });
  put('clock', clock(t - (demo ? 5 * 3600000 : 0)));
  put('total', num(objects.length));
  show(target);
}
function playback(run) {
  playing = run;
  now = performance.now();
  $('play').replaceChildren(icon(run ? 'pause' : 'play'));
  $('play').setAttribute('aria-label', run ? 'Pause replay' : 'Play replay');
  dirty = true;
}
$('play').onclick = () => {
  if (seconds >= 180) seconds = 0;
  playback(!playing);
};
$('restart').onclick = () => {
  seconds = 0;
  select(25544);
  playback(true);
};
$('rate').onclick = () => {
  rate = rate === 10 ? 30 : rate === 30 ? 1 : 10;
  put('rate', rate + '×');
};
$('time').oninput = () => {
  playback(false);
  seconds = +$('time').value;
};
$('follow').onclick = () => {
  if (motion) scan = !scan;
  else follow = !follow;
  dirty = true;
};
$('center').onclick = () => {
  follow = true;
  dirty = true;
};
let drag;
$('sky').onpointerdown = (e) => {
  if (motion) {
    drag = { x: e.clientX, y: e.clientY };
    return;
  }
  $('sky').setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, aim };
};
function pan(a, e) {
  follow = false;
  aim = view(a, clamp(e, 0, 89.95));
  dirty = true;
}
$('sky').onpointermove = (e) => {
  if (!drag || motion || !drag.aim) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (Math.hypot(dx, dy) > 5 || drag.moved) {
    drag.moved = true;
    pan(drag.aim.az - Math.atan(dx / f) / DEG, drag.aim.el + Math.atan(dy / f) / DEG);
  }
};
$('sky').onpointercancel = () => (drag = null);
$('sky').onpointerup = (e) => {
  if (!drag) return;
  const tap = !drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8;
  drag = null;
  if (!tap) return;
  const hit = hits
    .map(([x, y, id, r]) => [
      r && Math.abs(x - e.offsetX) < r && Math.abs(y - e.offsetY) < 12
        ? 0
        : Math.hypot(x - e.offsetX, y - e.offsetY),
      id,
    ])
    .sort((a, b) => a[0] - b[0])[0];
  if (hit && hit[0] < 23) select(hit[1]);
  else if (motion) notice('Tap a marker to pin it. Turn off Point phone to drag.');
};
$('sky').onkeydown = (e) => {
  const a = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, 4], ArrowDown: [0, -4] }[e.key];
  if (a && !motion) {
    e.preventDefault();
    pan(aim.az + a[0], aim.el + a[1]);
  }
  if (e.code === 'Space' && demo) {
    e.preventDefault();
    $('play').click();
  }
};

function stopCamera() {
  cameraRequest++;
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  video.srcObject = null;
  video.hidden = true;
  press('camera', false);
  dirty = true;
}
$('camera').onclick = async () => {
  if (stream) {
    stopCamera();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia)
    return notice('Camera unavailable. Try a phone browser over HTTPS.');
  const key = ++cameraRequest;
  try {
    const media = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    if (key !== cameraRequest || document.hidden || demo) {
      media.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = media;
    video.srcObject = media;
    video.hidden = false;
    await video.play();
    if (key !== cameraRequest) return;
    press('camera', true);
    dirty = true;
    media.getVideoTracks()[0].onended = () => {
      if (key === cameraRequest) stopCamera();
    };
    if (!motion) notice('Camera preview only. Tap Point phone to sync the sky.');
  } catch {
    if (cameraRequest === key) {
      stopCamera();
      notice('Camera unavailable. You can still use the sky chart.');
    }
  }
};
function resetMotion() {
  motionRequest++;
  clearTimeout(motionWait);
  for (const type of ['deviceorientationabsolute', 'deviceorientation'])
    removeEventListener(type, orient);
  compass = null;
  motion = scan = false;
  press('motion', false);
  $('motion').lastElementChild.textContent = 'Point phone';
  aim = view(aim.az, clamp(aim.el, 0, 89.95));
  dirty = true;
}
function updateCompass() {
  if (!compass) return;
  const { alpha, beta, gamma } = compass;
  aim = sensorView(
    alpha,
    beta,
    gamma,
    screen.orientation?.angle ?? window.orientation ?? 0,
    declination + Number($('offset').value)
  );
  dirty = true;
}
function orient(e) {
  if (!Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return;
  const ios = Number.isFinite(e.webkitCompassHeading) && e.webkitCompassHeading >= 0;
  if (!ios && (!e.absolute || !Number.isFinite(e.alpha))) return;
  if (ios && e.webkitCompassAccuracy < 0) return;
  if (!motion) {
    follow = false;
    motion = scan = true;
    clearTimeout(motionWait);
    press('motion', true);
    $('motion').lastElementChild.textContent = 'Pointing';
    notice('Aim the back of your phone at the sky. Tap to pin.');
  }
  compass = { alpha: ios ? -e.webkitCompassHeading : e.alpha, beta: e.beta, gamma: e.gamma };
  updateCompass();
}
$('motion').onclick = async () => {
  if (motion || motionWait) {
    resetMotion();
    motionWait = null;
    return;
  }
  const api = window.DeviceOrientationEvent,
    key = ++motionRequest;
  try {
    if (!api || !isSecureContext) throw Error();
    if (api.requestPermission && (await api.requestPermission(true)) !== 'granted') throw Error();
    if (key !== motionRequest) return;
    for (const type of ['deviceorientationabsolute', 'deviceorientation'])
      addEventListener(type, orient);
    $('motion').lastElementChild.textContent = 'Connecting…';
    motionWait = setTimeout(() => {
      if (!motion) {
        resetMotion();
        motionWait = null;
        notice('No compass signal. Try a phone with motion enabled, or drag the sky.');
      }
    }, 4200);
  } catch {
    if (key === motionRequest)
      notice('Motion access unavailable. Drag the sky or select a satellite.');
  }
};
function adjust() {
  put('offsetValue', $('offset').value + '°');
  put('fovValue', $('fov').value + '°');
  updateCompass();
  dirty = true;
}
$('offset').oninput = $('fov').oninput = adjust;
$('resetAlign').onclick = () => {
  $('offset').value = 0;
  $('fov').value = 59;
  adjust();
};
function stopSensors() {
  stopCamera();
  resetMotion();
  motionWait = null;
}
function stopWorker() {
  clearTimeout(poll);
  worker?.terminate();
  worker = null;
  busy = false;
  liveSet = [];
  at = 0;
}
function request() {
  if (!worker || busy || document.hidden) return;
  busy = true;
  worker.postMessage(site);
}
function failed() {
  toReplay();
  notice('Could not load the live catalog. Reconnect and try My sky again.', 6500);
}
function setMode() {
  press('live', !demo);
  press('replay', demo);
  $('playback').hidden = !demo;
  $('sensors').hidden = demo;
  put('date', demo ? '17 DEC 2026' : 'LIVE');
  put('zone', demo ? 'EST' : 'UTC');
  put('siteName', site.name);
  put('listTitle', demo ? 'In this replay' : 'Nearest your aim');
  $('status').classList.remove('warn');
  objects = [];
  focus = null;
  lastList = 0;
  notice('');
  playback(false);
  dirty = true;
}
function toReplay() {
  stopWorker();
  stopSensors();
  demo = true;
  site = nyc;
  selected = 25544;
  seconds = 90;
  follow = true;
  setMode();
}
function explore(pos) {
  $('where').close();
  stopWorker();
  stopSensors();
  site = pos;
  demo = false;
  follow = false;
  selected = null;
  aim = view(0, 30);
  setMode();
  $('nearby').replaceChildren();
  hits = [];
  ctx.clearRect(0, 0, w, h);
  for (const id of ['catalog', 'lit', 'az', 'el', 'km', 'heading', 'guide', 'total', 'clock'])
    put(id, '');
  put('name', 'Calculating your sky…');
  put('status', 'Loading orbit data…');
  try {
    declination = magnet.model(new Date()).point([pos.lat, pos.lon]).decl || 0;
  } catch {
    declination = 0;
  }
  put(
    'magnetic',
    'Estimated magnetic correction applied: ' +
      declination.toFixed(1) +
      '°. Some phones already compensate. Use the offset to fine-tune the view.'
  );
  adjust();
  try {
    worker = new Worker('./worker.js');
    worker.onerror = failed;
    worker.onmessage = ({ data }) => {
      busy = false;
      if (data.error || !data.above.length) {
        failed();
        return;
      }
      const first = !at;
      liveSet = data.above;
      at = data.at;
      total = data.count;
      dirty = true;
      if (first)
        notice(
          age(at) >= 3
            ? 'Catalog is ' + age(at) + ' days old. Positions may have drifted.'
            : 'Drag to explore or tap Point phone to scan.'
        );
      poll = setTimeout(request, 1500);
    };
    request();
  } catch {
    failed();
  }
}
$('replay').onclick = toReplay;
$('live').onclick = $('place').onclick = () => openDialog('where');
const cities = [
  nyc,
  ...[
    ['Boston', 42.36, -71.06],
    ['Cape Town', -33.92, 18.42],
    ['Delhi', 28.61, 77.21],
    ['London', 51.51, -0.13],
    ['Los Angeles', 34.05, -118.24],
    ['Paris', 48.86, 2.35],
    ['São Paulo', -23.55, -46.63],
    ['Seattle', 47.61, -122.33],
    ['Singapore', 1.29, 103.85],
    ['Sydney', -33.87, 151.21],
    ['Tokyo', 35.68, 139.69],
  ].map(([name, lat, lon]) => ({ name, lat, lon })),
];
cities.forEach((c, i) => $('city').add(new Option(c.name, i)));
$('city').onchange = () => {
  if ($('city').value !== '') explore(cities[+$('city').value]);
};
$('manual').onsubmit = (e) => {
  e.preventDefault();
  explore({ lat: +$('lat').value, lon: +$('lon').value, name: 'Custom location' });
};
$('gps').onclick = () => {
  const attempt = dialogCount;
  const error = () => {
    put('gpsStatus', 'Location unavailable. Choose a city or enter coordinates below.');
    $('gps').disabled = false;
  };
  if (!navigator.geolocation) return error();
  $('gps').disabled = true;
  put('gpsStatus', 'Finding your location…');
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      if (attempt === dialogCount && $('where').open)
        explore({ lat: coords.latitude, lon: coords.longitude, name: 'My location' });
    },
    () => {
      if (attempt === dialogCount) error();
    },
    { timeout: 14000, maximumAge: 60000 }
  );
};
function openDialog(id) {
  dialogCount++;
  if (id === 'align') dirty = true;
  if (id === 'where') {
    $('city').value = '';
    $('gps').disabled = false;
    put('gpsStatus', '');
  }
  if (id === 'catalogue') {
    $('search').value = '';
    limit = 40;
    results();
    $('entries').scrollTop = 0;
  }
  if (id === 'help') {
    const desc = demo
      ? 'Seven sample orbits from CelesTrak, replayed over New York City on 17 December 2026.'
      : at
        ? num(total) +
          ' active satellites from CelesTrak, downloaded ' +
          new Date(at).toUTCString() +
          '. Selected orbit epoch ' +
          (focus?.row[2].slice(0, 16).replace('T', ' ') ?? 'unavailable') +
          ' UTC.'
        : 'Loading CelesTrak catalog.';
    put(
      'source',
      desc +
        ' SGP4 estimates each position. Older data can drift. Crowded views show a subset of markers.'
    );
  }
  if (playing) playback(false);
  $(id).showModal();
  $(id).scrollTop = 0;
}
for (const dialog of document.querySelectorAll('dialog')) {
  const close = $('close').content.firstElementChild.cloneNode(true);
  close.onclick = () => dialog.close();
  dialog.prepend(close);
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      dialog.close();
  });
}
document
  .querySelectorAll('[data-dialog]')
  .forEach((btn) => (btn.onclick = () => openDialog(btn.dataset.dialog)));
let installPrompt;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  $('prompt').hidden = false;
});
$('install').onclick = () => openDialog('getApp');
$('prompt').onclick = async () => {
  if (installPrompt) {
    await installPrompt.prompt();
    installPrompt = null;
    $('prompt').hidden = true;
  }
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopSensors();
    clearTimeout(poll);
    playback(false);
  } else {
    dirty = true;
    clearTimeout(poll);
    request();
  }
});
addEventListener('pagehide', stopSensors);
if ('serviceWorker' in navigator)
  navigator.serviceWorker
    .register('./sw.js')
    .catch(() => notice('Offline access is unavailable in this browser.'));
let lastDraw = 0;
function tick(ms) {
  if (playing) {
    seconds = Math.min(180, seconds + (Math.max(0, ms - now) * rate) / 1000);
    now = ms;
    if (seconds === 180) playback(false);
    dirty = true;
  }
  if ((dirty || (!demo && ms - lastDraw > 250)) && ms - lastDraw >= 30) {
    dirty = false;
    lastDraw = ms;
    draw();
  }
  requestAnimationFrame(tick);
}
setMode();
resize();
requestAnimationFrame(tick);
