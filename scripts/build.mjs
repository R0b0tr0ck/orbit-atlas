import { build } from 'esbuild';
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
const utf = (f) => read(f, 'utf8'),
  b64 = (f) => read(f).toString('base64');
const orbit = JSON.parse(gunzipSync(read('inputs/orbits.json.gz')));
orbit.total = orbit.metadata.length;
delete orbit.metadata;
const pack = async (entry) =>
  (
    await build({
      entryPoints: [entry],
      format: 'iife',
      bundle: true,
      write: false,
      target: 'es2022',
      minify: true,
      legalComments: 'inline',
    })
  ).outputFiles[0].text;
const worker = await pack('src/worker.js'),
  main = await pack('src/app.js');
const icons = {};
function icon(name) {
  if (!/^[a-z0-9-]+$/.test(name)) throw Error(name);
  return (icons[name] ??= utf('node_modules/lucide-static/icons/' + name + '.svg')
    .replace(/^[^<]*<!--.*?-->/, '')
    .replace(/<svg/, '<svg aria-hidden="true"')
    .replace('stroke-width="2"', 'stroke-width="1.7"')
    .replace(/\s+/g, ' ')
    .trim());
}
const site = JSON.parse(utf('site.json'));
for (const key of ['owner', 'repository']) {
  if (!/^[a-zA-Z0-9_.-]+$/.test(site[key])) throw new Error('Invalid site configuration');
}
const host = 'https://' + site.owner.toLowerCase() + '.github.io/' + site.repository + '/';
const repo = 'https://github.com/' + site.owner + '/' + site.repository;
let doc = utf('src/shell.html')
  .replaceAll('REPO_URL', repo)
  .replace('/*CSS*/', () => utf('src/theme.css'))
  .replace(/\{i:([-\w]+)\}/g, (_, key) => icon(key));
for (const name of 'play pause arrow-left arrow-right x check info plus minus search radio orbit globe satellite scan-eye panel-left maximize shrink crosshair rotate-ccw'.split(
  ' '
))
  icon(name);
doc = doc
  .replaceAll(
    'FONT_MAIN',
    b64('node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2')
  )
  .replaceAll(
    'FONT_CODE',
    b64('node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2')
  );
const payload = {
  worker,
  icons,
  orbits: gzipSync(JSON.stringify(orbit), { level: 8 }).toString('base64'),
  day: 'data:image/jpeg;base64,' + b64('inputs/day.jpg'),
  night: 'data:image/jpeg;base64,' + b64('inputs/night.jpg'),
};
const licenses = [
  'cesium/LICENSE.md',
  'cesium/ThirdParty.json',
  'satellite.js/LICENSE.md',
  'fflate/LICENSE',
  'lucide-static/LICENSE',
  '@fontsource-variable/manrope/LICENSE',
  '@fontsource/ibm-plex-mono/LICENSE',
]
  .map((file) => file + '\n' + utf('node_modules/' + file))
  .join('\n\n');
const engine = utf('node_modules/cesium/Build/Cesium/Cesium.js');
const packed = JSON.stringify(payload).replaceAll('<', '\\u003c');
doc = doc.replace('/*LICENSES*/', () => licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;'));
if (process.argv.includes('--pages')) {
  mkdirSync('docs', { recursive: true });
  const page = doc
    .replace('<!-- PREVIEW_METADATA -->', () =>
      [
        '<meta name="description" content="Explore satellite constellations, follow the ISS and test a simulated sensor on an interactive CesiumJS globe.">',
        '<link rel="canonical" href="' + host + '">',
        '<meta property="og:type" content="website">',
        '<meta property="og:title" content="Orbit Atlas | What’s orbiting Earth?">',
        '<meta property="og:description" content="Fly from Starlink to GPS, then follow the ISS and explore how Earth’s horizon limits a sensor’s view.">',
        '<meta property="og:image" content="' + host + 'cover.jpg">',
        '<meta property="og:image:alt" content="Orbit Atlas showing thousands of satellites above the Americas.">',
        '<meta property="og:url" content="' + host + '">',
        '<meta name="twitter:card" content="summary_large_image">',
      ].join('\n    ')
    )
    .replace(/<script>\s*\/\*ENGINE\*\/\s*<\/script>/, '<script defer src="./cesium.js"></script>')
    .replace(
      /<script>\s*window\.ATLAS\s*=\s*\/\*DATA\*\/;\s*<\/script>/,
      '<script defer src="./catalog.js"></script>'
    )
    .replace(/<script>\s*\/\*APP\*\/\s*<\/script>/, '<script defer src="./explorer.js"></script>');
  if (
    !page.includes('id="feedbackButton"') ||
    ['cesium', 'catalog', 'explorer'].some((name) => !page.includes('src="./' + name + '.js"'))
  )
    throw Error('The template did not include all Pages resources.');
  write('docs/.nojekyll', '');
  write('docs/cover.jpg', read('inputs/cover.jpg'));
  write('docs/index.html', page);
  write('docs/cesium.js', engine);
  write('docs/catalog.js', 'window.ATLAS=' + packed + ';');
  write('docs/explorer.js', main);
  console.log('Prepared static site in docs for', host);
}
doc = doc
  .replace('/*ENGINE*/', () => engine)
  .replace('/*DATA*/', () => packed)
  .replace('/*APP*/', () => main.replaceAll('</script', '<\\/script'));
mkdirSync('dist', { recursive: true });
write('dist/Orbit Atlas.html', doc);
console.log(
  'Built Orbit Atlas with',
  orbit.rows.length,
  'objects in',
  Math.round(Buffer.byteLength(doc) / 1024),
  'KiB'
);
