/**
 * Local CMS: serves the website and answers the CMS API from an in-memory
 * database with sample data. Nothing here talks to Supabase.
 *
 *   npm run cms:dev     then open http://localhost:8000/admin/cms/
 *
 * It serves scripts/cms-dev/backend.js (with the Role Switcher) in place of
 * assets/js/cms/backend.js. Restart it to reset the data.
 */

import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { callRpc, createCmsDb } from './db.mjs';
import { seed, USERS } from './seed.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const PORT = Number(process.env.PORT ?? 8000);
const TYPES = /** @type {Record<string, string>} */ ({
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain',
});

const db = await createCmsDb();
await seed(db);

/** @param {string} pathname */
function resolveFile(pathname) {
  if (pathname === '/assets/js/cms/backend.js') return join(ROOT, 'scripts/cms-dev/backend.js');
  let file = normalize(join(ROOT, pathname));
  if (!file.startsWith(ROOT + sep) && file !== ROOT) return null;
  if (file.includes(`${sep}.`) || file.includes(`${sep}node_modules${sep}`)) return null;
  try {
    if (statSync(file).isDirectory()) file = join(file, 'index.html');
    return statSync(file).isFile() ? file : null;
  } catch {
    return null;
  }
}

const server = createServer(async (req, res) => {
  const send = (/** @type {number} */ status, /** @type {unknown} */ body) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
  };
  try {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'POST' && pathname.startsWith('/__cms/rpc/')) {
      let body = '';
      for await (const chunk of req) body += chunk;
      const user = USERS[/** @type {keyof typeof USERS} */ (req.headers['x-cms-user'])];
      try {
        return send(200, await callRpc(db, user?.id ?? null, pathname.slice('/__cms/rpc/'.length), JSON.parse(body || '{}')));
      } catch (error) {
        const { message, code } = /** @type {{ message: string, code?: string }} */ (error);
        return send(code === '42501' ? 403 : 400, { message, code });
      }
    }
    const path = decodeURIComponent(pathname);
    const file = resolveFile(path);
    if (!file) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      return createReadStream(join(ROOT, '404.html')).pipe(res);
    }
    if (file.endsWith('index.html') && !path.endsWith('/') && !path.endsWith('.html')) return res.writeHead(302, { Location: `${path}/` }).end();
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    createReadStream(file).pipe(res);
  } catch (error) {
    send(400, { message: String(error) });
  }
});

// This computer only: the Role Switcher lets anyone who can reach the server act as any sample user.
server.listen(PORT, '127.0.0.1', () => {
  console.log(`CMS with sample data: http://localhost:${PORT}/admin/cms/   (Ctrl+C to stop, restart to reset)`);
});
