// Optional standalone video exporter. Only the local film page can submit its frames.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
const key = randomUUID(),
  origin = 'http://127.0.0.1:4392';
const directory = 'frames/' + key;
mkdirSync(directory, { recursive: true });
const doc = readFileSync('dist/Orbit Atlas.html', 'utf8')
  .replace(/<canvas\s+id="scene"/, '<canvas data-film="true" id="scene"')
  .replace(
    '</head>',
    '<style>#world{width:1560px;height:720px}#app{position:absolute;left:-200vw}</style></head>'
  )
  .replace(
    /<\/body>(?=\s*<\/html>\s*$)/,
    () =>
      '<script>const endpoint="/' +
      key +
      '/";\n' +
      readFileSync('scripts/composite.js', 'utf8') +
      '</script></body>'
  );
if (!doc.includes('data-film="true"') || !doc.includes('const endpoint="/' + key))
  throw new Error('The film template did not match the current build.');
let finished = false;
const frame = (f) => directory + '/' + String(f).padStart(4, '0') + '.jpg';
const port = createServer(async (req, res) => {
  const reply = (status, body = '') => {
    res.writeHead(status, { 'Content-Type': 'text/plain' });
    res.end(body);
  };
  if (req.headers.host !== '127.0.0.1:4392') return reply(404);
  if (req.url === '/?studio' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(doc);
    return;
  }
  if (req.method !== 'POST' || req.headers.origin !== origin || !req.url.startsWith('/' + key + '/'))
    return reply(404);
  const suffix = req.url.split('/')[2];
  if (suffix === 'encode' && !finished) {
    if (!Array.from({ length: 888 }, (_, i) => existsSync(frame(i))).every(Boolean))
      return reply(400, 'Missing frame');
    finished = true;
    const output = 'dist/Orbit Atlas - ' + key.slice(0, 6) + '.mp4';
    console.log('Encoding ' + output);
    const job = spawn(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-framerate',
        '24',
        '-i',
        directory + '/%04d.jpg',
        '-frames:v',
        '888',
        '-vf',
        'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '16',
        '-movflags',
        '+faststart',
        output,
      ],
      { stdio: 'inherit' }
    );
    job.on('error', () => reply(500, 'Install ffmpeg and encode the frame sequence.'));
    job.on('close', (code) => {
      console.log('Encoder exited', code);
      if (!res.writableEnded) reply(code ? 500 : 200, output);
    });
    return;
  }
  if (
    finished ||
    !/^\d{1,3}$/.test(suffix) ||
    +suffix >= 888 ||
    req.headers['content-type'] !== 'image/jpeg' ||
    !(+req.headers['content-length'] < 2500000)
  )
    return reply(400);
  const parts = [];
  for await (const part of req) parts.push(part);
  const buf = Buffer.concat(parts);
  if (buf[0] !== 255 || buf[1] !== 216) return reply(400);
  writeFileSync(frame(+suffix), buf);
  if (+suffix % 96 === 0) console.log('Frame', suffix);
  reply(200);
});
port.listen(4392, '127.0.0.1', () => console.log(origin + '/?studio', directory));
