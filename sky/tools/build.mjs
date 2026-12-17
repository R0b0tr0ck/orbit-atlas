import { build } from 'esbuild';
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import QRCode from 'qrcode';
import { Resvg } from '@resvg/resvg-js';

const dir = 'docs/sky/',
  txt = (p) => read(p, 'utf8'),
  { owner, repository } = JSON.parse(txt('site.json'));
mkdirSync(dir, { recursive: true });
const files = ['orbits.gz'];
function output(name, data) {
  write(dir + name, data);
  files.push(name);
}
const url = 'https://' + owner.toLowerCase() + '.github.io/' + repository + '/sky/';
const html = txt('sky/src/index.html')
  .replaceAll('{{URL}}', url)
  .replace(/\{\{([a-z-]+)\}\}/g, (_, name) =>
    txt('node_modules/lucide-static/icons/' + name + '.svg').replace(
      '<svg',
      '<svg aria-hidden="true"'
    )
  );
output('index.html', html);
output('style.css', txt('sky/src/style.css'));
output(
  'manrope.woff2',
  read('node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2')
);
output(
  'mono.woff2',
  read('node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2')
);
output(
  'licenses.txt',
  [
    'satellite.js',
    'lucide-static',
    'fflate',
    'geomagnetism',
    '@fontsource-variable/manrope',
    '@fontsource/ibm-plex-mono',
  ]
    .map(
      (name) =>
        name +
        '\n' +
        txt('node_modules/' + name + '/LICENSE' + (name === 'satellite.js' ? '.md' : ''))
    )
    .join('\n\n')
    .replace(/\r/g, '')
    .replace(/[ \t]+$/gm, '')
    .trimEnd() + '\n'
);
for (const name of ['app', 'worker']) {
  const result = await build({
    entryPoints: ['sky/src/' + name + '.js'],
    bundle: true,
    format: 'iife',
    target: 'es2022',
    minify: true,
    legalComments: 'inline',
    write: false,
  });
  output(name + '.js', result.outputFiles[0].contents);
}
const mark = txt('sky/src/mark.svg');
output('mark.svg', mark);
const tile =
  '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#081222"/><g transform="translate(12 12) scale(.76)">' +
  mark +
  '</g></svg>';
const icons = [];
for (const width of [180, 192, 512]) {
  const src = width === 180 ? 'apple.png' : 'icon-' + width + '.png';
  output(src, new Resvg(tile, { fitTo: { mode: 'width', value: width } }).render().asPng());
  if (width !== 180)
    icons.push({ src, sizes: width + 'x' + width, type: 'image/png', purpose: 'any maskable' });
}
output(
  'manifest.webmanifest',
  JSON.stringify(
    {
      name: 'Sky View · Orbit Atlas',
      short_name: 'Sky View',
      description: 'Point your phone at the sky to explore predicted satellite positions.',
      id: './',
      scope: './',
      start_url: './',
      display: 'standalone',
      background_color: '#081222',
      theme_color: '#081222',
      icons,
    },
    null,
    2
  ) + '\n'
);
output('qr.svg', await QRCode.toString(url, { type: 'svg', margin: 3, color: { dark: '#081222' } }));
const logic = txt('sky/src/sw.js');
const hash = createHash('sha256').update(logic);
for (const file of files) hash.update(file).update(read(dir + file));
write(
  dir + 'sw.js',
  'const VERSION="' +
    hash.digest('hex').slice(0, 16) +
    '", FILES=' +
    JSON.stringify(files) +
    ';\n' +
    logic
);
console.log('Built', url);
