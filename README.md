# Orbit Atlas

**[Explore the globe](https://r0b0tr0ck.github.io/orbit-atlas/) · [Start the 37-second tour](https://r0b0tr0ck.github.io/orbit-atlas/?tour) · [Share feedback](https://github.com/R0b0tr0ck/orbit-atlas/issues/new?template=feedback.yml)**

[![Orbit Atlas showing satellites around Earth](docs/cover.jpg)](https://r0b0tr0ck.github.io/orbit-atlas/)

Explore 19,801 satellites and another 12,644 orbital objects in a CesiumJS globe. Compare the scale of Starlink and GPS, follow the International Space Station, or widen a simulated sensor cone until the outer rays pass Earth's horizon.

The app runs SGP4 in your browser using a saved December 2026 catalog. Its positions are estimates. The initial view shows the ISS above North America at 18:19 UTC on 14 December so the opening shot is repeatable. The sensor is hypothetical.

## Sky View for phones

[Open Sky View](https://r0b0tr0ck.github.io/orbit-atlas/sky/) to replay an ISS pass and explore the sky above your own location. The installable web app has optional compass and camera modes. [How it works and how to run it](sky/README.md).

## Try it

Open the globe in a current browser with WebGL 2 enabled. No account is required to explore. To run offline, use the single-file build described below.

- Choose **Play tour** for the guided flight. Ending it restores your previous filters, time and camera.
- Drag to rotate, scroll or pinch to zoom, and click a point to select it. Select **Locate** to frame it once or **Follow** to keep it in view. Dragging releases Follow. On narrow screens, open **Catalog** or the selected object's name to show its panel.
- Search the full catalog with `/`. Try `25544`, `Hubble` or `Landsat 9`. The matching layer will turn on when you select a hidden result.
- Pause with the clock button, drag the 24-hour timeline or reverse time. **Now** uses the device clock with the saved orbital data. The clock can run far beyond the useful life of the data. Use **Now** with care when the snapshot is old.
- Use the arrow keys to rotate, `+` or `-` to zoom, `H` for the home view, and Escape to close a selection. Space pauses playback when the globe has focus.
- Select **Debris & unclassified** and **Rocket bodies** to include all objects with usable elements. The count reflects objects matching the filters, including objects behind Earth.

## Three experiments

### 1. Why do GPS satellites look so far away?

Select **Starlink**, then **GPS**, from the group menu. The camera pulls back automatically. Low orbits hug the limb of the globe. GPS spacecraft sit several Earth radii from its center. The distances use a common scale and the dots are enlarged for legibility. Toggle the inactive and unknown layers off to explore the active subset.

### 2. Why are there two paths?

Search for **25544**, enable both lines, and try 100×. The gold curve shows positions along the orbit in a common space frame. The dashed line shows the point on Earth's surface beneath each position at its own time. Earth rotates between samples. Compare **Earth-fixed** with **Space-fixed** after releasing Follow. Space-fixed holds the viewing direction relative to the approximate orbital frame.

### 3. How much of Earth could a sensor see?

Pause on the ISS. Turn on **Simulated sensor**. Increase the half-angle from 20° to 45° and then 89°. The half-angle measures the angle between the centerline and one side of the cone. At the geometric horizon, further widening sends rays past Earth. The estimate in the panel averages two perpendicular surface spans on a sphere of radius 6,371 km. The boundary itself uses the WGS84 ellipsoid.

This is a hypothetical Earth-pointing instrument. The model omits actual attitude and boresight, clouds, atmosphere, mountains and buildings. The surface is a textured ellipsoid. It cannot resolve local terrain occlusion or individual structures.

## Feedback

**Which view helped you understand something new, and what would you change?** Use the Feedback button in the globe to [open a public GitHub issue](https://github.com/R0b0tr0ck/orbit-atlas/issues/new?template=feedback.yml). Posting requires a GitHub account. You can also [browse previous reports](https://github.com/R0b0tr0ck/orbit-atlas/issues). For display problems, a browser name and the view you were exploring are helpful. Please leave out personal or confidential details.

## Preview and update the website

The checked-in `docs/` directory contains the static web build. To preview the supplied site with Node.js 22 or newer, run `npm run preview:pages` and open [the local project page](http://127.0.0.1:4393/orbit-atlas/). No install is needed for that preview.

After editing the source, run `npm ci` once and then `npm run pages`. The latter tests the orbital calculations and rebuilds the portable HTML and the site in `docs/`. The website loads Cesium, the orbital catalog and the application separately, so the browser can cache each asset. All site assets use paths relative to the project folder.

For [GitHub Pages branch deployment](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site), use the `main` branch and the `/docs` folder. The repository’s Issues feature must be enabled for the public feedback form. After a change, commit the updated `docs/` alongside its source. The data refresh is manual. If the owner or repository changes, edit `site.json` and the links in this README, then run `npm run pages` again.

## Rebuild the portable HTML

Use Node.js 22 or newer with npm. The first command installs the locked dependencies from the npm registry. Subsequent tests and builds use the local snapshot.

```sh
npm ci
npm test
npm run build
npm run preview
```

Open [the local preview](http://127.0.0.1:4391/). The build creates `dist/Orbit Atlas.html`. The preview serves the same single file. Add `?tour` to the URL to start with the presentation. Stop the server with Control-C.

To obtain newer elements, run `npm run refresh` with an internet connection and curl available. The updater reuses the saved snapshot for at least 2.1 hours and catalog metadata for a day. It retains the newest eligible record for each catalog number and rejects incomplete feeds before replacing the snapshot. Please keep these cache limits when experimenting. The base of the initial presentation is chosen near the snapshot. Orbits, counts and camera composition will change after a refresh.

## Render a movie

Install FFmpeg with libx264 and run `npm run film`. Open [the local film renderer](http://127.0.0.1:4392/?studio), then press **Render 37-second film locally** once. Leave the tab open until the renderer displays the saved path. The exporter steps the same Cesium scene through 888 frames, adds captions and credits, and encodes a silent 1920 × 1080 H.264 MP4 at 24 fps. The server accepts the rendered frames only from its own local page. Each run creates its own folder under `frames/` and an MP4 in `dist/`. Allow about 1 GB of free space. Stop the server with Control-C after export.

## How the code works

| File | What to look for |
| --- | --- |
| `scripts/refresh.mjs` | Combines the feeds by numeric NORAD ID. Six-digit IDs are retained. |
| `src/dynamics.js` | Converts each record into a satellite.js satellite record, propagates it with SGP4 and computes the illuminated side and sensor footprint. |
| `src/worker.js`, `src/bank.js` | Background workers propagate the catalog at three-minute intervals and cache nearby states for smooth seeking. |
| `src/render.js` | Cesium Scene, WGS84 geometry, custom day/night material, WebGL point buffers, picking, Earth occlusion and projected overlays. |
| `src/app.js` | Filters, inspector, camera, simulation clock, tour choreography and deterministic frame stepping. Look for `stageTour` to change camera moves. |
| `src/shell.html`, `src/theme.css` | Layout, typography, responsive panels and on-screen credits. |
| `scripts/build.mjs` | Bundles the runtime, catalog and images into the portable HTML. |
| `scripts/film.mjs`, `scripts/composite.js` | Optional loopback-only film renderer, caption layout and FFmpeg encoding. |
| `tests/orbits.test.mjs` | Reference vectors, catalog integrity, coordinate rotation, interpolation and sensor tests. |

**From a record to a pixel.** A GP element set describes an orbit at a reference time called its epoch. SGP4 estimates a position and velocity at the time on the clock. Its position uses the TEME coordinate frame and kilometers. A rotation by Greenwich mean sidereal time approximates Earth-fixed coordinates. The renderer converts kilometers to meters for Cesium. The inspector reports geodetic latitude and height above WGS84, along with inertial speed. This simplified frame transformation omits polar motion and precise Earth orientation corrections.

**Why motion stays smooth.** For the general population, cubic Hermite interpolation uses both positions and velocities between worker samples. The selected object is propagated directly and its marker replaces the interpolated position. The GPU receives a batch of points with colors determined by orbit class. The in-app speed setting is a target. Very high speeds may slow on devices that cannot compute new sample sets quickly enough.

**Reference checks.** The tests use the Vanguard case in [Vallado et al., AIAA 2006-6753](https://celestrak.org/publications/AIAA/2006-6753/) at the epoch and 360 minutes later, with [the published verification vectors](https://raw.githubusercontent.com/brandon-rhodes/python-sgp4/master/sgp4/tcppver.out). For the bundled snapshot, the three-minute interpolation test compared 32,445 objects with direct SGP4 results at the same midpoint. The 95th percentile difference was 30.8 m and the maximum was 109.2 m. This quantifies interpolation error for that sample. Errors relative to an actual spacecraft may be much larger.

## Snapshot and coverage

The snapshot was assembled **15 December 2026 at 03:01:18 UTC**. It contains 32,445 unique objects out of 35,727 on-orbit catalog entries. Of the 3,282 omitted entries, 3,281 lacked a matching eligible orbit and one failed the propagation check. Eligibility requires a usable epoch within 30 days of the snapshot. Coverage is limited to published orbital records, and the snapshot can include historical or uncertain status labels. This educational model is unsuitable for operations or collision assessment.

| Layer | Count | Starts visible |
| --- | ---: | --- |
| Active satellites, including reserves and standby | 16,953 | Yes |
| Inactive satellites | 1,440 | Yes |
| Satellites with unknown status | 1,408 | Yes |
| Debris and unclassified objects | 10,423 | No |
| Rocket bodies | 2,221 | No |

The named groups use catalog name matching. The GPS group can include spares and inactive hardware. The number of dots does not establish service availability. A maneuver or reentry after the epoch may invalidate an estimate. General filters continue counting catalog matches at distant times even when propagation of an individual object fails.

**Basic orbital data courtesy of USSPACECOM via [Space-Track.org](https://www.space-track.org/documentation).** Catalog metadata comes from [CelesTrak SATCAT](https://celestrak.org/pub/satcat.csv). The selected element sets consist of 16,422 from [CelesTrak GP](https://celestrak.org/NORAD/elements/), 15,841 from [IAU CPS SatChecker](https://satchecker.readthedocs.io/en/latest/tools_data_access.html) and 182 supplementary Space-Track records from [Above Us](https://aboveus.space/en/api/). The latter are saved fallback data only. Refreshing uses CelesTrak and SatChecker and ages out old fallback records. The inspector’s orbital record names the selected source and epoch.

Earth imagery uses [NASA Blue Marble](https://science.nasa.gov/earth/earth-observatory/collections/blue-marble/) and night lights from the [three-globe examples](https://app.unpkg.com/three-globe@2.19.1/files/example/img). The lighting is modeled and the background stars are decorative. CesiumJS, satellite.js, fflate, Lucide, Manrope and IBM Plex Mono notices are embedded in the About dialog. Keep the source credits when sharing.
