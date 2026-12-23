// Kleiner Testserver: liefert dist/ wie GitHub Pages unter einem Unterpfad aus.
// Aufruf: node scripts/serve.mjs [port] [pfad] [ordner]
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const [port = '4173', base = '/mein-repo/', dir = 'dist'] = process.argv.slice(2);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain',
};
createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  const rel = path.startsWith(base) ? normalize(path.slice(base.length) || 'index.html') : null;
  const file = rel && !rel.startsWith('..') ? join(dir, rel) : null;
  if (!file || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { 'content-type': 'text/html' }).end('<title>404</title>');
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
  createReadStream(file).pipe(res);
}).listen(Number(port), '127.0.0.1');
