// 로컬 미리보기. GitHub Pages처럼 dist를 /chaekgallae/ 아래에서 보여 준다.
import {createReadStream, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {extname, join, normalize, sep} from 'node:path';

const PORT = Number(process.env.PORT ?? 43210), BASE = '/chaekgallae/', ROOT = join(import.meta.dirname, '../dist');
const TYPES = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8'};
const isFile = f => statSync(f, {throwIfNoEntry: false})?.isFile();

createServer((req, res) => {
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400).end(); return; }
  if (!path.startsWith(BASE)) { res.writeHead(302, {location: BASE}).end(); return; }
  let file = normalize(join(ROOT, path.slice(BASE.length)));
  if (path.endsWith('/')) file = join(file, 'index.html');
  const found = file.startsWith(ROOT + sep) && isFile(file);
  if (!found) file = join(ROOT, '404.html');
  res.writeHead(found ? 200 : 404, {'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store'});
  createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}${BASE} 에서 볼 수 있어요. 끄려면 Ctrl+C`));
