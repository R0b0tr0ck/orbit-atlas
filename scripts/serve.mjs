import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
createServer((req, res) => {
  if (!['/', '/index.html', '/Orbit%20Atlas.html'].includes(req.url.split('?')[0])) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  createReadStream('dist/Orbit Atlas.html')
    .on('error', () => res.end('Run npm run build first.'))
    .pipe(res);
}).listen(4391, '127.0.0.1', () => console.log('Orbit Atlas at http://127.0.0.1:4391/'));
