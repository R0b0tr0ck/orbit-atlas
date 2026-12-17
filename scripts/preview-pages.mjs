import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
const root = '/' + JSON.parse(readFileSync('site.json', 'utf8')).repository + '/';
const types = new Map([
  ['index.html', 'text/html; charset=utf-8'],
  ['cesium.js', 'text/javascript; charset=utf-8'],
  ['catalog.js', 'text/javascript; charset=utf-8'],
  ['explorer.js', 'text/javascript; charset=utf-8'],
  ['cover.jpg', 'image/jpeg'],
]);
const skyTypes = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css',
  woff2: 'font/woff2',
  webmanifest: 'application/manifest+json',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  txt: 'text/plain',
  gz: 'application/gzip',
};
createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/' || url === root.slice(0, -1)) {
    res.writeHead(302, { location: root }).end();
    return;
  }
  if (url === root + 'sky') {
    res.writeHead(302, { location: root + 'sky/' }).end();
    return;
  }
  const file = url === root + 'sky/' ? 'sky/index.html' : url.slice(root.length) || 'index.html';
  const type =
    types.get(file) ?? (/^sky\/[a-z0-9-]+\.[a-z0-9]+$/.test(file) && skyTypes[file.split('.').pop()]);
  if (!url.startsWith(root) || typeof type !== 'string') {
    res.writeHead(404).end();
    return;
  }
  try {
    const data = await readFile('docs/' + file);
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(data);
  } catch {
    res.writeHead(404).end('Run npm run pages first.');
  }
}).listen(4393, '127.0.0.1', () => console.log('http://127.0.0.1:4393' + root));
