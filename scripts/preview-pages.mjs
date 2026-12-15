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
createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/' || url === root.slice(0, -1)) {
    res.writeHead(302, { location: root }).end();
    return;
  }
  const file = url.slice(root.length) || 'index.html';
  if (!url.startsWith(root) || !types.has(file)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const data = await readFile('docs/' + file);
    res.writeHead(200, { 'content-type': types.get(file), 'cache-control': 'no-store' }).end(data);
  } catch {
    res.writeHead(404).end('Run npm run pages first.');
  }
}).listen(4393, '127.0.0.1', () => console.log('http://127.0.0.1:4393' + root));
