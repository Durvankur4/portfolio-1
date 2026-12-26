import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import activity from '../netlify/functions/github-activity.mjs';

import { record, collect } from '../netlify/lib/metrics.mjs';
import { dashboard } from '../netlify/lib/stats-page.mjs';
import { privateHeaders } from '../netlify/functions/stats.mjs';
import { PROFILE_VISITS_START, profileVisitResponse } from '../netlify/lib/profile-visits.mjs';

const testDays = {};
let profileVisits = PROFILE_VISITS_START;
const catalog = async () => JSON.parse(await readFile('netlify/generated/projects.json', 'utf8'));
const root = resolve('dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };
const origin = 'http://127.0.0.1:4173';
createServer(async (req, res) => {
  try {
    if (req.headers.host !== new URL(origin).host) return res.writeHead(403).end();
    const url = new URL(req.url, origin);
    // Loopback serves in-memory preview activity only. No production read access.
    if (url.pathname === '/stats') {
      const html = dashboard(testDays, await catalog(), true, profileVisits);
      return res.writeHead(200, privateHeaders).end(html);
    }
    if (url.pathname === '/.netlify/functions/profile-visits') {
      const input = new Request(url, { method: req.method, headers: req.headers });
      const reply = await profileVisitResponse(input, [origin], () => profileVisits, () => ++profileVisits);
      res.writeHead(reply.status, Object.fromEntries(reply.headers));
      return res.end(await reply.text());
    }
    if (url.pathname === '/.netlify/functions/visit-counter') {
      if (req.method !== 'POST') return res.writeHead(405).end();
      const input = new Request(url, { method: 'POST', headers: req.headers, body: req, duplex: 'half' });
      const reply = await collect(input, await catalog(), origin, (hit, day) => record(testDays, hit, day));
      return res.writeHead(reply.status).end();
    }
    if (url.pathname === '/.netlify/functions/github-activity') {
      const response = await activity(new Request(url, { method: req.method }));
      res.writeHead(response.status, Object.fromEntries(response.headers));
      return res.end(await response.text());
    }
    const path = decodeURIComponent(url.pathname);
    const file = resolve(root, '.' + path + (path.endsWith('/') ? 'index.html' : ''));
    if (!file.startsWith(root + '/')) return res.writeHead(404).end();
    const bytes = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(bytes);
  } catch {
    res.writeHead(404).end();
  }
}).listen(4173, '127.0.0.1', () => console.log('Preview at ' + origin));
