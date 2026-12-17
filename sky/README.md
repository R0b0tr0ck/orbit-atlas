# Sky View

[Open Sky View](https://r0b0tr0ck.github.io/orbit-atlas/sky/) · [Report a problem](https://github.com/R0b0tr0ck/orbit-atlas/issues/new?template=feedback.yml)

[![Sky View following the ISS over an illustrated New York skyline](../docs/sky/preview.jpg)](https://r0b0tr0ck.github.io/orbit-atlas/sky/)

Sky View is the ground-level companion to [Orbit Atlas](https://r0b0tr0ck.github.io/orbit-atlas/). It runs in a mobile browser and can be installed on the home screen. Try the replay on a desktop with a mouse or keyboard.

## Take a look

1. **Replay** opens at 06:06 EST on 17 December 2026 in New York City. Tap the circular arrow to replay three minutes at 10×. Watch the International Space Station pass from shadow into sunlight at about 06:05:14. The solid gold line traces the previous 90 seconds. The dashed line predicts the next 90 seconds.
2. **Drag** or use the arrow keys to pan. Tap a dot or use **Satellites** to select by name or NORAD number. A hollow marker means the satellite is in Earth's shadow. **Follow** keeps your target centered. Space toggles playback when the chart has focus.
3. **My sky** uses the device clock in UTC. Select a city, enter coordinates in decimal degrees or allow one location fix. The list covers active objects predicted above a level horizon. A subset gets labels to keep the chart readable.
4. **Point phone** uses a compatible device's compass and tilt. Point the rear camera toward the sky. Scan selects the nearest predicted direction. Tap a marker to pin a target and follow the guidance to it. Toggle **Camera** separately to put the chart over a local preview. Use the sliders to correct heading and approximate horizontal field of view. Dragging works when motion access is unavailable.
5. **Install** opens a QR code and platform instructions. In Safari on iPhone, use Share → Add to Home Screen, enable Open as Web App if offered and tap Add. In Chrome on Android, use the menu to install or add to the home screen. The cache is scoped to the `sky/` directory.

If you try it outdoors, please [share feedback](https://github.com/R0b0tr0ck/orbit-atlas/issues/new?template=feedback.yml) with the phone model, browser and whether the heading looked right. Leave exact coordinates out of public reports.

## How it works

- The replay uses seven saved element sets from the globe's December 2026 archive. It stays reproducible when the live snapshot changes. The skyline and stars are illustrative.
- My sky uses a separate [CelesTrak active satellite catalog](https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=csv). These are orbital elements. An update to the clock advances the model without downloading new elements. The app displays the snapshot date, the selected epoch under Info and a warning for older data. Predictions drift, especially after maneuvers.
- A web worker propagates the catalog with satellite.js SGP4 roughly every 1.5 seconds. It rotates each position from the TEME frame into Earth-fixed coordinates and computes azimuth, elevation and slant range at the observer's latitude and longitude at sea level. The selected satellite and its track are propagated separately for smooth motion. The Sun–Earth–satellite geometry estimates how much sunlight reaches the satellite.
- The renderer projects local east, north and up directions onto a perspective view. It uses the rear camera axis, screen orientation and a magnetic declination estimate from the World Magnetic Model. Phones differ in compass reference, calibration and lens geometry. Labels are estimates. Proximity to the reticle is angular proximity, not a confirmed identification.
- Sunlight on a spacecraft does not guarantee naked-eye visibility. Brightness, clouds, daylight, terrain and obstructions matter. This is an educational demo.

## Privacy and offline use

Opening Replay requests no permissions. Location, orientation and camera frames stay on the device. The app requests no audio, stores no location history and stops camera tracks when hidden or when returning to Replay. GitHub Pages serves static assets. There is no application backend or analytics. After the first successful cache fill, the shell, replay and last saved catalog are available offline in supported browsers.

## Build and refresh

Run from the repository root with Node 22.12 or later.

```sh
npm ci
npm run sky
npm test
npm run preview:pages
```

Open [the local preview](http://127.0.0.1:4393/orbit-atlas/sky/). Phone sensors need a secure context. For physical phone tests use the published HTTPS URL. Each build writes to `docs/sky/` and leaves the Cesium site untouched.

The catalog is a snapshot with a manual refresh command. To publish a newer copy, run `npm run sky:refresh`, then `npm run sky` and `npm test`. Review and commit the resulting files in `docs/sky/`. The refresh script keeps recent downloads for at least 2.1 hours and rejects incomplete or outdated input. There is no need to refresh for local development.

The reproducible pass lives in `data/replay.json`. See `src/sky.js` for the coordinate transforms, `src/worker.js` for the catalog loop, `src/render.js` for the sky chart and `src/app.js` for the controls and permissions. [Third-party notices](../docs/sky/licenses.txt) accompany the deployed app.
