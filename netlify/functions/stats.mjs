import { timingSafeEqual } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import catalog from '../generated/projects.json' with { type: 'json' };
import { readDays } from '../lib/metrics.mjs';
import { dashboard, login } from '../lib/stats-page.mjs';
import { PROFILE_VISITS_START, readProfileVisits } from '../lib/profile-visits.mjs';

export const config = { path: '/stats' };

export const privateHeaders = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'Netlify-CDN-Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Referrer-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"
};

export async function showStats(request, secret, read, readCounter = async () => PROFILE_VISITS_START) {
  const reply = (body, status = 200) => new Response(body, { status, headers: privateHeaders });
  if (!secret || secret.length < 16 || secret.length > 256) return reply('Not found', 404);
  if (request.method === 'GET') return reply(login());
  if (request.method !== 'POST') return reply('Method not allowed', 405);
  if (request.headers.get('origin') !== new URL(request.url).origin) return reply('Forbidden', 403);
  if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded') ||
      Number(request.headers.get('content-length')) > 4096) return reply('Invalid request', 400);
  const password = new URLSearchParams(await request.text()).get('password') || '';
  const supplied = Buffer.from(password);
  const expected = Buffer.from(secret);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return reply(login(true), 401);
  try {
    const [days, profileVisits] = await Promise.all([read(), readCounter()]);
    return reply(dashboard(days, catalog, false, profileVisits));
  } catch {
    return reply('Stats are temporarily unavailable. Please try again.', 503);
  }
}

export default request => showStats(request, process.env.PORTFOLIO_STATS_PASSWORD, () =>
  readDays(getStore({ name: 'portfolio-metrics', consistency: 'strong' })), () =>
  readProfileVisits(getStore({ name: 'portfolio-metrics', consistency: 'strong' })));
