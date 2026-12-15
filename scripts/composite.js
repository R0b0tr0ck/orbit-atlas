// The same Cesium scene, point cloud and ground track drawn by the interactive tour.
// Offline stepper keeps exact 1/24 second increments even when the browser is busy.
(async () => {
  const el = (id) => document.getElementById(id),
    canvas = document.createElement('canvas');
  canvas.width = 1920;
  canvas.height = 1080;
  canvas.style.cssText =
    'width:min(100%,150vh);display:block;margin:auto;max-height:85vh;object-fit:contain';
  const status = document.createElement('button');
  status.style.cssText = 'margin:12px auto;padding:12px 25px;background:#294b67;display:flex';
  status.disabled = true;
  status.textContent = 'Preparing film…';
  document.body.append(status, canvas);
  const g = canvas.getContext('2d', { alpha: false });
  g.scale(1.5, 1.5);
  await Promise.all([
    document.fonts.load('700 48px Manrope'),
    document.fonts.load('500 20px Manrope'),
    document.fonts.load('500 14px Plex'),
  ]);
  while (!window.studio?.state.ready) await new Promise((r) => requestAnimationFrame(r));
  const bg = g.createRadialGradient(760, 321, 1, 740, 360, 820);
  bg.addColorStop(0, '#112a43');
  bg.addColorStop(0.52, '#070f21');
  bg.addColorStop(1, '#020510');
  const shade = g.createLinearGradient(0, 407, 0, 720);
  shade.addColorStop(0, '#02061000');
  shade.addColorStop(1, '#020611f8');
  const side = g.createRadialGradient(226, 620, 0, 239, 625, 535);
  side.addColorStop(0, '#040910ba');
  side.addColorStop(1, '#03071300');
  const txt = (v, x, y, size, c, mono = false, weight = 500) => {
    g.fillStyle = c;
    g.font = weight + ' ' + size + 'px ' + (mono ? 'Plex' : 'Manrope');
    g.fillText(v, x, y);
  };
  const lines = [
    [
      'Each dot is a satellite. A published orbit and a clock',
      'give us an estimate of its position.',
    ],
    ['Thousands of satellites in one constellation', 'form a thin layer around Earth.'],
    ['About 20,200 km above Earth, GPS satellites', 'complete two orbits in roughly a day.'],
    ['Now add rocket bodies, debris and objects that', 'have yet to be classified.'],
    ['Gold marks the ISS orbit. The dotted line traces', 'its path over the rotating Earth.'],
    [
      'As this simulated cone widens, Earth’s curvature',
      'limits the footprint. Terrain is excluded.',
    ],
  ];
  const clamp = (x) => Math.max(0, Math.min(1, x));
  async function shot(f) {
    const s = f / 24,
      k = Math.min(5, Math.floor(s / 6));
    await studio.shot(s);
    const { visibleCount, time, settings } = studio.state;
    g.fillStyle = bg;
    g.fillRect(0, 0, 1280, 720);
    g.drawImage(el('stars'), 0, 0, 1560, 720);
    const r = settings.radius * 720;
    if (settings.tilt < 0.05) {
      g.save();
      g.globalAlpha = clamp(1 - 20 * settings.tilt);
      const halo = g.createRadialGradient(780, 360, r - 1, 780, 360, r + 67);
      halo.addColorStop(0, '#78c9ffa0');
      halo.addColorStop(0.06, '#398eff60');
      halo.addColorStop(0.29, '#306cff29');
      halo.addColorStop(1, '#2853e000');
      g.fillStyle = halo;
      g.fillRect(0, 0, 1280, 720);
      g.restore();
    }
    for (const id of ['scene', 'marks']) g.drawImage(el(id), 0, 0, 1560, 720);
    for (const fill of [shade, side]) {
      g.fillStyle = fill;
      g.fillRect(0, 0, 1280, 720);
    }
    g.save();
    g.shadowColor = '#010717';
    g.shadowBlur = 8;
    g.translate(73, 57);
    g.strokeStyle = '#dbf6ff';
    g.lineWidth = 1.9;
    g.beginPath();
    g.arc(0, 0, 13, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = '#69ede8';
    g.beginPath();
    g.ellipse(0, 0, 22, 7, -0.67, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.fillStyle = '#66fff1';
    g.arc(14, -11, 3, 0, Math.PI * 2);
    g.fill();
    txt('Orbit Atlas', 33, 8, 23, '#f5fbff', false, 700);
    g.restore();
    g.save();
    g.textAlign = 'right';
    g.shadowColor = '#000';
    g.shadowBlur = 8;
    txt(
      'SIMULATION   /   ' + new Date(time).toISOString().slice(0, 19).replace('T', '   ') + ' UTC',
      1222,
      61,
      14,
      '#def4ff',
      true
    );
    g.restore();
    g.save();
    const phase = s - 6 * k,
      opacity = clamp(Math.min(k === 0 ? 1 : phase * 3.5, ((k === 5 ? 7 : 6) - phase) * 3.45));
    g.globalAlpha = opacity;
    g.translate(0, (1 - opacity) * 9);
    g.shadowBlur = 8;
    g.shadowColor = '#020711';
    g.letterSpacing = '1.5px';
    txt(
      '0' +
        (k + 1) +
        '  /  06    ' +
        visibleCount.toLocaleString('en-US') +
        (k < 3 ? ' SATELLITES' : ' OBJECTS'),
      59,
      489,
      15,
      '#78ece6',
      true
    );
    g.letterSpacing = '-1.65px';
    txt(el('tourTitle').textContent, 56, 550, 47, '#f1f7ff', false, 750);
    g.letterSpacing = '0px';
    lines[k].forEach((a, i) => txt(a, 59, 594 + 30 * i, 21, '#e4f0ff'));
    g.restore();
    txt(
      'Orbital data courtesy of USSPACECOM via Space-Track.org   /   CelesTrak   /   IAU CPS SatChecker',
      59,
      680,
      12,
      '#a6bbd2'
    );
    g.textAlign = 'right';
    txt('CESIUMJS   +   SATELLITE.JS', 1220, 680, 12, '#a6bbd2', true);
    g.textAlign = 'left';
    for (let j = 0; j < 6; j++) {
      const x = 59 + 194 * j;
      g.fillStyle = '#63819750';
      g.fillRect(x, 699, 185, 2.5);
      g.fillStyle = '#71f3e1';
      g.fillRect(x, 699, 185 * clamp((s - 6 * j) / (j === 5 ? 7 : 6)), 2.5);
    }
  }
  const post = async (id, body) => {
    const response = await fetch(endpoint + id, { method: 'POST', body });
    if (!response.ok) throw Error('Export failed at ' + id);
    return response.text();
  };
  async function output(i) {
    await shot(i);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.97));
    await post(i, blob);
  }
  await shot(1);
  status.textContent = 'Render 37-second film locally';
  status.disabled = false;
  status.onclick = async () => {
    status.disabled = true;
    try {
      for (let i = 0; i < 888; i++) {
        if (i % 6 === 0) status.textContent = 'Rendering frame ' + (i + 1) + ' of 888';
        await output(i);
      }
      status.textContent = 'Encoding MP4…';
      status.textContent = 'Saved ' + (await post('encode'));
    } catch (e) {
      status.textContent = e.message;
    }
  };
})().catch((e) => document.body.prepend(document.createTextNode(e.message)));
